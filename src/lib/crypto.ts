import { argon2id } from 'hash-wasm';
import type { Boveda, LlaveEnvuelta, ParamsKdf, RegistroBoveda, RegistroBovedaV1, RegistroBovedaV2 } from './types';

/** Mínimos exigidos por la especificación: 64 MB, 3 iteraciones. */
export const KDF_POR_DEFECTO: ParamsKdf = { memoriaKiB: 65536, iteraciones: 3, paralelismo: 1 };

const TAM_SAL = 16;
const TAM_IV = 12;

export class ErrorDescifrado extends Error {
  constructor() {
    super('No se pudo descifrar la bóveda');
    this.name = 'ErrorDescifrado';
  }
}

export function aBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function deBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Deriva la llave AES-256 con Argon2id. La llave no es exportable. */
export async function derivarLlave(
  contrasenaMaestra: string,
  sal: Uint8Array,
  kdf: ParamsKdf,
): Promise<CryptoKey> {
  const crudo = await argon2id({
    password: contrasenaMaestra.normalize('NFKC'),
    salt: sal,
    parallelism: kdf.paralelismo,
    iterations: kdf.iteraciones,
    memorySize: kdf.memoriaKiB,
    hashLength: 32,
    outputType: 'binary',
  });
  const copia = new Uint8Array(crudo); // tipo ArrayBuffer estricto para Web Crypto
  const llave = await crypto.subtle.importKey('raw', copia, 'AES-GCM', false, ['encrypt', 'decrypt']);
  crudo.fill(0);
  copia.fill(0);
  return llave;
}

async function cifrar(llave: CryptoKey, boveda: Boveda): Promise<{ iv: Uint8Array; datos: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(TAM_IV)); // IV nuevo en cada guardado
  const claro = new TextEncoder().encode(JSON.stringify(boveda));
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llave, claro);
  claro.fill(0);
  return { iv, datos: new Uint8Array(cifrado) };
}

export async function descifrarBoveda(llave: CryptoKey, registro: RegistroBoveda): Promise<Boveda> {
  try {
    const claro = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: deBase64(registro.iv) },
      llave,
      deBase64(registro.datos),
    );
    const boveda = JSON.parse(new TextDecoder().decode(claro)) as Boveda;
    if (boveda.version !== 1 || !Array.isArray(boveda.entradas)) throw new Error('formato');
    return boveda;
  } catch {
    throw new ErrorDescifrado();
  }
}

// ── Llave de datos y su envoltura doble (formato v2) ─────────────────────────────────────────────

// Los datos autenticados impiden intercambiar una envoltura por otra.
const AAD_MAESTRA = new TextEncoder().encode('gestor-contrasenas/llave-datos/maestra/v2');
const AAD_RECUPERACION = new TextEncoder().encode('gestor-contrasenas/llave-datos/recuperacion/v2');

async function envolver(kek: CryptoKey, crudo: Uint8Array, aad: Uint8Array): Promise<LlaveEnvuelta> {
  const iv = crypto.getRandomValues(new Uint8Array(TAM_IV));
  const cifrado = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad as BufferSource },
    kek,
    crudo as BufferSource,
  );
  return { iv: aBase64(iv), datos: aBase64(new Uint8Array(cifrado)) };
}

async function desenvolver(kek: CryptoKey, env: LlaveEnvuelta, aad: Uint8Array): Promise<Uint8Array> {
  try {
    const claro = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: deBase64(env.iv), additionalData: aad as BufferSource },
      kek,
      deBase64(env.datos),
    );
    if (claro.byteLength !== 32) throw new Error('longitud');
    return new Uint8Array(claro);
  } catch {
    throw new ErrorDescifrado();
  }
}

