import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { normalizeVinLast6 } from '../../../common/validation/vin';

/**
 * Body de `POST /api/vehicle-claims/public/:token/verify`.
 *
 * El backend decide el factor aplicable (F-2): con VIN registrado sólo cuenta
 * `vinLast6`; sin VIN deriva a revisión manual.
 * `vinLast6` es opcional a propósito: su ausencia se resuelve con el mensaje
 * único de verificación (anti-enumeración), no con un error de validación
 * distinto. Por eso sólo valida longitud: I/O/Q o un valor incorrecto caen en
 * el mismo 400 genérico.
 */
export class VerifyClaimDto {
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(/^[A-Za-z0-9]{2,10}$/)
  licensePlate!: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? normalizeVinLast6(value) : value,
  )
  @IsOptional()
  @IsString()
  @Length(6, 6)
  vinLast6?: string;
}
