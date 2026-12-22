import { sanitizeUrl } from './sanitize-url';

describe('sanitizeUrl', () => {
  it('redacts one-shot path tokens and keeps the rest of the route', () => {
    expect(sanitizeUrl('/api/vehicle-claims/public/abc123/challenge')).toBe(
      '/api/vehicle-claims/public/{token}/challenge',
    );
  });

  it('redacts query tokens', () => {
    expect(sanitizeUrl('/api/auth/verify-email?token=secret&lang=es')).toBe(
      '/api/auth/verify-email?token=[REDACTED]&lang=es',
    );
  });

  it('redacts the workshop vehicle lookup plate (F-20 / P1-11)', () => {
    expect(sanitizeUrl('/api/care-episodes/lookup?plate=ABC123')).toBe(
      '/api/care-episodes/lookup?plate=[REDACTED]',
    );
  });

  it('redacts every plate occurrence without touching other params', () => {
    expect(sanitizeUrl('/api/care-episodes/lookup?x=1&plate=AB123CD&y=2')).toBe(
      '/api/care-episodes/lookup?x=1&plate=[REDACTED]&y=2',
    );
  });
});
