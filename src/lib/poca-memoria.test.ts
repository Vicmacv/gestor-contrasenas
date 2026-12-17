import { describe, expect, it, vi } from 'vitest';

// Simula un celular que no logra reservar más de 32 MB para Argon2.
vi.mock('./argon2', async (original) => {
  const real = await original<typeof import('./argon2')>();
  return {
    ...real,
    argon2Crudo: (p: string, s: Uint8Array, kdf: { memoriaKiB: number }) =>
      kdf.memoriaKiB > 32768 ? Promise.reject(new RangeError('WebAssembly.Memory(): could not allocate memory')) : real.argon2Crudo(p, s, kdf as never),
  };
});

const { crearBoveda, abrirBoveda, abrirConRecuperacion, KDF_POCA_MEMORIA } = await import('./crypto');

describe('celular con poca memoria', () => {
  it('crea la bóveda con el plan B y luego abre con la maestra y con la respuesta', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1', { pregunta: 'Nombre completo de mi segunda nieta', respuesta: 'María José Pérez' });
    expect(registro.kdf).toEqual(KDF_POCA_MEMORIA);
    expect(registro.recuperacion!.kdf).toEqual(KDF_POCA_MEMORIA);
    expect((await abrirBoveda(registro, 'maestra de prueba 1')).boveda.entradas).toEqual([]);
    await expect(abrirConRecuperacion(registro, 'maria jose perez')).resolves.toBeTruthy();
  });
});
