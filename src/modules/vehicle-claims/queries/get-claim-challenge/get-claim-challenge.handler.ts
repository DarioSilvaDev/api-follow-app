import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CLAIM_LINK_INVALID_MESSAGE,
  CLAIM_VERIFY_FAILED_MESSAGE,
} from '../../claim-messages';
import type { ClaimChallengeResponse } from '../../dto/public-claim-response.dto';
import { ClaimChallengeService } from '../../services/claim-challenge.service';
import { ClaimStateService } from '../../services/claim-state.service';
import { effectiveVinLast6 } from '../../../../common/validation/vin';
import { normalizeLicensePlate } from '../../utils/claim-input';

/**
 * GetClaimChallengeHandler — `GET /public/:token/challenge?licensePlate=`.
 *
 * Plate-gated: si la patente no coincide con la del invite, responde el mismo
 * 400 único que `verify` (anti-enumeración). Devuelve el factor aplicable:
 * `vin` si hay sufijo del VIN registrado (el frontend muestra el input de
 * últimos 6) o `manual_review` si no hay dato verificable. Nunca hay opciones.
 */
@Injectable()
export class GetClaimChallengeHandler {
  constructor(
    private readonly state: ClaimStateService,
    private readonly challenge: ClaimChallengeService,
  ) {}

  async execute(
    token: string,
    rawLicensePlate: string | undefined,
  ): Promise<ClaimChallengeResponse> {
    const invite = await this.state.loadByToken(token);
    if (!invite) {
      throw new NotFoundException(CLAIM_LINK_INVALID_MESSAGE);
    }

    this.state.assertOpen(invite);
    this.state.assertNotLocked(invite);

    const plate =
      typeof rawLicensePlate === 'string' ? rawLicensePlate.trim() : '';
    if (
      plate.length === 0 ||
      normalizeLicensePlate(plate) !==
        normalizeLicensePlate(invite.vehicle.licensePlate)
    ) {
      throw new BadRequestException(CLAIM_VERIFY_FAILED_MESSAGE);
    }

    const factor = this.challenge.resolveFactor(
      effectiveVinLast6(invite.vehicle.vinLast6, invite.vehicle.vin),
    );

    return { data: { factor, options: [] } };
  }
}
