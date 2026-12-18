import { IsArray, IsUUID } from 'class-validator';

/**
 * Reemplazo atómico del set de especialidades vinculadas a un service type
 * (`service_type_specialties`). Un array vacío desvincula todas.
 */
export class SetServiceTypeSpecialtiesDto {
  @IsArray()
  @IsUUID('all', { each: true })
  specialtyIds!: string[];
}
