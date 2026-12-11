import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const SEGMENT_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const ACTION_PATTERN = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/;

/**
 * Alta de un permiso del catálogo.
 *
 * El `code` se deriva como `${module}.${resource}.${action}` para garantizar
 * que siempre coincida con la tupla única `(module, resource, action)` y con
 * el formato usado por `@Permissions(...)`.
 */
export class CreatePermissionDto {
  @IsString()
  @MaxLength(50)
  @Matches(SEGMENT_PATTERN, {
    message: 'module must be lowercase alphanumeric with hyphens',
  })
  module!: string;

  @IsString()
  @MaxLength(50)
  @Matches(SEGMENT_PATTERN, {
    message: 'resource must be lowercase alphanumeric with hyphens',
  })
  resource!: string;

  @IsString()
  @MaxLength(50)
  @Matches(ACTION_PATTERN, {
    message: 'action must be lowercase alphanumeric with dots or hyphens',
  })
  action!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string | null;
}