/** La llave de datos que usa la sesión no es exportable. */
function importarLlaveDatos(crudo: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', crudo as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// ── Clave de recuperación: 128 bits aleatorios, en grupos de 4 hexadecimales ─────────────────────

const LARGO_CLAVE = 32; // 128 bits = 32 caracteres hexadecimales

/** Devuelve 128 bits aleatorios como «XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX». */
export function generarClaveRecuperacion(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  bytes.fill(0);
  return hex.match(/.{4}/g)!.join('-');
}

/** Acepta guiones, espacios y minúsculas. Devuelve la forma canónica (32 hex) o null si no es válida. */
export function normalizarClave(texto: string): string | null {
  const limpio = texto.replace(/[\s-]/g, '').toUpperCase();
  return limpio.length === LARGO_CLAVE && /^[0-9A-F]+$/.test(limpio) ? limpio : null;
}

async function derivarDeClave(clave: string, sal: Uint8Array, kdf: ParamsKdf): Promise<CryptoKey> {
  const canonica = normalizarClave(clave);
  if (!canonica) throw new ErrorDescifrado();
  return derivarLlave(canonica, sal, kdf);
}

async function envolverParaRecuperacion(crudo: Uint8Array, clave: string) {
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL)); // sal propia
  const kek = await derivarDeClave(clave, sal, KDF_POR_DEFECTO);
  const env = await envolver(kek, crudo, AAD_RECUPERACION);
  return { kdf: KDF_POR_DEFECTO, sal: aBase64(sal), ...env };
}

/** Crea una bóveda vacía: llave de datos aleatoria, envuelta con la maestra y con una clave de recuperación nueva. */
export async function crearBoveda(
  contrasenaMaestra: string,
  kdf: ParamsKdf = KDF_POR_DEFECTO,
): Promise<{ registro: RegistroBovedaV2; llave: CryptoKey; boveda: Boveda; claveRecuperacion: string }> {
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL));
  const kek = await derivarLlave(contrasenaMaestra, sal, kdf);
  const crudo = crypto.getRandomValues(new Uint8Array(32));
  const claveRecuperacion = generarClaveRecuperacion();
  try {
    const llave = await importarLlaveDatos(crudo);
    const llaveMaestra = await envolver(kek, crudo, AAD_MAESTRA);
    const recuperacion = await envolverParaRecuperacion(crudo, claveRecuperacion);
    const boveda: Boveda = { version: 1, entradas: [] };
    const { iv, datos } = await cifrar(llave, boveda);
    const registro: RegistroBovedaV2 = {
      version: 2,
      kdf,
      sal: aBase64(sal),
      llaveMaestra,
      recuperacion,
      iv: aBase64(iv),
      datos: aBase64(datos),
    };
    return { registro, llave, boveda, claveRecuperacion };
  } finally {
    crudo.fill(0);
  }
}

/** Migra una bóveda v1 a v2 sin perder datos. La clave de recuperación queda pendiente (null). */
async function migrarV1(
  registro: RegistroBovedaV1,
  kek: CryptoKey,
  boveda: Boveda,
): Promise<{ registro: RegistroBovedaV2; llave: CryptoKey }> {
  const crudo = crypto.getRandomValues(new Uint8Array(32));
  try {
    const llave = await importarLlaveDatos(crudo);
    const llaveMaestra = await envolver(kek, crudo, AAD_MAESTRA);
    const { iv, datos } = await cifrar(llave, boveda);
    const nuevo: RegistroBovedaV2 = {
      version: 2,
      kdf: registro.kdf,
      sal: registro.sal,
      llaveMaestra,
      recuperacion: null,
      iv: aBase64(iv),
      datos: aBase64(datos),
    };
    // Antes de entregarla, comprueba que la bóveda nueva se abre y es idéntica a la original.
    const comprobada = await descifrarBoveda(llave, nuevo);
    if (JSON.stringify(comprobada) !== JSON.stringify(boveda)) throw new Error('La migración no coincide');
    return { registro: nuevo, llave };
  } finally {
    crudo.fill(0);
  }
}

