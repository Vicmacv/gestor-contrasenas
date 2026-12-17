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
  guardarBoveda,
  KDF_POR_DEFECTO,
  KDF_RESPUESTA,
  llaveDatosConMaestra,
} from './crypto';
import { normalizarRespuesta, validarRecuperacion } from './respuesta';
import type { Boveda, Entrada, RecuperacionClave, RegistroBovedaV1, RegistroBovedaV2 } from './types';

const REC = { pregunta: 'Nombre completo de mi segunda nieta', respuesta: 'María José Pérez' };
const entrada: Entrada = {
  id: '1', nombre: 'Correo', usuario: 'yo@ejemplo.com', contrasena: 'S3creta!-única', url: '',
  notas: 'nota-privada', categoria: 'Correo', creada: 1, modificada: 1,
};

/** Bóveda con el formato ANTIGUO v1 (versión 0.5.0). */
async function bovedaV1(maestra: string, boveda: Boveda): Promise<RegistroBovedaV1> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const llave = await derivarLlave(maestra, sal, KDF_POR_DEFECTO);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(JSON.stringify(boveda)));
  return { version: 1, kdf: KDF_POR_DEFECTO, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) };
}

/** Convierte un registro nuevo al formato de la 0.6.0: recuperación con clave aleatoria de 128 bits. */
async function comoVersion060(registro: RegistroBovedaV2, maestra: string, claveHex: string): Promise<RegistroBovedaV2> {
  const crudo = await llaveDatosConMaestra(registro, maestra);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const kek = await derivarLlave(claveHex, sal, KDF_POR_DEFECTO);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode('gestor-contrasenas/llave-datos/recuperacion/v2');
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, kek, crudo as BufferSource);
  crudo.fill(0);
  const rec: RecuperacionClave = { kdf: KDF_POR_DEFECTO, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) };
  return { ...registro, recuperacion: rec };
}

describe('normalización y reglas de la respuesta', () => {
  it('«María José  Pérez» y «maria jose perez» dan la misma forma', () => {
    expect(normalizarRespuesta('  María José   Pérez ')).toBe('maria jose perez');
    expect(normalizarRespuesta('MARIA JOSE PEREZ')).toBe('maria jose perez');
    expect(normalizarRespuesta('Muñoz Ñandú')).toBe('munoz nandu');
  });

  it('exige 2 palabras y 12 letras, y que la confirmación coincida', () => {
    const P = 'Nombre completo de mi segunda nieta';
    expect(validarRecuperacion(P, 'Maria Jose Perez', 'maria jose  perez')).toBeNull();
    expect(validarRecuperacion(P, 'Anastasiaxyz', 'Anastasiaxyz')).toMatch(/2 palabras/);
    expect(validarRecuperacion(P, 'Ana Lopez Rui', 'Ana Lopez Rui')).toMatch(/12 letras/); // 11 letras
    expect(validarRecuperacion(P, 'Ana Lopez Ruiz', 'Ana Lopez Ruiz')).toBeNull(); // 12 letras
    expect(validarRecuperacion(P, 'a b 1 2 3 4 5 6 7 8 9', 'a b 1 2 3 4 5 6 7 8 9')).toMatch(/12 letras/); // los números no cuentan
    expect(validarRecuperacion(P, 'Maria Jose Perez', 'Maria Jose Lopez')).toMatch(/no coinciden/);
    expect(validarRecuperacion('corta', 'Maria Jose Perez', 'Maria Jose Perez')).toMatch(/pregunta/);
  });
});

