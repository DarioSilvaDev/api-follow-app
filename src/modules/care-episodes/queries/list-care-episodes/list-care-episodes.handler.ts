import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  CareEpisodeSource,
  CareEpisodeStatus,
  CareEpisodeVerification,
} from '@prisma/client';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../../../common/constants';
import { PrismaService } from '../../../../common/database/prisma.service';
import { formatDateOnly } from '../../../../common/dates/date-only';
import { StorageR2Service } from '../../../../common/storage/storage-r2.service';
import { envs } from '../../../../config/envs';

export interface ListCareEpisodesQuery {
  workshopId: string;
  page?: number;
  limit?: number;
  q?: string;
  /** D-213: opt-in — emitir `vehicle.primaryPhoto` con URL firmada. */
  signed?: boolean;
}

/**
 * CareEpisodeListItem — fila del listado de atenciones del taller (F-023 RF-4).
 *
 * Contrato exhaustivo: solo los campos listados en RF-4. Sin PII del
 * propietario (D-F023-2), sin internalNotes / customerComplaint /
 * customerNotes, y sin los timestamps crudos (serviceDate / checkedInAt /
 * createdAt) — solo la fecha canónica D-070 pre-computada.
 */
export interface CareEpisodeListItem {
  id: string;
  vehicleId: string;
  title: string | null;
  status: CareEpisodeStatus;
  source: CareEpisodeSource;
  /** `null` cuando la verificación no aplica (source='workshop'). */
  verification: CareEpisodeVerification | null;
  /**
   * Fecha canónica D-070 (serviceDate ?? checkedInAt ?? createdAt). Siempre ISO
   * no-null: es la clave de orden del listado y NO cambia (D-TZ-4).
   */
  canonicalDate: string;
  /**
   * Fecha calendario para MOSTRAR (`YYYY-MM-DD`), derivada de `serviceDate`.
   * `null` si y solo si `serviceDate` es `null` (aditivo, no reemplaza a
   * `canonicalDate`). No usar "episodio de taller" como sinónimo: el seed tiene
   * episodios workshop con `serviceDate`.
   */
  canonicalDateOnly: string | null;
  mileageIn: number | null;
  vehicle: {
    licensePlate: string;
    brand: string | null;
    model: string | null;
    manufactureYear: number | null;
    /**
     * D-213 (aditivo / OPT-IN): AUSENTE si no se pide `?signed=true`.
     * `null` = el vehículo no tiene fotos. Nunca incluye `key`, `id`,
     * `caption`, `isPrimary` ni el resto de la galería. `expiresAt` se
     * serializa como ISO 8601 UTC en JSON.
     */
    primaryPhoto?: { url: string; expiresAt: Date } | null;
  };
}

/** Envelope meta — patrón idéntico a los listados admin/vehicles. */
export interface CareEpisodeListMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/**
 * ListCareEpisodesHandler — Listado paginado de atenciones del taller (F-023).
 *
 * Workshop-scoped (workshopId del contexto WORKSHOP, RF-1), orden canónico
 * D-070 desc (RF-2) + paginación page-based con DEFAULT_PAGE_SIZE = 20
 * (D-F023-3 / D-TL-F023-3).
 *
 * Único filtro (D-F023-1a, enmienda de D-F023-1): búsqueda por patente vía
 * `q` — normalización idéntica a list-vehicles (D-044): trim, mínimo 2
 * caracteres tras trim (si no, se comporta como sin `q`), slice(0, 20) por
 * `licensePlate @db.VarChar(20)`, `contains` case-insensitive. Ignora case
 * pero NO separadores. Sin otros filtros.
 *
 * Estrategia en dos fases (D-TL-F023-3):
 *   1. count + query ligera (4 columnas escalares, sin select de joins) del
 *      taller — con `q` activo, filtrada por patente vía nested filter a
 *      `vehicle` (D-F023-1a).
 *   2. sort JS del coalesce D-070 → slice de la página → fetch detallado
 *      (con join de catálogo) SOLO de los ids de la página → reordenar.
 *
 * El orden NO se delega a Prisma orderBy: el compuesto no replica el
 * coalesce cuando serviceDate es null y checkedInAt está seteado (rechazo
 * TL en 2-3; misma semántica exacta que get-vehicle-history.handler.ts).
 *
 * D-213: con `signed=true` se agrega `vehicle.primaryPhoto` (una sola firma
 * por fila de la página). La autoridad sigue siendo el episodio del
 * workshop activo (WorkshopOnlyGuard + `care-episode.list`), NO el acceso
 * genérico al vehículo (`/vehicles/*` conserva su modo estricto D-024 A1.4).
 */
