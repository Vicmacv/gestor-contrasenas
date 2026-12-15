import { describe, expect, it } from 'vitest';
import { ErrorDescifrado, KDF_POR_DEFECTO, deBase64 } from './crypto';
import { nuevaEntrada, type DatosEntrada } from './entradas';
import {
  abrirRespaldo, combinarEntradas, crearRespaldo, ErrorRespaldoInvalido, nombreArchivo, sanearBoveda,
} from './respaldo';
import type { Boveda } from './types';
import { OPCIONES_MINUTOS, MINUTOS_POR_DEFECTO, minutosValidos } from './config';
import { motivoDeBloqueo, OCULTO_MAX_MS } from './inactividad';

const RAPIDO = { memoriaKiB: 1024, iteraciones: 1, paralelismo: 1 }; // solo para acelerar los tests
const d = (n: string, extra: Partial<DatosEntrada> = {}): DatosEntrada => ({
  nombre: n, usuario: 'usuario-' + n, contrasena: 'Clave-secreta-' + n, url: 'https://' + n + '.com', notas: 'nota privada ' + n, categoria: 'Otros', ...extra,
});
const boveda = (): Boveda => ({ version: 1, entradas: [nuevaEntrada(d('uno'), 1), nuevaEntrada(d('dos', { categoria: 'Bancos' }), 2)] });
const PW = 'contraseña de respaldo 1';

