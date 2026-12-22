import { Injectable } from '@nestjs/common';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { PrismaService } from '../../../../common/database/prisma.service';
import {
  CareEpisodeAuditActor,
  CareEpisodeAuditService,
} from '../../audit/care-episode-audit.service';

/** Origen del número sugerido: mostrador o perfil del titular actual. */
export type OwnerPhoneSource = 'owner_contact' | 'ownership_user';

/** Sugerencia de celular con contexto de origen y fecha. */
export interface OwnerPhoneSuggestion {
  areaCode: string | null;
  nationalNumber: string | null;
  source: OwnerPhoneSource;
  /** ISO del registro que originó el dato (para el copy "Registrado el…"). */
  recordedAt: string | null;
}

/**
 * Respuesta del lookup para precargar el check-in. Incluye el dato principal,
 * una alternativa cuando hay dos fuentes distintas y una señal de "podría ser
 * del dueño anterior" para que el taller no confirme a ciegas.
 */
export interface LookupOwnerPhone {
  primary: OwnerPhoneSuggestion | null;
  alternative: OwnerPhoneSuggestion | null;
  staleForCurrentOwner: boolean;
  currentOwnerSince: string | null;
}

interface PhoneSource {
  phoneAreaCode?: string | null;
  phoneNationalNumber?: string | null;
  updatedAt?: Date | null;
  createdAt?: Date | null;
}

/**
 * LookupVehicleHandler — Búsqueda de vehículo por placa exacta para el taller.
 *
 * RF-2 / P2-3: El lookup está ubicado en el módulo care-episodes (NO en
 * vehicles), evitando el foot-gun de @Get(':id') del módulo vehicles (F-012).
 *
 * D-037 / D-042: La placa se normaliza (trim + uppercase) antes de consultar.
 *
 * Devuelve los campos necesarios para el check-in SIN datos sensibles del
 * vehículo (sin VIN, sin engineNumber). El celular se expone como sugerencia
 * contextual —área/número, origen y fecha— nunca como un dato confirmado: el
 * taller decide. No se expone nombre, email ni documento del propietario.
 *
 * ALCANCE (F-20 / P1-11): este lookup NO asocia el vehículo al taller ni
 * acredita titularidad. Cualquier taller autenticado puede consultar una placa;
 * por eso cada consulta se audita por `workshopId`/`userId` (sin patente ni
 * teléfono) y está throttleda en el controller. El reclamo del vehículo exige
 * el flujo de verificación del dueño en `vehicle-claims` (token de invitación
 * + patente + factor de los últimos 6 del VIN + commit del propietario
 * autenticado): el lookup del taller no alcanza para acreditar al dueño.
 */
