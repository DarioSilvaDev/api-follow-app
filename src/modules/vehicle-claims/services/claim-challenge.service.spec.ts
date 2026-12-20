import { ClaimChallengeService } from './claim-challenge.service';

describe('ClaimChallengeService — factor del reclamo (F-2)', () => {
  const service = new ClaimChallengeService();

  describe('resolveFactor', () => {
    it('con sufijo del VIN registrado el factor es vin', () => {
      expect(service.resolveFactor('234567')).toBe('vin');
    });

    it('sin sufijo del VIN cae a revisión manual', () => {
      expect(service.resolveFactor(null)).toBe('manual_review');
      expect(service.resolveFactor('   ')).toBe('manual_review');
    });
  });
});
