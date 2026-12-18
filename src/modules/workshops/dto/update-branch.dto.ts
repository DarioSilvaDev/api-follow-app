import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * PATCH /workshops/:id/branches/:branchId (`workshop.branch.update`).
 *
 * Solo los datos que el taller puede editar de una sucursal: nombre y
 * contacto/ubicación. Deliberadamente NO incluye:
 * - `isHeadquarters`: BE-003 (el backend todavía no garantiza una sola sede).
 * - `isActive`: `GET /workshops/:id` solo devuelve sucursales activas y no hay
 *   listado de inactivas; desactivar desde acá la dejaría inmanejable.
 *
 * Los decoradores espejan `CreateBranchDto` para que alta y edición validen
 * igual.
 */
export class UpdateBranchDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  street?: string;

  @IsOptional()
  @IsString()
  streetNumber?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  postalCode?: string;
}