/**
 * Abre la bóveda con la maestra. Lanza ErrorDescifrado si es incorrecta o hay datos alterados.
 * `migrado` es true si era una bóveda v1: el llamador debe guardar el registro devuelto.
 */
export async function abrirBoveda(
  registro: RegistroBoveda,
  contrasenaMaestra: string,
): Promise<{ llave: CryptoKey; boveda: Boveda; registro: RegistroBovedaV2; migrado: boolean }> {
  const kek = await derivarLlave(contrasenaMaestra, deBase64(registro.sal), registro.kdf);
  if (registro.version === 1) {
    const boveda = await descifrarBoveda(kek, registro);
    const m = await migrarV1(registro, kek, boveda);
    return { llave: m.llave, boveda, registro: m.registro, migrado: true };
  }
  const crudo = await desenvolver(kek, registro.llaveMaestra, AAD_MAESTRA);
  try {
    const llave = await importarLlaveDatos(crudo);
    const boveda = await descifrarBoveda(llave, registro);
    return { llave, boveda, registro, migrado: false };
  } finally {
    crudo.fill(0);
  }
}

/** Valida la maestra y devuelve la llave de datos en bruto. Quien la recibe debe ponerla a cero. */
export async function llaveDatosConMaestra(registro: RegistroBovedaV2, contrasenaMaestra: string): Promise<Uint8Array> {
  const kek = await derivarLlave(contrasenaMaestra, deBase64(registro.sal), registro.kdf);
  return desenvolver(kek, registro.llaveMaestra, AAD_MAESTRA);
}

/** Abre la bóveda con la clave de recuperación. Devuelve también la llave de datos en bruto (ponerla a cero al terminar). */
export async function abrirConRecuperacion(
  registro: RegistroBovedaV2,
  clave: string,
): Promise<{ crudo: Uint8Array; llave: CryptoKey; boveda: Boveda }> {
  if (!registro.recuperacion) throw new ErrorDescifrado();
  const kek = await derivarDeClave(clave, deBase64(registro.recuperacion.sal), registro.recuperacion.kdf);
  const crudo = await desenvolver(kek, registro.recuperacion, AAD_RECUPERACION);
  try {
    const llave = await importarLlaveDatos(crudo);
    const boveda = await descifrarBoveda(llave, registro);
    return { crudo, llave, boveda };
  } catch (e) {
    crudo.fill(0);
    throw e;
  }
}

/** Nueva maestra (con sal nueva) para la misma llave de datos. La clave de recuperación sigue valiendo. */
export async function conMaestraNueva(
  registro: RegistroBovedaV2,
  crudo: Uint8Array,
  contrasenaMaestra: string,
  kdf: ParamsKdf = KDF_POR_DEFECTO,
): Promise<RegistroBovedaV2> {
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL));
  const kek = await derivarLlave(contrasenaMaestra, sal, kdf);
  const llaveMaestra = await envolver(kek, crudo, AAD_MAESTRA);
  return { ...registro, kdf, sal: aBase64(sal), llaveMaestra };
}

/** Clave de recuperación nueva (sal nueva). La anterior deja de servir en cuanto se guarde este registro. */
export async function conRecuperacionNueva(
  registro: RegistroBovedaV2,
  crudo: Uint8Array,
): Promise<{ registro: RegistroBovedaV2; claveRecuperacion: string }> {
  const claveRecuperacion = generarClaveRecuperacion();
  const recuperacion = await envolverParaRecuperacion(crudo, claveRecuperacion);
  return { registro: { ...registro, recuperacion }, claveRecuperacion };
}

/** Re-cifra TODA la bóveda con un IV nuevo. Conserva sal, parámetros y envolturas. */
export async function guardarBoveda(
  registro: RegistroBovedaV2,
  llave: CryptoKey,
  boveda: Boveda,
): Promise<RegistroBovedaV2> {
  const { iv, datos } = await cifrar(llave, boveda);
  return { ...registro, iv: aBase64(iv), datos: aBase64(datos) };
}
