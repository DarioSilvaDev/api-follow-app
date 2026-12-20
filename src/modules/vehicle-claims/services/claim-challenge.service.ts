import { Injectable } from '@nestjs/common';

export type ClaimFactor = 'vin' | 'manual_review';

export interface ClaimChallengeOption {
  id: string;
  label: string;
}

/**
 * ClaimChallengeService — factor aplicable al reclamo.
 *
 * El segundo factor es sólo los últimos 6 del VIN (`vinLast6` o, en datos
 * legacy, el sufijo del VIN completo). Sin sufijo → revisión manual.
 */
@Injectable()
export class ClaimChallengeService {
  /**
   * `vinLast6` es el sufijo efectivo ya resuelto por el caller
   * (`vinLast6 ?? vin?.slice(-6) ?? null`).
   */
  resolveFactor(vinLast6: string | null): ClaimFactor {
    if (vinLast6 && vinLast6.trim().length > 0) return 'vin';
    return 'manual_review';
  }
}