describe('respaldo cifrado', () => {
  it('exporta e importa igual (ida y vuelta)', async () => {
    const b = boveda();
    const archivo = await crearRespaldo(b, PW, RAPIDO);
    const abierto = await abrirRespaldo(JSON.stringify(archivo), PW);
    expect(abierto).toEqual(b);
  });

  it('con los parámetros reales (Argon2id 64 MB, 3 iteraciones) también', async () => {
    const archivo = await crearRespaldo(boveda(), PW);
    expect(archivo.kdf).toEqual(KDF_POR_DEFECTO);
    expect((await abrirRespaldo(JSON.stringify(archivo), PW)).entradas).toHaveLength(2);
  });

  it('no contiene nada legible y solo trae los campos esperados', async () => {
    const texto = JSON.stringify(await crearRespaldo(boveda(), PW, RAPIDO));
    for (const s of ['uno', 'dos', 'usuario-', 'Clave-secreta', 'nota privada', 'https://', 'Bancos', 'entradas', PW]) {
      expect(texto, s).not.toContain(s);
    }
    expect(Object.keys(JSON.parse(texto)).sort()).toEqual(['datos', 'formato', 'iv', 'kdf', 'sal', 'version']);
  });

  it('cada respaldo usa su propia sal e IV', async () => {
    const a = await crearRespaldo(boveda(), PW, RAPIDO);
    const b = await crearRespaldo(boveda(), PW, RAPIDO);
    expect(a.sal).not.toBe(b.sal);
    expect(a.iv).not.toBe(b.iv);
    expect(a.datos).not.toBe(b.datos);
    expect(deBase64(a.sal)).toHaveLength(16);
    expect(deBase64(a.iv)).toHaveLength(12);
  });

  it('contraseña incorrecta falla', async () => {
    const a = await crearRespaldo(boveda(), PW, RAPIDO);
    await expect(abrirRespaldo(JSON.stringify(a), 'otra contraseña 99')).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it.each(['datos', 'iv', 'sal'] as const)('un archivo con «%s» alterado falla', async (campo) => {
    const a = await crearRespaldo(boveda(), PW, RAPIDO);
    const bytes = Array.from(deBase64(a[campo]));
    bytes[0] ^= 1;
    const alterado = { ...a, [campo]: btoa(String.fromCharCode(...bytes)) };
    await expect(abrirRespaldo(JSON.stringify(alterado), PW)).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('cambiar los parámetros públicos (kdf) también se detecta', async () => {
    const a = await crearRespaldo(boveda(), PW, RAPIDO);
    const alterado = { ...a, kdf: { ...a.kdf, iteraciones: 2 } };
    await expect(abrirRespaldo(JSON.stringify(alterado), PW)).rejects.toBeInstanceOf(ErrorDescifrado);
  });

  it('rechaza archivos que no son respaldos antes de derivar la llave', async () => {
    const a = await crearRespaldo(boveda(), PW, RAPIDO);
    const malos = [
      'esto no es json', '[]', 'null', '{}',
      JSON.stringify({ ...a, formato: 'otro' }),
      JSON.stringify({ ...a, version: 2 }),
      JSON.stringify({ ...a, kdf: { ...a.kdf, memoriaKiB: 4_000_000 } }), // pediría ~4 GB
      JSON.stringify({ ...a, kdf: { ...a.kdf, iteraciones: 1000 } }),
      JSON.stringify({ ...a, sal: 'AAAA' }),
      JSON.stringify({ ...a, iv: '!!!' }),
      JSON.stringify({ ...a, datos: '' }),
      'x'.repeat(6 * 1024 * 1024),
    ];
    for (const m of malos) await expect(abrirRespaldo(m, PW)).rejects.toBeInstanceOf(ErrorRespaldoInvalido);
  });

  it('el nombre del archivo lleva la fecha', () => {
    expect(nombreArchivo(new Date(2026, 11, 5))).toBe('respaldo-gestor-2026-12-05.json');
  });
});

describe('sanear contenido importado', () => {
  it('rellena campos, corrige categorías y evita ids repetidos', () => {
    const b = sanearBoveda({
      version: 1,
      entradas: [
        { id: 'a', nombre: 'X', categoria: 'Inventada', extra: 'se descarta' },
        { id: 'a', nombre: 'Y' },
        { nombre: 'Z' },
      ],
    });
    expect(b.entradas.map((e) => e.categoria)).toEqual(['Otros', 'Otros', 'Otros']);
    expect(new Set(b.entradas.map((e) => e.id)).size).toBe(3);
    expect(b.entradas[0]).not.toHaveProperty('extra');
    expect(b.entradas[2].contrasena).toBe('');
  });

  it('rechaza estructuras inválidas', () => {
    for (const x of [null, 5, { version: 2, entradas: [] }, { version: 1 }, { version: 1, entradas: [5] }, { version: 1, entradas: [{ nombre: 7 }] }]) {
      expect(() => sanearBoveda(x)).toThrow(ErrorRespaldoInvalido);
    }
  });
});

describe('combinar entradas', () => {
  it('agrega nuevas, omite duplicadas y respeta la versión más reciente', () => {
    const local = [nuevaEntrada(d('a'), 10), nuevaEntrada(d('b'), 10)];
    const nuevaA = { ...local[0], contrasena: 'cambiada', modificada: 99 }; // mismo id, más reciente
    const viejaB = { ...local[1], contrasena: 'vieja', modificada: 1 }; // mismo id, más antigua
    const igualC = nuevaEntrada(d('a'), 50); // mismo contenido que «a», otro id
    const nuevaD = nuevaEntrada(d('d'), 50);
    const r = combinarEntradas(local, [nuevaA, viejaB, igualC, nuevaD]);
    expect(r).toMatchObject({ agregadas: 1, actualizadas: 1, omitidas: 2 });
    expect(r.entradas.map((e) => e.nombre)).toEqual(['a', 'b', 'd']);
    expect(r.entradas[0].contrasena).toBe('cambiada');
    expect(r.entradas[1].contrasena).toBe('Clave-secreta-b');
  });
});

describe('bloqueo automático (decisión)', () => {
  const base = { ahora: 1_000_000, ultimaActividad: 1_000_000, minutos: 5, ocultoDesde: null };
  it('por defecto son 5 minutos y las opciones son válidas', () => {
    expect(MINUTOS_POR_DEFECTO).toBe(5);
    expect(OPCIONES_MINUTOS).toContain(1);
    expect(minutosValidos(5)).toBe(true);
    expect(minutosValidos(7)).toBe(false);
    expect(minutosValidos('5')).toBe(false);
  });
  it('bloquea al cumplirse el tiempo sin actividad, no antes', () => {
    expect(motivoDeBloqueo({ ...base, ahora: base.ahora + 299_999 })).toBeNull();
    expect(motivoDeBloqueo({ ...base, ahora: base.ahora + 300_000 })).toBe('inactividad');
  });
  it('la actividad reinicia la cuenta', () => {
    expect(motivoDeBloqueo({ ...base, ahora: base.ahora + 400_000, ultimaActividad: base.ahora + 200_000 })).toBeNull();
  });
  it('bloquea si estuvo oculta 1 minuto o más', () => {
    const e = { ...base, ocultoDesde: base.ahora };
    expect(motivoDeBloqueo({ ...e, ahora: base.ahora + OCULTO_MAX_MS - 1 })).toBeNull();
    expect(motivoDeBloqueo({ ...e, ahora: base.ahora + OCULTO_MAX_MS })).toBe('oculta');
  });
});
