import sharp from 'sharp';

/**
 * P-2 (concurrencia de sharp): `limitInputPixels` acota UNA imagen, pero no la
 * suma de imágenes procesadas en paralelo. libvips comparte un pool global por
 * proceso, así que N uploads simultáneos pueden multiplicar CPU/RAM aunque
 * cada archivo respete la cota individual.
 *
 * - `sharp.concurrency(1)`: un solo hilo de libvips por proceso (se configura
 *   una única vez al cargar el módulo).
 * - Semáforo in-process de pocos slots: serializa los uploads pesados sin
 *   agregar dependencias (cola simple de promises).
 */
sharp.concurrency(1);

/** Slots simultáneos de procesamiento de imágenes. */
export const SHARP_MAX_CONCURRENCY = 3;

let active = 0;
const queue: Array<() => void> = [];

function acquire(): Promise<void> {
  if (active < SHARP_MAX_CONCURRENCY) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    queue.push(resolve);
  });
}

function release(): void {
  const next = queue.shift();
  if (next) {
    // El slot pasa directo al siguiente: `active` no cambia.
    next();
    return;
  }
  active -= 1;
}

/**
 * Ejecuta `task` con un slot del semáforo. El slot se libera en éxito, error o
 * excepción, así que una tarea que falla no bloquea la cola.
 */
export async function withSharpSlot<T>(task: () => Promise<T>): Promise<T> {
  await acquire();
  try {
    return await task();
  } finally {
    release();
  }
}