@Injectable()
export class ListCareEpisodesHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageR2Service,
  ) {}

  async execute({
    workshopId,
    page,
    limit,
    q: rawQParam,
    signed,
  }: ListCareEpisodesQuery) {
    const safePage =
      typeof page === 'number' && Number.isFinite(page)
        ? Math.max(1, Math.trunc(page))
        : 1;
    const safeLimit =
      typeof limit === 'number' && Number.isFinite(limit)
        ? Math.min(Math.max(1, Math.trunc(limit)), MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;

    // D-F023-1a (enmienda de D-F023-1): búsqueda por patente — mismo contrato
    // exacto que list-vehicles (D-044). Guard `typeof`: `?q=a&q=b` llega como
    // array y `.trim()` explotaría. Mínimo 2 caracteres tras trim; con menos,
    // se comporta como sin `q` (NO 400). slice(0, 20) alinea con
    // `licensePlate @db.VarChar(20)`.
    const rawQ = typeof rawQParam === 'string' ? rawQParam : '';
    const q = rawQ.trim().length >= 2 ? rawQ.trim().slice(0, 20) : '';
    const where: Prisma.CareEpisodeWhereInput = q
      ? {
          workshopId,
          vehicle: { licensePlate: { contains: q, mode: 'insensitive' } },
        }
      : { workshopId };

    // Fase 1 — total + ids de la página, ya ordenados y acotados en SQL.
    // El orden D-070 (coalesce serviceDate ?? checkedInAt ?? createdAt DESC,
    // tiebreak createdAt DESC) NO es expresable con Prisma orderBy, así que
    // antes se traían TODAS las filas del taller y se ordenaban en JS. Ahora
    // el ORDER BY + LIMIT/OFFSET viven en una única query SQL: la memoria y el
    // costo quedan acotados por la página, no por el historial completo.
    // Con `q` activo se filtra por patente en el JOIN a vehicles, igual que el
    // `where` del count (misma semántica que D-F023-1a).
    const offset = (safePage - 1) * safeLimit;
    const [total, lightRows] = await Promise.all([
      this.prisma.careEpisode.count({ where }),
      this.prisma.$queryRaw<
        {
          id: string;
          serviceDate: Date | null;
          checkedInAt: Date | null;
          createdAt: Date;
        }[]
      >(
        q
          ? Prisma.sql`
              SELECT ce.id,
                     ce.service_date AS "serviceDate",
                     ce.checked_in_at AS "checkedInAt",
                     ce.created_at AS "createdAt"
              FROM care_episodes ce
              INNER JOIN vehicles v ON v.id = ce.vehicle_id
              WHERE ce.workshop_id = ${workshopId}::uuid
                AND v.license_plate ILIKE ${`%${q}%`}
              ORDER BY COALESCE(ce.service_date, ce.checked_in_at, ce.created_at) DESC,
                       ce.created_at DESC
              LIMIT ${safeLimit} OFFSET ${offset}
            `
          : Prisma.sql`
              SELECT ce.id,
                     ce.service_date AS "serviceDate",
                     ce.checked_in_at AS "checkedInAt",
                     ce.created_at AS "createdAt"
              FROM care_episodes ce
              WHERE ce.workshop_id = ${workshopId}::uuid
              ORDER BY COALESCE(ce.service_date, ce.checked_in_at, ce.created_at) DESC,
                       ce.created_at DESC
              LIMIT ${safeLimit} OFFSET ${offset}
            `,
      ),
    ]);

    // El SQL ya devolvió solo la página; el sort defensivo mantiene el mismo
    // tiebreak determinista si la query cambiara. Página fuera de rango →
    // vacío (200 con data: [], no 404).
    const pageRows = this.sortCareEpisodes(lightRows);

    if (pageRows.length === 0) {
      return {
        data: [] as CareEpisodeListItem[],
        meta: {
          total,
          page: safePage,
          limit: safeLimit,
          totalPages: Math.ceil(total / safeLimit),
        },
      };
    }

    // Fase 2 — detalles SOLO de la página (join de catálogo, PII-excluido).
    const pageIds = pageRows.map((row) => row.id);
    const details = await this.prisma.careEpisode.findMany({
      where: { id: { in: pageIds } },
      select: {
        id: true,
        vehicleId: true,
        title: true,
        status: true,
        source: true,
        verification: true,
        serviceDate: true,
        mileageIn: true,
        checkedInAt: true,
        createdAt: true,
        vehicle: {
          select: {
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
            // D-213: SOLO la foto principal candidata (1 fila, sin galería).
            // Mismo orden que list-photos.handler: isPrimary desc, luego
            // createdAt desc (cubre datos legacy sin `isPrimary`).
            photos: {
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
              take: 1,
              select: { key: true },
            },
          },
        },
        branch: { select: { workshopId: true, name: true } },
      },
    });

    // El `in` de Prisma no preserva orden: reordenar según la posición del
    // sort (map id → índice).
    const rank = new Map(pageRows.map((row, index) => [row.id, index]));
    details.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));

    const data = await Promise.all(
      details.map(async (episode): Promise<CareEpisodeListItem> => {
        // D-213: solo la primera foto (ya ordenada isPrimary desc, createdAt
        // desc). Si storage falla, el error propaga (misma regla que el detalle
        // de episodio y vehicles.controller).
        const primaryPhoto = episode.vehicle.photos[0];
        return {
          id: episode.id,
          vehicleId: episode.vehicleId,
          title: episode.title,
          status: episode.status,
          source: episode.source,
          verification: episode.verification,
          canonicalDate: this.canonicalDate(episode).toISOString(),
          canonicalDateOnly: formatDateOnly(episode.serviceDate),
          mileageIn: episode.mileageIn,
          vehicle: {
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
            // D-213: AUSENTE si no se pide `?signed=true` (F-023 intacto).
            // Nunca se emite `key`, ni la galería completa.
            ...(signed
              ? {
                  primaryPhoto: primaryPhoto
                    ? {
                        url: await this.storage.getSignedUrl(primaryPhoto.key),
                        expiresAt: new Date(
                          Date.now() + envs.SIGNED_URL_EXPIRES_SECONDS * 1000,
                        ),
                      }
                    : null,
                }
              : {}),
          },
        };
      }),
    );

    return {
      data,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      },
    };
  }

  /** D-070: serviceDate ?? checkedInAt ?? createdAt (createdAt es NOT NULL). */
  private canonicalDate(episode: {
    serviceDate: Date | null;
    checkedInAt: Date | null;
    createdAt: Date;
  }): Date {
    return episode.serviceDate ?? episode.checkedInAt ?? episode.createdAt;
  }

  /**
   * D-070: sort por timestamp canónico desc, tiebreak createdAt desc
   * (orden determinista — espejo exacto de sortCareEpisodes en
   * get-vehicle-history.handler.ts).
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
}