@Injectable()
export class LookupVehicleHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: CareEpisodeAuditService,
  ) {}

  async execute(rawPlate: string, actor: CareEpisodeAuditActor) {
    // D-037 / D-042: normalize (trim + uppercase)
    const plate = rawPlate.trim().toUpperCase();

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { licensePlate: plate },
      select: {
        id: true,
        licensePlate: true,
        manufactureYear: true,
        modelYear: true,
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
    });

    if (!vehicle) {
      this.audit.vehicleLookup(actor, 'not_found');
      throw new NotFoundException('Vehicle', plate);
    }
    // Traza inmediata al resolver el vehículo: un fallo posterior (contacto /
    // titularidad) no borra la evidencia de que el taller consultó la placa.
    this.audit.vehicleLookup(actor, 'found', vehicle.id);

    // Dos fuentes posibles: contacto activo del mostrador (D-161/D-173) y
    // titularidad vigente. Se leen en paralelo; solo se exponen área/número.
    const [ownerContact, ownership] = await Promise.all([
      this.prisma.vehicleOwnerContact.findFirst({
        where: { vehicleId: vehicle.id, isActive: true },
        select: {
          phoneAreaCode: true,
          phoneNationalNumber: true,
          updatedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.vehicleOwnership.findFirst({
        where: { vehicleId: vehicle.id, endsAt: null },
        orderBy: { startsAt: 'desc' },
        select: {
          startsAt: true,
          user: {
            select: {
              phoneAreaCode: true,
              phoneNationalNumber: true,
              updatedAt: true,
            },
          },
        },
      }),
    ]);

    return {
      id: vehicle.id,
      licensePlate: vehicle.licensePlate,
      brand: vehicle.version?.model?.brand?.name ?? vehicle.brandName ?? null,
      model: vehicle.version?.model?.name ?? vehicle.modelName ?? null,
      version: vehicle.version?.name ?? null,
      manufactureYear: vehicle.manufactureYear,
      modelYear: vehicle.modelYear,
      ownerPhone: this.resolveOwnerPhone(
        ownerContact,
        ownership?.user,
        ownership?.startsAt,
      ),
    };
  }

  /**
   * Elige qué número precargar y cuál ofrecer como alternativa.
   * Si el contacto del mostrador es anterior al inicio de la titularidad
   * actual, se marca como potencialmente perteneciente al dueño anterior y se
   * prioriza el teléfono del titular (cuando está completo).
   */
  private resolveOwnerPhone(
    contact: PhoneSource | null,
    ownershipUser: PhoneSource | null | undefined,
    ownershipStartsAt: Date | null | undefined,
  ): LookupOwnerPhone {
    const contactSuggestion = this.toSuggestion(
      'owner_contact',
      contact,
      contact?.updatedAt ?? contact?.createdAt,
    );
    const userSuggestion = this.toSuggestion(
      'ownership_user',
      ownershipUser,
      ownershipUser?.updatedAt,
    );

    const contactRecordedAt = contactSuggestion?.recordedAt
      ? new Date(contactSuggestion.recordedAt)
      : null;
    const staleForCurrentOwner = Boolean(
      ownershipStartsAt &&
      contactSuggestion &&
      contactRecordedAt &&
      contactRecordedAt < ownershipStartsAt,
    );

    const contactComplete = this.isComplete(contactSuggestion);
    const userComplete = this.isComplete(userSuggestion);

    let primary: OwnerPhoneSuggestion | null = null;
    let alternative: OwnerPhoneSuggestion | null = null;

    if (contactComplete && userComplete) {
      const preferUser = staleForCurrentOwner;
      primary = preferUser ? userSuggestion : contactSuggestion;
      const other = preferUser ? contactSuggestion : userSuggestion;
      alternative = this.sameNumber(primary, other) ? null : other;
    } else if (contactComplete) {
      primary = contactSuggestion;
    } else if (userComplete) {
      primary = userSuggestion;
    } else if (contactSuggestion) {
      // Par parcial: se precarga igual (la validación del formulario pedirá
      // completarlo). No se ofrece como alternativa un par que no sirve.
      primary = contactSuggestion;
    }

    return {
      primary,
      alternative,
      staleForCurrentOwner,
      currentOwnerSince: ownershipStartsAt?.toISOString() ?? null,
    };
  }

  private toSuggestion(
    source: OwnerPhoneSource,
    value: PhoneSource | null | undefined,
    recordedAt: Date | null | undefined,
  ): OwnerPhoneSuggestion | null {
    const areaCode = this.digits(value?.phoneAreaCode);
    const nationalNumber = this.digits(value?.phoneNationalNumber);
    if (!areaCode && !nationalNumber) return null;

    return {
      areaCode: areaCode || null,
      nationalNumber: nationalNumber || null,
      source,
      recordedAt: recordedAt?.toISOString() ?? null,
    };
  }

  private isComplete(
    value: OwnerPhoneSuggestion | null,
  ): value is OwnerPhoneSuggestion {
    return Boolean(value?.areaCode && value?.nationalNumber);
  }

  private sameNumber(
    a: OwnerPhoneSuggestion,
    b: OwnerPhoneSuggestion,
  ): boolean {
    return this.canonicalNumber(a) === this.canonicalNumber(b);
  }

  /** "011" y "11" son el mismo área: se ignoran ceros a la izquierda. */
  private canonicalNumber(value: OwnerPhoneSuggestion): string {
    const trimZeros = (digits: string | null) =>
      (digits ?? '').replace(/^0+/, '');
    return `${trimZeros(value.areaCode)}${trimZeros(value.nationalNumber)}`;
  }

  private digits(value: string | null | undefined): string {
    return (value ?? '').replace(/\D/g, '');
  }
}
