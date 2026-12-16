import { Type } from 'class-transformer';
import { IsNotEmpty, ValidateNested } from 'class-validator';
import { TransferRecipientDto } from './transfer-vehicle.dto';

/**
 * Body de `POST /vehicles/:id/transfer/preview`.
 *
 * Solo el destinatario: el preview es el paso de resumen ANTES de confirmar,
 * por lo que no lleva `confirmation` (no crea nada) ni notas (no se persisten).
 */
export class PreviewTransferRecipientDto {
  @IsNotEmpty()
  @ValidateNested()
  @Type(() => TransferRecipientDto)
  recipient!: TransferRecipientDto;
}
