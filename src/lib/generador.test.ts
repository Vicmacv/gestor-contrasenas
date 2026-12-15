import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  enteroAleatorio, generarContrasena, limitarLongitud, OPCIONES_POR_DEFECTO, type OpcionesGenerador,
} from './generador';

const base: OpcionesGenerador = { ...OPCIONES_POR_DEFECTO };
const clases = {
  mayusculas: /[A-Z]/, minusculas: /[a-z]/, numeros: /[0-9]/, simbolos: /[^A-Za-z0-9]/,
} as const;

afterEach(() => vi.restoreAllMocks());

describe('generador de contraseñas', () => {
  it('respeta la longitud de 8 a 64', () => {
    for (const n of [8, 9, 20, 33, 64]) expect(generarContrasena({ ...base, longitud: n })).toHaveLength(n);
  });

  it('limita longitudes fuera de rango', () => {
    expect(limitarLongitud(3)).toBe(8);
    expect(limitarLongitud(1000)).toBe(64);
    expect(limitarLongitud(NaN)).toBe(20);
    expect(generarContrasena({ ...base, longitud: 500 })).toHaveLength(64);
  });

  it('usa solo los tipos elegidos y siempre incluye al menos uno de cada uno', () => {
    const tipos = Object.keys(clases) as (keyof typeof clases)[];
    for (let mascara = 1; mascara < 16; mascara++) {
      const elegidos = tipos.filter((_, i) => mascara & (1 << i));
      const opc = { ...base, longitud: 8, ...Object.fromEntries(tipos.map((t) => [t, elegidos.includes(t)])) };
      for (let k = 0; k < 40; k++) {
        const p = generarContrasena(opc as OpcionesGenerador);
        for (const t of tipos) expect(clases[t].test(p), `${t} en ${p} (${elegidos})`).toBe(elegidos.includes(t));
      }
    }
  });

  it('falla si no se elige ningún tipo', () => {
    expect(() =>
      generarContrasena({ longitud: 12, mayusculas: false, minusculas: false, numeros: false, simbolos: false }),
    ).toThrow();
  });

  it('usa crypto.getRandomValues y nunca Math.random', () => {
    const mr = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random prohibido');
    });
    const grv = vi.spyOn(crypto, 'getRandomValues');
    generarContrasena(base);
    expect(grv).toHaveBeenCalled();
    expect(mr).not.toHaveBeenCalled();
    expect(readFileSync(new URL('./generador.ts', import.meta.url), 'utf8')).not.toMatch(/Math\.random\s*\(/);
  });

  it('el entero aleatorio es uniforme (sin sesgo de módulo)', () => {
    const cuenta = [0, 0, 0];
    for (let i = 0; i < 30000; i++) cuenta[enteroAleatorio(3)]++;
    for (const c of cuenta) expect(c).toBeGreaterThan(9500), expect(c).toBeLessThan(10500);
  });

  it('no repite contraseñas', () => {
    const s = new Set(Array.from({ length: 500 }, () => generarContrasena(base)));
    expect(s.size).toBe(500);
  });
});
