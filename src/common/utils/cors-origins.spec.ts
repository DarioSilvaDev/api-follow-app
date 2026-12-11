import { isOriginAllowed, resolveCorsOrigins } from './cors-origins';

describe('resolveCorsOrigins', () => {
  it('parsea la lista separada por comas', () => {
    expect(
      resolveCorsOrigins(
        'https://a.example.com,https://b.example.com',
        'production',
      ),
    ).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('recorta espacios, baja a minúsculas y quita la barra final', () => {
    expect(
      resolveCorsOrigins(
        ' https://autentia-ui.vercel.app/ , https://Preview-App.vercel.app/ ',
        'production',
      ),
    ).toEqual([
      'https://autentia-ui.vercel.app',
      'https://preview-app.vercel.app',
    ]);
  });

  it('descarta entradas vacías', () => {
    expect(resolveCorsOrigins('https://a.example.com,,', 'production')).toEqual(
      ['https://a.example.com'],
    );
  });

  it('en producción NO agrega localhost', () => {
    expect(resolveCorsOrigins('https://a.example.com', 'production')).toEqual([
      'https://a.example.com',
    ]);
  });

  it('en desarrollo agrega localhost:3000 sin duplicarlo', () => {
    expect(resolveCorsOrigins('https://a.example.com', 'development')).toEqual([
      'https://a.example.com',
      'http://localhost:3000',
    ]);
    expect(resolveCorsOrigins('http://localhost:3000', 'development')).toEqual([
      'http://localhost:3000',
    ]);
  });

  it('en desarrollo sin variable devuelve sólo localhost', () => {
    expect(resolveCorsOrigins(undefined, 'development')).toEqual([
      'http://localhost:3000',
    ]);
  });

  it('en desarrollo `*` se descarta: nunca refleja cualquier origen', () => {
    expect(resolveCorsOrigins('*', 'development')).toEqual([
      'http://localhost:3000',
    ]);
  });

  it('en producción `*` falla rápido', () => {
    expect(() => resolveCorsOrigins('*', 'production')).toThrow(/CORS_ORIGIN/);
    expect(() =>
      resolveCorsOrigins('https://a.example.com,*', 'production'),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('sin variable en producción falla rápido en vez de reflejar todo', () => {
    expect(() => resolveCorsOrigins(undefined, 'production')).toThrow(
      /CORS_ORIGIN/,
    );
    expect(() => resolveCorsOrigins(' , ', 'production')).toThrow(
      /CORS_ORIGIN/,
    );
  });

  describe('CORS_ORIGIN_PATTERNS', () => {
    const previewPattern =
      '^https://autentia-[a-z0-9-]+-dariosilvadev-3781s-projects\\.vercel\\.app$';

    it('matchea previews por regex sin aceptar otros hosts', () => {
      const allowed = resolveCorsOrigins(
        'https://app.example.com',
        'production',
        previewPattern,
      );

      expect(
        isOriginAllowed(
          'https://autentia-fzvntkjrw-dariosilvadev-3781s-projects.vercel.app',
          allowed,
        ),
      ).toBe(true);
      expect(isOriginAllowed('https://app.example.com', allowed)).toBe(true);
      expect(isOriginAllowed('https://evil.example.net', allowed)).toBe(false);
      expect(
        isOriginAllowed(
          'https://autentia-fzvntkjrw-dariosilvadev-3781s-projects.vercel.app.evil.com',
          allowed,
        ),
      ).toBe(false);
    });

    it('auto-ancla el pattern: no matchea por substring', () => {
      const allowed = resolveCorsOrigins(
        'https://app.example.com',
        'production',
        'vercel\\.app',
      );
      expect(isOriginAllowed('https://x.vercel.app', allowed)).toBe(false);
    });

    it('rechaza un pattern inválido al arrancar', () => {
      expect(() =>
        resolveCorsOrigins('https://a.example.com', 'production', '[invalid'),
      ).toThrow(/CORS_ORIGIN_PATTERNS/);
    });

    it('en producción alcanza con un pattern si no hay orígenes exactos', () => {
      expect(() =>
        resolveCorsOrigins(undefined, 'production', previewPattern),
      ).not.toThrow();
    });

    it('isOriginAllowed nunca acepta null, vacío ni ausente', () => {
      const allowed = resolveCorsOrigins(
        'https://app.example.com',
        'production',
        '.*',
      );
      expect(isOriginAllowed('null', allowed)).toBe(false);
      expect(isOriginAllowed('', allowed)).toBe(false);
      expect(isOriginAllowed(undefined, allowed)).toBe(false);
    });
  });
});
