import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const SEGMENT_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const ACTION_PATTERN = /^[a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)*$/;

/**
 * Edición de un permiso del catálogo.
 *
 * El superadmin puede editar `module`, `resource`, `action` y `description`.
 * El `code` no viaja en el body: se deriva como `${module}.${resource}.${action}`
 * en el handler. Cambiar el código afecta el enforcement de los decoradores
 * `@Permissions(...)`, por eso la operación está restringida a super_admin.
 */
export class UpdatePermissionDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Matches(SEGMENT_PATTERN, {
    message: 'module must be lowercase alphanumeric with hyphens',
  })
  module?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Matches(SEGMENT_PATTERN, {
    message: 'resource must be lowercase alphanumeric with hyphens',
  })
  resource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Matches(ACTION_PATTERN, {
    message: 'action must be lowercase alphanumeric with dots or hyphens',
  })
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string | null;
}
