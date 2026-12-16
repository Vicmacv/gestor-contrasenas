import { describe, expect, it } from 'vitest';
import {
  abrirBoveda,
  abrirConRecuperacion,
  aBase64,
  conMaestraNueva,
  conRecuperacionNueva,
  crearBoveda,
  derivarLlave,
  ErrorDescifrado,
  generarClaveRecuperacion,
  guardarBoveda,
  KDF_POR_DEFECTO,
  llaveDatosConMaestra,
  normalizarClave,
} from './crypto';
import type { Boveda, Entrada, RegistroBovedaV1 } from './types';

const entrada: Entrada = {
  id: '1', nombre: 'Correo', usuario: 'yo@ejemplo.com', contrasena: 'S3creta!-única', url: '',
  notas: 'nota-privada', categoria: 'Correo', creada: 1, modificada: 1,
};

/** Construye una bóveda con el formato ANTIGUO (v1), tal como la guardaba la versión 0.5.0. */
async function bovedaV1(maestra: string, boveda: Boveda): Promise<RegistroBovedaV1> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const llave = await derivarLlave(maestra, sal, KDF_POR_DEFECTO);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(JSON.stringify(boveda)));
  return { version: 1, kdf: KDF_POR_DEFECTO, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) };
}

describe('clave de recuperación', () => {
  it('son 128 bits en 8 grupos de 4 hexadecimales, distinta cada vez', () => {
    const a = generarClaveRecuperacion();
    expect(a).toMatch(/^([0-9A-F]{4}-){7}[0-9A-F]{4}$/);
    expect(generarClaveRecuperacion()).not.toBe(a);
  });

  it('normaliza guiones, espacios y minúsculas, y rechaza lo inválido', () => {
    const a = generarClaveRecuperacion();
    expect(normalizarClave(a.toLowerCase().replace(/-/g, ' '))).toBe(a.replace(/-/g, ''));
    expect(normalizarClave('1234')).toBeNull();
    expect(normalizarClave('Z'.repeat(32))).toBeNull();
  });

  it('usa crypto.getRandomValues y no Math.random', () => {
    const original = Math.random;
    Math.random = () => { throw new Error('Math.random no debe usarse'); };
    try {
      expect(() => generarClaveRecuperacion()).not.toThrow();
    } finally {
      Math.random = original;
    }
  });
});

