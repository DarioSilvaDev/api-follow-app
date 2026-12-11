import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { VehicleAccessService } from '../../../../common/authorization/vehicle-access.service';
import { formatDateOnly } from '../../../../common/dates/date-only';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { StorageR2Service } from '../../../../common/storage/storage-r2.service';
import type { CurrentContext } from '../../../../common/context/interfaces/current-context.interface';
import type { AuthenticatedUser } from '../../../../common/types/auth.types';
import { envs } from '../../../../config/envs';
import {
  CareEpisodeAttachmentItem,
  CareEpisodeDetailResponse,
  emptyAttachmentGroups,
} from '../../dto/care-episode-detail-response.dto';

type ProjectionKind = 'workshop' | 'owner' | 'other';

/**
 * Proyección de campos sensibles. En WORKSHOP se deriva de los permisos
 * efectivos del rol del miembro (no del nombre del rol: D-8 permite
 * permisos configurables). En los demás contextos se preserva la proyección
 * vigente de ownership / acceso compartido.
 */
interface DetailProjection {
  kind: ProjectionKind;
  canReadCustomerNotes: boolean;
  canReadInternalNotes: boolean;
  canReadCloseDetails: boolean;
  canReadRejection: boolean;
  canSignAttachments: boolean;
}

/**
 * GetCareEpisodeHandler — GET /api/care-episodes/:id con proyección por actor (S1).
 *
 * Guardas clase: JwtAuthGuard + ContextGuard. Autorización a nivel handler:
 *   1. 404 si el episodio no existe (nunca revelar existencia).
 *   2. PERSONAL/DEALERSHIP/PLATFORM: assertOwnershipOrSharedAccess; Forbidden → 404.
 *   3. WORKSHOP: episode.workshopId === ctx.workshopId + membresía activa → 404 si no.
 *      NO se usa assertWorkshopVehicleAccess (gap conocido: su SQL union no
 *      incluye care_episodes).
 * Proyección (Fase C — por permiso, no por nombre de rol):
 *   - taller del episodio → campos sensibles según permisos del rol
 *     (`care-episode.verify`, `care-episode.close`, `care-episode.attach`);
 *     `care-episode.detail.read` es la puerta del endpoint, no de los campos.
 *   - dueño vigente       → customerComplaint visible, internalNotes null
 *   - shared/neutral      → customerComplaint null (defense in depth)
 * ?signed=true firma SOLO adjuntos activos (removedAt null) y solo cuando la
 * proyección habilita evidencia.
 */
