import { describe, expect, it } from 'vitest';
import { abrirBoveda, crearBoveda, ErrorDescifrado, guardarBoveda, KDF_POR_DEFECTO } from './crypto';
import { esperaSegundos } from './intentos';
import type { Entrada } from './types';

const REC = { pregunta: 'Nombre completo de mi segunda nieta', respuesta: 'María José Pérez' };

const entrada: Entrada = {
  id: '1',
  nombre: 'Correo',
  usuario: 'yo@ejemplo.com',
  contrasena: 'S3creta!',
  url: 'https://ejemplo.com',
  notas: '',
  categoria: 'Correo',
  creada: 1,
  modificada: 1,
};

describe('cifrado de la bóveda', () => {
  it('usa al menos los parámetros mínimos de Argon2id', () => {
    expect(KDF_POR_DEFECTO.memoriaKiB).toBeGreaterThanOrEqual(65536);
    expect(KDF_POR_DEFECTO.iteraciones).toBeGreaterThanOrEqual(3);
  });

  it('cifra y descifra con la contraseña correcta', async () => {
    const { registro, llave, boveda } = await crearBoveda('contraseña maestra 123', REC);
    const guardado = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const abierta = await abrirBoveda(guardado, 'contraseña maestra 123');
    expect(abierta.boveda.entradas).toEqual([entrada]);
  });

  it('falla con contraseña incorrecta', async () => {
    const { registro } = await crearBoveda('contraseña maestra 123', REC);
    await expect(abrirBoveda(registro, 'otra contraseña')).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('detecta datos alterados', async () => {
    const { registro } = await crearBoveda('contraseña maestra 123', REC);
    const bytes = atob(registro.datos).split('');
    bytes[0] = String.fromCharCode(bytes[0].charCodeAt(0) ^ 1);
    const alterado = { ...registro, datos: btoa(bytes.join('')) };
    await expect(abrirBoveda(alterado, 'contraseña maestra 123')).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('usa un IV nuevo en cada guardado y no guarda texto plano', async () => {
    const { registro, llave, boveda } = await crearBoveda('contraseña maestra 123', REC);
    const a = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const b = await guardarBoveda(a, llave, { ...boveda, entradas: [entrada] });
    expect(a.iv).not.toBe(registro.iv);
    expect(b.iv).not.toBe(a.iv);
    expect(b.datos).not.toBe(a.datos);
    expect(JSON.stringify(b)).not.toContain('S3creta!');
    expect(JSON.stringify(b)).not.toContain('contraseña maestra');
  });

  it('genera una sal distinta en cada bóveda', async () => {
    const x = await crearBoveda('misma contraseña 123', REC);
    const y = await crearBoveda('misma contraseña 123', REC);
    expect(x.registro.sal).not.toBe(y.registro.sal);
  });
});

describe('espera tras intentos fallidos', () => {
  it('crece de forma exponencial con tope', () => {
    expect(esperaSegundos(0)).toBe(0);
    expect(esperaSegundos(2)).toBe(0);
    expect(esperaSegundos(3)).toBe(5);
    expect(esperaSegundos(4)).toBe(10);
    expect(esperaSegundos(5)).toBe(20);
    expect(esperaSegundos(99)).toBe(900);
  });
});
