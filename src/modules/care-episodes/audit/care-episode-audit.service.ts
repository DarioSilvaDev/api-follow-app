import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

/**
 * Actor del contexto WORKSHOP para una traza de auditoría. Son IDs internos:
 * ningún campo identifica directamente a una persona.
 */
export interface CareEpisodeAuditActor {
  workshopId: string;
  memberId?: string | null;
  userId?: string | null;
}

export type VehicleLookupOutcome = 'found' | 'not_found';
export type WorkshopEpisodeCreationFlow = 'create' | 'check-in';

/**
 * CareEpisodeAuditService — trazas estructuradas de la auto-asociación
 * taller→vehículo (F-20 / P1-11).
 *
 * POLÍTICA DE PRIVACIDAD: los payloads de este servicio sólo contienen IDs
 * internos (workshop, member, user, vehículo, episodio) y un resultado. Nunca
 * patente completa, teléfono, nombre, email, documento ni VIN: no agregar esos
 * campos acá ni loguear los DTOs/commands en los call sites.
 *
 * El lookup de patente es una capacidad del taller sobre CUALQUIER vehículo:
 * no acredita titularidad. El reclamo del vehículo exige el flujo de
 * verificación del dueño en `vehicle-claims` (token de invitación + patente +
 * factor VIN + commit del propietario autenticado).
 */
@Injectable()
export class CareEpisodeAuditService {
  constructor(
    @InjectPinoLogger('CareEpisodes')
    private readonly logger: PinoLogger,
  ) {}

  /** Lookup de vehículo por patente desde el mostrador del taller. */
  vehicleLookup(
    actor: CareEpisodeAuditActor,
    outcome: VehicleLookupOutcome,
    vehicleId: string | null = null,
  ): void {
    this.logger.info(
      {
        audit: 'care-episode.vehicle-lookup',
        outcome,
        workshopId: actor.workshopId,
        memberId: actor.memberId ?? null,
        userId: actor.userId ?? null,
        vehicleId,
      },
      'Workshop vehicle lookup',
    );
  }

  /** Episodio creado por el taller (alta directa o check-in unificado). */
  workshopEpisodeCreated(
    actor: CareEpisodeAuditActor,
    data: {
      careEpisodeId: string;
      vehicleId: string;
      flow: WorkshopEpisodeCreationFlow;
      vehicleCreated?: boolean;
    },
  ): void {
    this.logger.info(
      {
        audit: 'care-episode.workshop-created',
        flow: data.flow,
        workshopId: actor.workshopId,
        memberId: actor.memberId ?? null,
        userId: actor.userId ?? null,
        careEpisodeId: data.careEpisodeId,
        vehicleId: data.vehicleId,
        ...(data.vehicleCreated !== undefined
          ? { vehicleCreated: data.vehicleCreated }
          : {}),
      },
      'Workshop care episode created',
    );
  }
}
