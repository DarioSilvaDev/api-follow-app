// Se mockea sharp para no cargar el binario nativo: el limiter solo usa
// `sharp.concurrency(1)` a nivel módulo.
jest.mock('sharp', () => ({
  __esModule: true,
  default: Object.assign(jest.fn(), { concurrency: jest.fn() }),
}));

import { SHARP_MAX_CONCURRENCY, withSharpSlot } from './sharp-limiter';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('withSharpSlot (P-2)', () => {
  it('nunca supera el límite y resuelve todas las llamadas', async () => {
    const total = SHARP_MAX_CONCURRENCY + 5;
    let running = 0;
    let maxRunning = 0;
    let completed = 0;
    const releases: Array<() => void> = [];

    const tasks = Array.from({ length: total }, (_, index) =>
      withSharpSlot(async () => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        await new Promise<void>((resolve) => releases.push(resolve));
        running -= 1;
        completed += 1;
        return index;
      }),
    );

    // Deja arrancar el primer lote.
    await flush();
    expect(running).toBe(SHARP_MAX_CONCURRENCY);

    // Cada release completa una tarea y arranca la siguiente.
    for (let i = 0; i < total; i += 1) {
      releases.shift()?.();
      await flush();
    }

    await expect(Promise.all(tasks)).resolves.toEqual(
      Array.from({ length: total }, (_, index) => index),
    );
    expect(completed).toBe(total);
    expect(maxRunning).toBe(SHARP_MAX_CONCURRENCY);
  });

  it('libera el slot cuando la tarea rechaza', async () => {
    await expect(
      withSharpSlot(() => Promise.reject(new Error('sharp failed'))),
    ).rejects.toThrow('sharp failed');

    // Si el slot no se hubiera liberado, esta llamada quedaría pendiente.
    await expect(withSharpSlot(() => Promise.resolve('ok'))).resolves.toBe(
      'ok',
    );
  });
});
