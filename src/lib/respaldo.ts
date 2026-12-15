import { aBase64, deBase64, derivarLlave, ErrorDescifrado, KDF_POR_DEFECTO } from './crypto';
import { normalizar } from './entradas';
import { CATEGORIAS, type Boveda, type Categoria, type Entrada, type ParamsKdf } from './types';

export const FORMATO = 'gestor-contrasenas-respaldo';
export const MAX_BYTES = 5 * 1024 * 1024;
const MAX_TEXTO = 100_000;
const MAX_ENTRADAS = 50_000;

export class ErrorRespaldoInvalido extends Error {
  constructor(motivo = 'El archivo no es un respaldo válido') {
    super(motivo);
    this.name = 'ErrorRespaldoInvalido';
  }
}

/** Lo único que contiene el archivo: nada legible, salvo el formato y los parámetros públicos de derivación. */
export interface ArchivoRespaldo {
  formato: typeof FORMATO;
  version: 1;
  kdf: ParamsKdf;
  sal: string; // base64, 16 bytes, propia del respaldo
  iv: string; // base64, 12 bytes, propio del respaldo
  datos: string; // base64, AES-256-GCM
}

/** Datos autenticados (no secretos): si alguien cambia el formato, la versión o el KDF, el descifrado falla. */
function datosAutenticados(kdf: ParamsKdf): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    JSON.stringify({
      formato: FORMATO,
      version: 1,
      kdf: { memoriaKiB: kdf.memoriaKiB, iteraciones: kdf.iteraciones, paralelismo: kdf.paralelismo },
    }),
  );
}

export function nombreArchivo(fecha = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `respaldo-gestor-${fecha.getFullYear()}-${p(fecha.getMonth() + 1)}-${p(fecha.getDate())}.json`;
}

/** Cifra las entradas con una llave nueva derivada de `contrasena`, con sal e IV propios. */
export async function crearRespaldo(
  boveda: Boveda,
  contrasena: string,
  kdf: ParamsKdf = KDF_POR_DEFECTO,
): Promise<ArchivoRespaldo> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const llave = await derivarLlave(contrasena, sal, kdf);
  const claro = new TextEncoder().encode(JSON.stringify({ version: 1, entradas: boveda.entradas }));
  const cifrado = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: datosAutenticados(kdf) },
    llave,
    claro,
  );
  claro.fill(0);
  return { formato: FORMATO, version: 1, kdf, sal: aBase64(sal), iv: aBase64(iv), datos: aBase64(new Uint8Array(cifrado)) };
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const entero = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Valida la estructura ANTES de gastar memoria en Argon2 (un archivo hostil no puede pedir 4 GB). */
function validarArchivo(texto: string): ArchivoRespaldo {
  if (texto.length > MAX_BYTES) throw new ErrorRespaldoInvalido('El archivo es demasiado grande');
  let a: unknown;
  try {
    a = JSON.parse(texto);
  } catch {
    throw new ErrorRespaldoInvalido();
  }
  const o = a as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || o.formato !== FORMATO || o.version !== 1) throw new ErrorRespaldoInvalido();
  const k = o.kdf as Record<string, unknown> | undefined;
  if (!k || !entero(k.memoriaKiB, 8, 262_144) || !entero(k.iteraciones, 1, 10) || !entero(k.paralelismo, 1, 4)) {
    throw new ErrorRespaldoInvalido();
  }
  for (const c of ['sal', 'iv', 'datos'] as const) {
    if (typeof o[c] !== 'string' || !BASE64.test(o[c] as string)) throw new ErrorRespaldoInvalido();
  }
  try {
    if (deBase64(o.sal as string).length !== 16 || deBase64(o.iv as string).length !== 12) throw 0;
    if (deBase64(o.datos as string).length < 16) throw 0; // al menos la etiqueta GCM
  } catch {
    throw new ErrorRespaldoInvalido();
  }
  return {
    formato: FORMATO,
    version: 1,
    kdf: { memoriaKiB: k.memoriaKiB, iteraciones: k.iteraciones, paralelismo: k.paralelismo },
    sal: o.sal as string,
    iv: o.iv as string,
    datos: o.datos as string,
  };
}

const texto = (v: unknown, defecto = ''): string => {
  if (v === undefined || v === null) return defecto;
  if (typeof v !== 'string' || v.length > MAX_TEXTO) throw new ErrorRespaldoInvalido();
  return v;
};
const marca = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Date.now());

/** No confía en el contenido descifrado: fuerza tipos, descarta campos desconocidos y evita ids repetidos. */
export function sanearBoveda(x: unknown): Boveda {
  const o = x as { version?: unknown; entradas?: unknown } | null;
  if (!o || typeof o !== 'object' || o.version !== 1 || !Array.isArray(o.entradas) || o.entradas.length > MAX_ENTRADAS) {
    throw new ErrorRespaldoInvalido();
  }
  const ids = new Set<string>();
  const entradas = o.entradas.map((raw): Entrada => {
    if (!raw || typeof raw !== 'object') throw new ErrorRespaldoInvalido();
    const r = raw as Record<string, unknown>;
    let id = texto(r.id);
    if (!id || ids.has(id)) id = crypto.randomUUID();
    ids.add(id);
    const cat = r.categoria as Categoria;
    return {
      id,
      nombre: texto(r.nombre),
      usuario: texto(r.usuario),
      contrasena: texto(r.contrasena),
      url: texto(r.url),
      notas: texto(r.notas),
      categoria: CATEGORIAS.includes(cat) ? cat : 'Otros',
      creada: marca(r.creada),
      modificada: marca(r.modificada),
    };
  });
  return { version: 1, entradas };
}

/**
 * Abre un respaldo. No modifica nada: solo devuelve su contenido.
 * Lanza ErrorRespaldoInvalido (formato) o ErrorDescifrado (contraseña incorrecta o archivo alterado).
 */
export async function abrirRespaldo(contenido: string, contrasena: string): Promise<Boveda> {
  const a = validarArchivo(contenido);
  const llave = await derivarLlave(contrasena, deBase64(a.sal), a.kdf);
  let claro: ArrayBuffer;
  try {
    claro = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: deBase64(a.iv), additionalData: datosAutenticados(a.kdf) },
      llave,
      deBase64(a.datos),
    );
  } catch {
    throw new ErrorDescifrado();
  }
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(claro));
  } catch {
    throw new ErrorRespaldoInvalido();
  }
  return sanearBoveda(json);
}

export interface ResultadoCombinar {
  entradas: Entrada[];
  agregadas: number;
  actualizadas: number;
  omitidas: number;
}

const huella = (e: Entrada) =>
  [normalizar(e.nombre), normalizar(e.usuario), normalizar(e.url), e.contrasena].join('\u0000');

/**
 * Combina sin perder nada: mismo id → gana la más reciente; mismo contenido con otro id → se omite; el resto se agrega.
 */
export function combinarEntradas(actuales: Entrada[], importadas: Entrada[]): ResultadoCombinar {
  const resultado = [...actuales];
  const vistas = new Set(actuales.map(huella));
  let agregadas = 0, actualizadas = 0, omitidas = 0;
  for (const e of importadas) {
    const i = resultado.findIndex((x) => x.id === e.id);
    if (i >= 0) {
      if (e.modificada > resultado[i].modificada) {
        resultado[i] = e;
        actualizadas++;
      } else omitidas++;
    } else if (vistas.has(huella(e))) {
      omitidas++;
    } else {
      resultado.push(e);
      vistas.add(huella(e));
      agregadas++;
    }
  }
  return { entradas: resultado, agregadas, actualizadas, omitidas };
}
