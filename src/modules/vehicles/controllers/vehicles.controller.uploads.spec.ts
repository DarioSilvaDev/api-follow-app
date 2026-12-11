import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';

// uuid@14 es ESM-only; se mockea antes de importar el controller.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));

import { VehiclesController } from './vehicles.controller';
import { CleanupUploadsInterceptor } from '../../../common/uploads/temp-upload';

/**
 * P-2: los uploads de vehículo usan staging en disco (multer `dest`) y
 * limpieza garantizada de temporales. El interceptor de limpieza debe estar
 * registrado en ambas rutas multipart.
 */
describe('VehiclesController uploads (P-2)', () => {
  function interceptorsFor(method: string): unknown[] {
    const target = (
      VehiclesController.prototype as unknown as Record<string, unknown>
    )[method] as object | undefined;
    return target
      ? ((Reflect.getMetadata(INTERCEPTORS_METADATA, target) ??
          []) as unknown[])
      : [];
  }

  it.each(['uploadPhoto', 'uploadDocument'])(
    '%s incluye CleanupUploadsInterceptor',
    (method) => {
      expect(interceptorsFor(method)).toContain(CleanupUploadsInterceptor);
    },
  );
});
