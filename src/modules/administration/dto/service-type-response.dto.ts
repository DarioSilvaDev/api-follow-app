import { ServiceType, Specialty } from '@prisma/client';

/** ServiceType con las relaciones que expone el panel admin. */
export type ServiceTypeWithRelations = ServiceType & {
  specialties: Array<{ specialtyId: string; specialty: Specialty }>;
  _count?: { links: number };
};

export class ServiceTypeResponseDto {
  id!: string;
  code!: string;
  name!: string;
  description!: string | null;
  isActive!: boolean;
  /** Episodios de cuidado que referencian este tipo (si > 0, desactivar en vez de borrar). */
  usageCount!: number;
  specialties!: Array<{ id: string; code: string; name: string }>;

  static from(serviceType: ServiceTypeWithRelations): ServiceTypeResponseDto {
    return {
      id: serviceType.id,
      code: serviceType.code,
      name: serviceType.name,
      description: serviceType.description,
      isActive: serviceType.isActive,
      usageCount: serviceType._count?.links ?? 0,
      specialties: serviceType.specialties.map((link) => ({
        id: link.specialty.id,
        code: link.specialty.code,
        name: link.specialty.name,
      })),
    };
  }
}