describe('bóveda v2 con llave de datos envuelta dos veces', () => {
  it('se abre con la maestra y con la clave de recuperación, con el mismo contenido', async () => {
    const { registro, llave, boveda, claveRecuperacion } = await crearBoveda('maestra de prueba 1');
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const conMaestra = await abrirBoveda(guardada, 'maestra de prueba 1');
    const conClave = await abrirConRecuperacion(guardada, claveRecuperacion.toLowerCase());
    expect(conMaestra.boveda.entradas).toEqual([entrada]);
    expect(conClave.boveda.entradas).toEqual([entrada]);
    expect(conMaestra.migrado).toBe(false);
    conClave.crudo.fill(0);
  });

  it('una clave de recuperación incorrecta falla; la maestra no sirve como clave', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1');
    await expect(abrirConRecuperacion(registro, generarClaveRecuperacion())).rejects.toBeInstanceOf(ErrorDescifrado);
    await expect(abrirConRecuperacion(registro, 'maestra de prueba 1')).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('la recuperación tiene su propia sal e IV, distintos de los de la maestra', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1');
    const r = registro.recuperacion!;
    expect(r.sal).not.toBe(registro.sal);
    expect(r.iv).not.toBe(registro.llaveMaestra.iv);
    expect(r.datos).not.toBe(registro.llaveMaestra.datos);
  });

  it('no deja nada legible: ni la maestra, ni la clave, ni la llave de datos, ni las entradas', async () => {
    const { registro, llave, boveda, claveRecuperacion } = await crearBoveda('maestra de prueba 1');
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const texto = JSON.stringify(guardada);
    for (const secreto of ['maestra de prueba', claveRecuperacion, claveRecuperacion.replace(/-/g, ''), 'S3creta', 'nota-privada', 'yo@ejemplo']) {
      expect(texto).not.toContain(secreto);
    }
    const crudo = await llaveDatosConMaestra(guardada, 'maestra de prueba 1');
    const b64 = aBase64(crudo);
    const hex = Array.from(crudo, (b) => b.toString(16).padStart(2, '0')).join('');
    expect(texto).not.toContain(b64);
    expect(texto.toLowerCase()).not.toContain(hex);
    crudo.fill(0);
  });

  it('cambiar la maestra con la clave de recuperación conserva los datos y anula la maestra vieja', async () => {
    const { registro, llave, boveda, claveRecuperacion } = await crearBoveda('maestra vieja 123');
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const r = await abrirConRecuperacion(guardada, claveRecuperacion);
    const nuevo = await conMaestraNueva(guardada, r.crudo, 'maestra nueva 456');
    r.crudo.fill(0);
    expect(nuevo.sal).not.toBe(guardada.sal);
    await expect(abrirBoveda(nuevo, 'maestra vieja 123')).rejects.toBeInstanceOf(ErrorDescifrado);
    expect((await abrirBoveda(nuevo, 'maestra nueva 456')).boveda.entradas).toEqual([entrada]);
    // la clave de recuperación sigue sirviendo
    const otra = await abrirConRecuperacion(nuevo, claveRecuperacion);
    expect(otra.boveda.entradas).toEqual([entrada]);
    otra.crudo.fill(0);
  });

  it('una clave de recuperación nueva anula la anterior', async () => {
    const { registro, claveRecuperacion } = await crearBoveda('maestra de prueba 1');
    const crudo = await llaveDatosConMaestra(registro, 'maestra de prueba 1');
    const { registro: nuevo, claveRecuperacion: segunda } = await conRecuperacionNueva(registro, crudo);
    crudo.fill(0);
    expect(segunda).not.toBe(claveRecuperacion);
    await expect(abrirConRecuperacion(nuevo, claveRecuperacion)).rejects.toBeInstanceOf(ErrorDescifrado);
    (await abrirConRecuperacion(nuevo, segunda)).crudo.fill(0);
    await expect(llaveDatosConMaestra(registro, 'otra maestra 999')).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('una envoltura no puede pasarse por la otra (datos autenticados)', async () => {
    const { registro, claveRecuperacion } = await crearBoveda('maestra de prueba 1');
    const intercambiado = { ...registro, recuperacion: { ...registro.recuperacion!, iv: registro.llaveMaestra.iv, datos: registro.llaveMaestra.datos } };
    await expect(abrirConRecuperacion(intercambiado, claveRecuperacion)).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('guardar re-cifra con IV nuevo y conserva las dos envolturas', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1');
    const a = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    expect(a.iv).not.toBe(registro.iv);
    expect(a.llaveMaestra).toEqual(registro.llaveMaestra);
    expect(a.recuperacion).toEqual(registro.recuperacion);
  });
});

describe('migración de una bóveda v1', () => {
  it('conserva todos los datos, queda en v2 sin clave de recuperación y se abre de nuevo', async () => {
    const original: Boveda = { version: 1, entradas: [entrada, { ...entrada, id: '2', nombre: 'Banco' }] };
    const v1 = await bovedaV1('maestra antigua 123', original);
    const abierta = await abrirBoveda(v1, 'maestra antigua 123');
    expect(abierta.migrado).toBe(true);
    expect(abierta.registro.version).toBe(2);
    expect(abierta.registro.recuperacion).toBeNull();
    expect(abierta.boveda).toEqual(original);
    // el registro migrado se abre con la misma maestra y mantiene la sal
    expect(abierta.registro.sal).toBe(v1.sal);
    const otra = await abrirBoveda(abierta.registro, 'maestra antigua 123');
    expect(otra.migrado).toBe(false);
    expect(otra.boveda).toEqual(original);
    expect(JSON.stringify(abierta.registro)).not.toContain('S3creta');
  });

  it('con maestra incorrecta falla y no migra', async () => {
    const v1 = await bovedaV1('maestra antigua 123', { version: 1, entradas: [entrada] });
    await expect(abrirBoveda(v1, 'incorrecta 12345')).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('tras migrar se puede generar la clave de recuperación', async () => {
    const v1 = await bovedaV1('maestra antigua 123', { version: 1, entradas: [entrada] });
    const m = await abrirBoveda(v1, 'maestra antigua 123');
    const crudo = await llaveDatosConMaestra(m.registro, 'maestra antigua 123');
    const { registro, claveRecuperacion } = await conRecuperacionNueva(m.registro, crudo);
    crudo.fill(0);
    const r = await abrirConRecuperacion(registro, claveRecuperacion);
    expect(r.boveda.entradas).toEqual([entrada]);
    r.crudo.fill(0);
  });
});