describe('bóveda con recuperación por pregunta y respuesta', () => {
  it('usa Argon2id de 64 MB y 6 iteraciones (cabe en celulares modestos), más pesado que la maestra, con sal propia', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1', REC);
    const r = registro.recuperacion!;
    expect(r.tipo).toBe('respuesta');
    expect(KDF_RESPUESTA).toEqual({ memoriaKiB: 65536, iteraciones: 6, paralelismo: 1 });
    expect(r.kdf).toEqual(KDF_RESPUESTA);
    expect(r.kdf.memoriaKiB).toBeLessThanOrEqual(65536);
    expect(r.kdf.iteraciones).toBeGreaterThan(registro.kdf.iteraciones);
    expect(r.sal).not.toBe(registro.sal);
    expect(r.iv).not.toBe(registro.llaveMaestra.iv);
  });

  it('se abre con la maestra y con la respuesta, con y sin acentos, mayúsculas o espacios de más', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1', REC);
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    expect((await abrirBoveda(guardada, 'maestra de prueba 1')).boveda.entradas).toEqual([entrada]);
    for (const intento of ['María José Pérez', 'maria jose perez', 'MARIA   JOSE PEREZ ', '  mAríA jOsÉ pErEz']) {
      const r = await abrirConRecuperacion(guardada, intento);
      expect(r.boveda.entradas).toEqual([entrada]);
      r.crudo.fill(0);
    }
  });

  it('una respuesta incorrecta falla, y la maestra no sirve como respuesta', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1', REC);
    for (const mala of ['Maria Jose Lopez', 'maria', '', 'maestra de prueba 1']) {
      await expect(abrirConRecuperacion(registro, mala)).rejects.toBeInstanceOf(ErrorDescifrado);
    }
  });

  it('rechaza crear con una respuesta que no cumple las reglas', async () => {
    await expect(crearBoveda('maestra de prueba 1', { pregunta: REC.pregunta, respuesta: 'Ana' })).rejects.toThrow();
  });

  it('no deja nada legible: ni la maestra, ni la pregunta en claro como secreto, ni la respuesta, ni la llave de datos', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1', REC);
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const texto = JSON.stringify(guardada);
    expect(texto).toContain(REC.pregunta); // la pregunta es visible a propósito
    for (const secreto of ['maestra de prueba', 'María José', 'Maria Jose', 'maria jose', 'perez', 'Pérez', 'S3creta', 'nota-privada', 'yo@ejemplo']) {
      expect(texto.toLowerCase()).not.toContain(secreto.toLowerCase());
    }
    const crudo = await llaveDatosConMaestra(guardada, 'maestra de prueba 1');
    const hex = Array.from(crudo, (b) => b.toString(16).padStart(2, '0')).join('');
    expect(texto).not.toContain(aBase64(crudo));
    expect(texto.toLowerCase()).not.toContain(hex);
    crudo.fill(0);
  });

  it('si alguien cambia la pregunta en disco, la recuperación falla (la pregunta está autenticada)', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1', REC);
    const alterado = { ...registro, recuperacion: { ...registro.recuperacion!, pregunta: 'Otra pregunta distinta' } } as RegistroBovedaV2;
    await expect(abrirConRecuperacion(alterado, REC.respuesta)).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('una envoltura no puede pasarse por la otra', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1', REC);
    const mezclado = { ...registro, recuperacion: { ...registro.recuperacion!, iv: registro.llaveMaestra.iv, datos: registro.llaveMaestra.datos } } as RegistroBovedaV2;
    await expect(abrirConRecuperacion(mezclado, REC.respuesta)).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('cambiar la maestra con la respuesta conserva los datos y anula la maestra vieja', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra vieja 123', REC);
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const r = await abrirConRecuperacion(guardada, 'maria jose perez');
    const nuevo = await conMaestraNueva(guardada, r.crudo, 'maestra nueva 456');
    r.crudo.fill(0);
    await expect(abrirBoveda(nuevo, 'maestra vieja 123')).rejects.toBeInstanceOf(ErrorDescifrado);
    expect((await abrirBoveda(nuevo, 'maestra nueva 456')).boveda.entradas).toEqual([entrada]);
    expect(nuevo.recuperacion).toEqual(guardada.recuperacion);
  });

  it('cambiar la pregunta y respuesta anula las anteriores y usa sal nueva', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1', REC);
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const crudo = await llaveDatosConMaestra(guardada, 'maestra de prueba 1');
    const nuevo = await conRecuperacionNueva(guardada, crudo, { pregunta: 'Calle donde crecí de niño', respuesta: 'Avenida Los Olivos' });
    crudo.fill(0);
    expect(nuevo.recuperacion!.sal).not.toBe(guardada.recuperacion!.sal);
    await expect(abrirConRecuperacion(nuevo, REC.respuesta)).rejects.toBeInstanceOf(ErrorDescifrado);
    const r = await abrirConRecuperacion(nuevo, 'avenida los olivos');
    expect(r.boveda.entradas).toEqual([entrada]);
    r.crudo.fill(0);
    expect((await abrirBoveda(nuevo, 'maestra de prueba 1')).boveda.entradas).toEqual([entrada]);
  });

  it('guardar re-cifra con IV nuevo y conserva las dos envolturas', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1', REC);
    const a = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    expect(a.iv).not.toBe(registro.iv);
    expect(a.llaveMaestra).toEqual(registro.llaveMaestra);
    expect(a.recuperacion).toEqual(registro.recuperacion);
  });
});

