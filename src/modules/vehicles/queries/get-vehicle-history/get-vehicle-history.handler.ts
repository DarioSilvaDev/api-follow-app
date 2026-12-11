import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { PrismaService } from '../../../../common/database/prisma.service';
import { AuthenticatedUser } from '../../../../common/types/auth.types';
import {
  buildPageMeta,
  PaginationInput,
  sanitizePagination,
} from '../pagination.util';

interface CareEpisodeOrderRow {
  id: string;
  serviceDate: Date | null;
  checkedInAt: Date | null;
  createdAt: Date;
}

const careEpisodeDetailSelect = {
  id: true,
  title: true,
  serviceDate: true,
  status: true,
  source: true,
  verification: true,
  mileageIn: true,
  mileageOut: true,
  customerNotes: true,
  checkedInAt: true,
  closedAt: true,
  createdAt: true,
  workshopName: true,
  workshop: { select: { id: true, name: true } },
  serviceTypes: {
    select: {
      serviceTypeId: true,
      customLabel: true,
      serviceType: { select: { name: true } },
    },
  },
} satisfies Prisma.CareEpisodeSelect;

type CareEpisodeDetail = Prisma.CareEpisodeGetPayload<{
  select: typeof careEpisodeDetailSelect;
}>;

@Injectable()
export class GetVehicleHistoryHandler {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Security Review #13 (P1): the `email` of owners is PII and must only be
   * exposed to the active owner of the vehicle or to a platform super_admin.
   * A holder with only shared VehicleAccess sees the history WITHOUT emails
   * (all other fields remain identical).
   *
   * Paginación (M-8): el mismo `page`/`limit` se aplica a CADA colección por
   * separado; cada una devuelve `{ data, meta }` con su propio `count`.
   */
  async execute(
    vehicleId: string,
    user?: AuthenticatedUser,
    pagination: PaginationInput = {},
  ) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle', vehicleId);
    }

    // Unless the caller is the active owner or a super_admin, emails stay hidden.
    const exposeEmails = await this.shouldExposeEmails(vehicleId, user);
    const { page, limit, skip } = sanitizePagination(pagination);

    // D-078: user contracts expose `{ id, firstName, lastName, alias }`.
    // `alias` es público (no PII) y se incluye en ambas ramas de visibilidad.
    const ownershipUserSelect = exposeEmails
      ? { id: true, firstName: true, lastName: true, email: true, alias: true }
      : { id: true, firstName: true, lastName: true, alias: true };

    const transfersWhere = { vehicleId };
    const mileagesWhere = { vehicleId };
    const ownershipsWhere = { vehicleId };
    const careEpisodesWhere = { vehicleId };

    const [
      transfers,
      transfersTotal,
      mileages,
      mileagesTotal,
      ownerships,
      ownershipsTotal,
      careEpisodesTotal,
      careEpisodeRows,
    ] = await Promise.all([
      this.prisma.vehicleTransfer.findMany({
        where: transfersWhere,
        skip,
        take: limit,
        include: {
          fromUser: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              alias: true,
            },
          },
          toUser: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              alias: true,
            },
          },
          // B3 / D-107 (RB-08): tramo concesionaria. La dealership es
          // metadata organizacional (sin PII de empleados) y el frontend
          // la renderiza como titular intermedio en el timeline.
          fromDealership: { select: { id: true, name: true, logoUrl: true } },
          toDealership: { select: { id: true, name: true, logoUrl: true } },
        },
        // Tiebreak por id: offset pagination necesita un orden total.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.vehicleTransfer.count({ where: transfersWhere }),
      this.prisma.vehicleMileage.findMany({
        where: mileagesWhere,
        skip,
        take: limit,
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.vehicleMileage.count({ where: mileagesWhere }),
      this.prisma.vehicleOwnership.findMany({
        where: ownershipsWhere,
        skip,
        take: limit,
        include: {
          user: { select: ownershipUserSelect },
          // B3 / D-107: titular organizacional (dealership intermedia) sin PII.
          dealership: { select: { id: true, name: true, logoUrl: true } },
        },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.vehicleOwnership.count({ where: ownershipsWhere }),
      // D-069/D-070: careEpisodes — owner + workshop, no status filter.
      // El orden canónico (coalesce) no es expresable con Prisma orderBy, así
      // que se resuelve en SQL (mismo patrón que list-care-episodes): count +
      // query ligera ordenada y acotada por LIMIT/OFFSET.
      this.prisma.careEpisode.count({ where: careEpisodesWhere }),
      this.prisma.$queryRaw<CareEpisodeOrderRow[]>(
        Prisma.sql`
          SELECT ce.id,
                 ce.service_date AS "serviceDate",
                 ce.checked_in_at AS "checkedInAt",
                 ce.created_at AS "createdAt"
          FROM care_episodes ce
          WHERE ce.vehicle_id = ${vehicleId}::uuid
          ORDER BY COALESCE(ce.service_date, ce.checked_in_at, ce.created_at) DESC,
                   ce.created_at DESC
          LIMIT ${limit} OFFSET ${skip}
        `,
      ),
    ]);

    // Sort defensivo (mismo criterio D-070) + fetch de detalles SOLO de los
    // ids de la página, reordenados por rank (el `in` de Prisma no preserva
    // orden). Página fuera de rango → data: [] (200, no 404).
    const careEpisodePageRows = this.sortCareEpisodes(careEpisodeRows);
    const rank = new Map(
      careEpisodePageRows.map((row, index) => [row.id, index]),
    );
    const careEpisodes: CareEpisodeDetail[] =
      careEpisodePageRows.length > 0
        ? await this.fetchCareEpisodeDetails(
            careEpisodePageRows.map((row) => row.id),
          )
        : [];
    careEpisodes.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));

    return {
      transfers: {
        data: transfers,
        meta: buildPageMeta(transfersTotal, page, limit),
      },
      mileages: {
        data: mileages,
        meta: buildPageMeta(mileagesTotal, page, limit),
      },
      ownerships: {
        data: ownerships,
        meta: buildPageMeta(ownershipsTotal, page, limit),
      },
      careEpisodes: {
        data: careEpisodes,
        meta: buildPageMeta(careEpisodesTotal, page, limit),
      },
    };
  }

  private fetchCareEpisodeDetails(ids: string[]): Promise<CareEpisodeDetail[]> {
    return this.prisma.careEpisode.findMany({
      where: { id: { in: ids } },
      select: careEpisodeDetailSelect,
    });
  }

  /**
   * D-070: Sort care episodes by canonical timestamp descending.
   * Canonical key: serviceDate ?? checkedInAt ?? createdAt.
   * Tiebreak: createdAt desc (deterministic ordering for stable tests).
   *
   * This MUST be done in JS — Prisma's composite orderBy does not
   * replicate the coalesce semantics when serviceDate is null and
   * checkedInAt is set (TL rejection of Prisma orderBy approach).
   */
  private sortCareEpisodes<
    T extends {
      serviceDate: Date | null;
      checkedInAt: Date | null;
      createdAt: Date;
    },
  >(episodes: T[]): T[] {
    return [...episodes].sort((a, b) => {
      const keyA = new Date(
        a.serviceDate ?? a.checkedInAt ?? a.createdAt,
      ).getTime();
      const keyB = new Date(
        b.serviceDate ?? b.checkedInAt ?? b.createdAt,
      ).getTime();
      if (keyB !== keyA) return keyB - keyA; // desc by canonical timestamp
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(); // tiebreak: createdAt desc
    });
  }

  /**
   * Determines whether the caller may see owner emails: active ownership
   * (D-002 — VehicleOwnership source of truth) or platform super_admin.
   */
  private async shouldExposeEmails(
    vehicleId: string,
    user?: AuthenticatedUser,
  ): Promise<boolean> {
    if (!user) return false;

    const hasOwnership = await this.prisma.vehicleOwnership.findFirst({
      where: { vehicleId, userId: user.id, endsAt: null },
      select: { id: true },
    });
    if (hasOwnership) return true;

    const superAdminRole = await this.prisma.systemRole.findUnique({
      where: { type: 'super_admin' },
      select: { id: true },
    });
    if (!superAdminRole) return false;

    const assignment = await this.prisma.systemRoleAssignment.findFirst({
      where: { userId: user.id, roleId: superAdminRole.id },
      select: { id: true },
    });

    return !!assignment;
  }
}