@Injectable()
export class GetCareEpisodeHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vehicleAccessService: VehicleAccessService,
    private readonly storage: StorageR2Service,
  ) {}

  async execute(
    careEpisodeId: string,
    user: AuthenticatedUser,
    ctx: CurrentContext,
    signed: boolean,
  ): Promise<CareEpisodeDetailResponse> {
    const episode = await this.prisma.careEpisode.findUnique({
      where: { id: careEpisodeId },
      select: {
        id: true,
        vehicleId: true,
        status: true,
        source: true,
        verification: true,
        rejectedAt: true,
        rejectedByMemberId: true,
        rejectionReason: true,
        title: true,
        serviceDate: true,
        workshopId: true,
        workshopName: true,
        mileageIn: true,
        mileageOut: true,
        mileageOutUnreadable: true,
        mileageOutUnreadableReason: true,
        closeNotes: true,
        customerComplaint: true,
        customerNotes: true,
        internalNotes: true,
        checkedInAt: true,
        closedAt: true,
        createdAt: true,
        serviceTypes: {
          select: {
            serviceTypeId: true,
            customLabel: true,
            serviceType: { select: { code: true, name: true } },
          },
        },
        vehicle: {
          select: {
            id: true,
            licensePlate: true,
            manufactureYear: true,
            brandName: true,
            modelName: true,
            version: {
              select: {
                name: true,
                model: {
                  select: {
                    name: true,
                    brand: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
        workshop: { select: { name: true } },
      },
    });

    if (!episode) {
      throw new NotFoundException('CareEpisode', careEpisodeId);
    }

    const projection = await this.resolveProjection(
      careEpisodeId,
      episode.vehicleId,
      episode.workshopId,
      user,
      ctx,
    );

    // Titularidad vigente (D-TL-VC-9 regla 2 / §2.6): habilita al panel de
    // reclamos del taller a mostrar el aviso sin ofrecer el CTA. Mismo
    // predicado que `CreateClaimInviteHandler` (primario activo, no co_owner).
    const activeOwner = await this.prisma.vehicleOwnership.findFirst({
      where: {
        vehicleId: episode.vehicleId,
        endsAt: null,
        type: { not: 'co_owner' },
      },
      select: { id: true },
    });
    const hasActiveOwner = activeOwner !== null;

    const attachments = await this.prisma.careEpisodeAttachment.findMany({
      where: { careEpisodeId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        key: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        caption: true,
        phase: true,
        uploadedByMemberId: true,
        uploadedByUserId: true,
        createdAt: true,
        removedAt: true,
      },
    });

    const groups = emptyAttachmentGroups();
    let attachmentCount = 0;

    for (const a of attachments) {
      const isRemoved = a.removedAt !== null;
      if (!isRemoved) attachmentCount++;

      const item: CareEpisodeAttachmentItem = {
        id: a.id,
        key: a.key,
        originalName: a.originalName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        caption: a.caption,
        phase: a.phase,
        uploadedByMemberId: a.uploadedByMemberId,
        uploadedByUserId: a.uploadedByUserId,
        removed: isRemoved,
        createdAt: a.createdAt,
      };

      // Nunca firmar adjuntos removidos ni sin permiso de evidencia.
      if (signed && projection.canSignAttachments && !isRemoved) {
        item.url = await this.storage.getSignedUrl(a.key);
        item.expiresAt = new Date(
          Date.now() + envs.SIGNED_URL_EXPIRES_SECONDS * 1000,
        );
      }

      const group = a.phase ?? 'other';
      groups[group].push(item);
    }

    return {
      id: episode.id,
      vehicleId: episode.vehicleId,
      vehicle: {
        id: episode.vehicle.id,
        licensePlate: episode.vehicle.licensePlate,
        brand:
          episode.vehicle.version?.model?.brand?.name ??
          episode.vehicle.brandName ??
          null,
        model:
          episode.vehicle.version?.model?.name ??
          episode.vehicle.modelName ??
          null,
        manufactureYear: episode.vehicle.manufactureYear,
        hasActiveOwner,
      },
      status: episode.status,
      source: episode.source,
      verification: episode.verification,
      // RF-9: el rechazo (y su motivo) se ve SOLO en el detalle. En WORKSHOP,
      // el motivo y el memberId son internos (solo verificación).
      rejectedAt: projection.canReadRejection
        ? episode.rejectedAt ?? null
        : null,
      rejectedByMemberId: projection.canReadRejection
        ? episode.rejectedByMemberId ?? null
        : null,
      rejectionReason: projection.canReadRejection
        ? episode.rejectionReason ?? null
        : null,
      title: episode.title ?? null,
      // D-TZ-4: fecha calendario → `YYYY-MM-DD` (no ISO). El resto de
      // timestamps del mismo payload sigue siendo instante.
      serviceDate: formatDateOnly(episode.serviceDate),
      workshopId: episode.workshopId ?? null,
      workshopName: episode.workshopName ?? episode.workshop?.name ?? null,
      mileageIn: episode.mileageIn ?? null,
      // Cierre técnico: en WORKSHOP solo con `care-episode.close`.
      mileageOut: projection.canReadCloseDetails
        ? episode.mileageOut ?? null
        : null,
      mileageOutUnreadable: projection.canReadCloseDetails
        ? episode.mileageOutUnreadable
        : false,
      mileageOutUnreadableReason: projection.canReadCloseDetails
        ? episode.mileageOutUnreadableReason ?? null
        : null,
      closeNotes: projection.canReadCloseDetails
        ? episode.closeNotes ?? null
        : null,
      serviceTypes: episode.serviceTypes.map((link) => ({
        serviceTypeId: link.serviceTypeId,
        code: link.serviceType?.code ?? null,
        name: link.serviceType?.name ?? null,
        customLabel: link.customLabel ?? null,
      })),
      customerComplaint:
        projection.kind === 'owner' || projection.kind === 'workshop'
          ? episode.customerComplaint
          : null,
      customerNotes: projection.canReadCustomerNotes
        ? episode.customerNotes ?? null
        : null,
      internalNotes: projection.canReadInternalNotes
        ? episode.internalNotes ?? null
        : null,
      checkedInAt: episode.checkedInAt ?? null,
      closedAt: projection.canReadCloseDetails
        ? episode.closedAt ?? null
        : null,
      createdAt: episode.createdAt,
      attachments: groups,
      attachmentCount,
    };
  }

  private async resolveProjection(
    careEpisodeId: string,
    vehicleId: string,
    episodeWorkshopId: string | null,
    user: AuthenticatedUser,
    ctx: CurrentContext,
  ): Promise<DetailProjection> {
    // ── WORKSHOP: puerta del taller del episodio + membresía activa ──
    if (ctx.type === 'WORKSHOP') {
      if (episodeWorkshopId !== ctx.workshopId) {
        throw new NotFoundException('CareEpisode', careEpisodeId);
      }
      const member = await this.prisma.workshopMember.findUnique({
        where: { id: ctx.memberId },
        select: {
          workshopId: true,
          status: true,
          role: {
            select: {
              code: true,
              permissions: {
                select: { permission: { select: { code: true } } },
              },
            },
          },
        },
      });
      if (
        !member ||
        member.workshopId !== ctx.workshopId ||
        member.status !== 'active'
      ) {
        throw new NotFoundException('CareEpisode', careEpisodeId);
      }

      // Permisos del rol (D-8: configurable; no hard-codear `owner`).
      const codes = new Set(
        (member.role?.permissions ?? []).map((rp) => rp.permission.code),
      );
      return {
        kind: 'workshop',
        canReadCustomerNotes:
          codes.has('care-episode.verify') || codes.has('care-episode.close'),
        canReadInternalNotes: codes.has('care-episode.verify'),
        canReadCloseDetails: codes.has('care-episode.close'),
        canReadRejection: codes.has('care-episode.verify'),
        canSignAttachments: codes.has('care-episode.attach'),
      };
    }

    // ── PERSONAL / DEALERSHIP / PLATFORM: acceso por vehículo ──
    try {
      await this.vehicleAccessService.assertOwnershipOrSharedAccess({
        vehicleId,
        user,
        context: ctx,
      });
    } catch (err) {
      if (err instanceof ForbiddenException) {
        throw new NotFoundException('CareEpisode', careEpisodeId);
      }
      throw err;
    }

    if (ctx.type === 'PERSONAL') {
      // Solo el dueño VIGENTE ve customerComplaint; shared → neutral.
      const owns = await this.prisma.vehicleOwnership.findFirst({
        where: { vehicleId, userId: user.id, endsAt: null },
        select: { id: true },
      });
      return this.vehicleProjection(owns ? 'owner' : 'other');
    }

    // DEALERSHIP titular / PLATFORM super_admin sin rol de dueño → neutral.
    return this.vehicleProjection('other');
  }

  /** Proyección vigente para vehículo (sin cambios de contrato). */
  private vehicleProjection(kind: Exclude<ProjectionKind, 'workshop'>): DetailProjection {
    return {
      kind,
      canReadCustomerNotes: true,
      canReadInternalNotes: false,
      canReadCloseDetails: true,
      canReadRejection: true,
      canSignAttachments: true,
    };
  }
}