describe('migración desde la 0.6.0 (clave aleatoria) y desde la 0.5.0 (v1)', () => {
  const CLAVE = '0123456789ABCDEF0123456789ABCDEF';

  it('la clave aleatoria antigua sigue abriendo la bóveda hasta que se reemplace', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1', REC);
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const antigua = await comoVersion060(guardada, 'maestra de prueba 1', CLAVE);
    expect(antigua.recuperacion!.tipo).toBeUndefined();
    const r = await abrirConRecuperacion(antigua, '0123-4567-89ab-cdef-0123-4567-89ab-cdef');
    expect(r.boveda.entradas).toEqual([entrada]);
    r.crudo.fill(0);
    await expect(abrirConRecuperacion(antigua, 'FEDCBA9876543210FEDCBA9876543210')).rejects.toBeInstanceOf(ErrorDescifrado);
    await expect(abrirConRecuperacion(antigua, REC.respuesta)).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('al configurar la pregunta se quita la clave aleatoria; los datos se conservan', async () => {
    const { registro, llave, boveda } = await crearBoveda('maestra de prueba 1', REC);
    const guardada = await guardarBoveda(registro, llave, { ...boveda, entradas: [entrada] });
    const antigua = await comoVersion060(guardada, 'maestra de prueba 1', CLAVE);
    const abierta = await abrirBoveda(antigua, 'maestra de prueba 1');
    expect(abierta.boveda.entradas).toEqual([entrada]);
    const crudo = await llaveDatosConMaestra(abierta.registro, 'maestra de prueba 1');
    const nuevo = await conRecuperacionNueva(abierta.registro, crudo, { pregunta: 'Mi primera mascota de la infancia', respuesta: 'Capitán Tormenta' });
    crudo.fill(0);
    expect(nuevo.recuperacion!.tipo).toBe('respuesta');
    expect(JSON.stringify(nuevo)).not.toContain(antigua.recuperacion!.datos);
    await expect(abrirConRecuperacion(nuevo, CLAVE)).rejects.toBeInstanceOf(ErrorDescifrado);
    const r = await abrirConRecuperacion(nuevo, 'capitan tormenta');
    expect(r.boveda.entradas).toEqual([entrada]);
    r.crudo.fill(0);
  });

  it('una bóveda v1 migra sin perder datos y queda sin recuperación hasta configurarla', async () => {
    const original: Boveda = { version: 1, entradas: [entrada, { ...entrada, id: '2', nombre: 'Banco' }] };
    const v1 = await bovedaV1('maestra antigua 123', original);
    await expect(abrirBoveda(v1, 'incorrecta 12345')).rejects.toBeInstanceOf(ErrorDescifrado);
    const m = await abrirBoveda(v1, 'maestra antigua 123');
    expect(m.migrado).toBe(true);
    expect(m.registro.recuperacion).toBeNull();
    expect(m.boveda).toEqual(original);
    await expect(abrirConRecuperacion(m.registro, REC.respuesta)).rejects.toBeInstanceOf(ErrorDescifrado);
    const crudo = await llaveDatosConMaestra(m.registro, 'maestra antigua 123');
    const conRec = await conRecuperacionNueva(m.registro, crudo, REC);
    crudo.fill(0);
    const r = await abrirConRecuperacion(conRec, 'maria jose perez');
    expect(r.boveda).toEqual(original);
    r.crudo.fill(0);
  });
});

describe('bóvedas creadas con la versión 0.7.0/0.7.1 (respuesta con 128 MB)', () => {
  it('siguen abriendo con la maestra y con la respuesta', async () => {
    const { registro } = await crearBoveda('maestra de prueba 1', REC);
    const crudo = await llaveDatosConMaestra(registro, 'maestra de prueba 1');
    const ANTIGUO = { memoriaKiB: 131072, iteraciones: 4, paralelismo: 1 };
    const sal = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const kek = await derivarLlave(normalizarRespuesta(REC.respuesta), sal, ANTIGUO);
    const aad = new TextEncoder().encode('gestor-contrasenas/llave-datos/respuesta/v3\n' + REC.pregunta);
    const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, kek, crudo as BufferSource);
    const antiguo: RegistroBovedaV2 = {
      ...registro,
      recuperacion: { tipo: 'respuesta', pregunta: REC.pregunta, kdf: ANTIGUO, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(new Uint8Array(datos)) },
    };
    expect((await abrirBoveda(antiguo, 'maestra de prueba 1')).boveda.entradas).toEqual([]);
    const r = await abrirConRecuperacion(antiguo, 'maria jose perez');
    expect(Array.from(r.crudo)).toEqual(Array.from(crudo));
  });
});
