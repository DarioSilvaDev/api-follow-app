import { resolveCorsOrigins } from './cors-origins';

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

  it('en desarrollo sin variable devuelve sólo localhost (comportamiento previo)', () => {
    expect(resolveCorsOrigins(undefined, 'development')).toEqual([
      'http://localhost:3000',
    ]);
  });

  it('con `*` devuelve true (reflect) para que credentials no falle', () => {
    expect(resolveCorsOrigins('*', 'production')).toBe(true);
    expect(resolveCorsOrigins('*', 'development')).toBe(true);
  });

  it('sin variable en producción devuelve true en vez de bloquear todo', () => {
    expect(resolveCorsOrigins(undefined, 'production')).toBe(true);
  });
});
