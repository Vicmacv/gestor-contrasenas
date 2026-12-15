import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Mod = typeof import('./portapapeles');
let m: Mod;
let contenido: string;
let leer: 'ok' | 'denegado';
let escribirFalla: boolean;
const escrituras: string[] = [];

/** crypto.subtle.digest termina fuera de los temporizadores simulados: esperamos a la condición. */
async function esperarHasta(cond: () => boolean) {
  for (let i = 0; i < 500 && !cond(); i++) await new Promise((r) => setImmediate(r));
  expect(cond()).toBe(true);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); // setImmediate real, para esperar a crypto.subtle
  vi.resetModules();
  contenido = '';
  leer = 'ok';
  escribirFalla = false;
  escrituras.length = 0;
  vi.stubGlobal('navigator', {
    clipboard: {
      writeText: async (t: string) => {
        if (escribirFalla) throw new DOMException('Document is not focused', 'NotAllowedError');
        contenido = t;
        escrituras.push(t);
      },
      readText: async () => {
        if (leer === 'denegado') throw new DOMException('denied', 'NotAllowedError');
        return contenido;
      },
    },
  });
  m = await import('./portapapeles');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('copiar con limpieza', () => {
  it('copia y no limpia antes de los 30 s', async () => {
    await m.copiarConLimpieza('secreto-123');
    expect(contenido).toBe('secreto-123');
    await vi.advanceTimersByTimeAsync(29_000);
    expect(contenido).toBe('secreto-123');
  });

  it('limpia a los 30 s si aún contiene la contraseña', async () => {
    await m.copiarConLimpieza('secreto-123');
    await vi.advanceTimersByTimeAsync(30_100);
    await esperarHasta(() => m.estado() === null);
    expect(contenido).toBe('');
  });

  it('NO limpia si el portapapeles ya tiene otra cosa', async () => {
    await m.copiarConLimpieza('secreto-123');
    contenido = 'otra cosa que copié después';
    await vi.advanceTimersByTimeAsync(30_100);
    await esperarHasta(() => m.estado() === null);
    expect(contenido).toBe('otra cosa que copié después');
  });

  it('si no puede leer el portapapeles, limpia igual (no se puede verificar)', async () => {
    await m.copiarConLimpieza('secreto-123');
    leer = 'denegado';
    await vi.advanceTimersByTimeAsync(30_100);
    await esperarHasta(() => m.estado() === null);
    expect(contenido).toBe('');
  });

  it('copiar de nuevo reinicia el plazo', async () => {
    await m.copiarConLimpieza('uno-11111');
    await vi.advanceTimersByTimeAsync(20_000);
    await m.copiarConLimpieza('dos-22222');
    await vi.advanceTimersByTimeAsync(20_000); // 40 s desde la primera, 20 s desde la segunda
    expect(contenido).toBe('dos-22222');
    await vi.advanceTimersByTimeAsync(10_500);
    await esperarHasta(() => m.estado() === null);
    expect(contenido).toBe('');
  });

  it('limpiarAhora borra ya (al bloquear) solo si sigue siendo la contraseña', async () => {
    await m.copiarConLimpieza('secreto-123');
    await m.limpiarAhora();
    expect(contenido).toBe('');

    await m.copiarConLimpieza('secreto-456');
    contenido = 'ajeno';
    await m.limpiarAhora();
    expect(contenido).toBe('ajeno');
  });

  it('si no puede escribir (sin foco), reintenta hasta lograrlo', async () => {
    await m.copiarConLimpieza('secreto-123');
    escribirFalla = true;
    await vi.advanceTimersByTimeAsync(30_100);
    await esperarHasta(() => vi.getTimerCount() === 1); // quedó un reintento programado
    expect(contenido).toBe('secreto-123');
    expect(m.estado()).not.toBeNull();
    escribirFalla = false;
    await vi.advanceTimersByTimeAsync(3_100);
    await esperarHasta(() => m.estado() === null);
    expect(contenido).toBe('');
  });

  it('no retiene el texto copiado, solo su huella', async () => {
    await m.copiarConLimpieza('secreto-123');
    expect(JSON.stringify(m.estado())).not.toContain('secreto-123');
  });
});
