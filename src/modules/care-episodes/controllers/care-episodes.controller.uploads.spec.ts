import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';

// uuid@14 es ESM-only; se mockea antes de importar el controller.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

import { CareEpisodesController } from './care-episodes.controller';
import { CleanupUploadsInterceptor } from '../../../common/uploads/temp-upload';

/**
 * P-2: check-in, alta del propietario y adjuntos del taller reciben archivos
 * por multipart. Los tres deben limpiar sus temporales en éxito y error.
 */
describe('CareEpisodesController uploads (P-2)', () => {
  function interceptorsFor(method: string): unknown[] {
    const target = (
      CareEpisodesController.prototype as unknown as Record<string, unknown>
    )[method] as object | undefined;
    return target
      ? ((Reflect.getMetadata(INTERCEPTORS_METADATA, target) ??
          []) as unknown[])
      : [];
  }

  it.each(['checkIn', 'createOwner', 'attach'])(
    '%s incluye CleanupUploadsInterceptor',
    (method) => {
      expect(interceptorsFor(method)).toContain(CleanupUploadsInterceptor);
    },
  );
});
