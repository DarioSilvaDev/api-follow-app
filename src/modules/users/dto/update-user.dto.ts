import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Campos editables por un administrador vía `PATCH /users/:id`.
 *
 * `email` y `password` quedan FUERA a propósito: el email solo debe cambiar
 * por flujos verificados de la cuenta y la contraseña por el flujo de
 * credenciales/reset. Permitirlos acá habilitaba toma de control de cuenta
 * (cambiar el email de la víctima + forgot/reset password).
 */
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;
}
