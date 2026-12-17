import { argon2Crudo } from './argon2';
import type { Boveda, LlaveEnvuelta, ParamsKdf, Recuperacion, RecuperacionRespuesta, RegistroBoveda, RegistroBovedaV1, RegistroBovedaV2 } from './types';
import { normalizarPregunta, normalizarRespuesta, validarRecuperacion } from './respuesta';

/** Mínimos exigidos por la especificación: 64 MB, 3 iteraciones. */
export const KDF_POR_DEFECTO: ParamsKdf = { memoriaKiB: 65536, iteraciones: 3, paralelismo: 1 };

/**
 * La respuesta de recuperación es más fácil de adivinar que una maestra: su derivación es más pesada.
 * Desde la 0.7.2 usa 64 MB con más iteraciones (antes 128 MB × 4): 128 MB no cabía en celulares modestos.
 * Las bóvedas creadas antes guardan sus propios parámetros, así que siguen abriendo igual.
 */
export const KDF_RESPUESTA: ParamsKdf = { memoriaKiB: 65536, iteraciones: 6, paralelismo: 1 };

/** Plan B solo para llaves NUEVAS, si el celular no logra reservar 64 MB: la mitad de memoria y más iteraciones. */
export const KDF_POCA_MEMORIA: ParamsKdf = { memoriaKiB: 32768, iteraciones: 8, paralelismo: 1 };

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
  const crudo = await argon2Crudo(contrasenaMaestra.normalize('NFKC'), sal, kdf);
  const copia = new Uint8Array(crudo); // tipo ArrayBuffer estricto para Web Crypto
  const llave = await crypto.subtle.importKey('raw', copia, 'AES-GCM', false, ['encrypt', 'decrypt']);
  crudo.fill(0);
  copia.fill(0);
  return llave;
}

/**
 * Para llaves nuevas: intenta con los parámetros pedidos y, si el dispositivo no tiene memoria suficiente,
 * con KDF_POCA_MEMORIA. Devuelve los parámetros usados, que se guardan junto a la envoltura.
 */
async function derivarLlaveNueva(
  secreto: string,
  sal: Uint8Array,
  kdf: ParamsKdf,
): Promise<{ kek: CryptoKey; kdf: ParamsKdf }> {
  try {
    return { kek: await derivarLlave(secreto, sal, kdf), kdf };
  } catch (e) {
    if (kdf.memoriaKiB <= KDF_POCA_MEMORIA.memoriaKiB) throw e;
    return { kek: await derivarLlave(secreto, sal, KDF_POCA_MEMORIA), kdf: KDF_POCA_MEMORIA };
  }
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
const AAD_CLAVE_ANTIGUA = new TextEncoder().encode('gestor-contrasenas/llave-datos/recuperacion/v2');
/** La pregunta (visible) queda autenticada: si alguien la cambia en disco, la recuperación falla en vez de engañar. */
const aadRespuesta = (pregunta: string) =>
  new TextEncoder().encode('gestor-contrasenas/llave-datos/respuesta/v3\n' + pregunta);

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

// ── Recuperación por pregunta y respuesta ────────────────────────────────────────────────────────

/** Acepta guiones, espacios y minúsculas. Solo para la clave aleatoria de la versión 0.6.0. */
export function normalizarClave(texto: string): string | null {
  const limpio = texto.replace(/[\s-]/g, '').toUpperCase();
  return limpio.length === 32 && /^[0-9A-F]+$/.test(limpio) ? limpio : null;
}

export interface DatosRecuperacion {
  pregunta: string;
  respuesta: string;
}

async function envolverConRespuesta(crudo: Uint8Array, { pregunta, respuesta }: DatosRecuperacion): Promise<RecuperacionRespuesta> {
  const error = validarRecuperacion(pregunta, respuesta, respuesta);
  if (error) throw new Error(error);
  const p = normalizarPregunta(pregunta);
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL)); // sal propia
  const { kek, kdf } = await derivarLlaveNueva(normalizarRespuesta(respuesta), sal, KDF_RESPUESTA);
  const env = await envolver(kek, crudo, aadRespuesta(p));
  return { tipo: 'respuesta', pregunta: p, kdf, sal: aBase64(sal), ...env };
}

/** Llave que abre la envoltura de recuperación, según el tipo (respuesta, o clave aleatoria antigua). */
async function desenvolverRecuperacion(rec: Recuperacion, entrada: string): Promise<Uint8Array> {
  if (rec.tipo === 'respuesta') {
    const normalizada = normalizarRespuesta(entrada);
    if (!normalizada) throw new ErrorDescifrado(); // Argon2 no admite contraseñas vacías
    const kek = await derivarLlave(normalizada, deBase64(rec.sal), rec.kdf);
    return desenvolver(kek, rec, aadRespuesta(rec.pregunta));
  }
  const canonica = normalizarClave(entrada);
  if (!canonica) throw new ErrorDescifrado();
  const kek = await derivarLlave(canonica, deBase64(rec.sal), rec.kdf);
  return desenvolver(kek, rec, AAD_CLAVE_ANTIGUA);
}

/** Crea una bóveda vacía: llave de datos aleatoria, envuelta con la maestra y con la respuesta de recuperación. */
export async function crearBoveda(
  contrasenaMaestra: string,
  recuperacionInicial: DatosRecuperacion,
  kdfPedido: ParamsKdf = KDF_POR_DEFECTO,
): Promise<{ registro: RegistroBovedaV2; llave: CryptoKey; boveda: Boveda }> {
  const error = validarRecuperacion(recuperacionInicial.pregunta, recuperacionInicial.respuesta, recuperacionInicial.respuesta);
  if (error) throw new Error(error);
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL));
  const { kek, kdf } = await derivarLlaveNueva(contrasenaMaestra, sal, kdfPedido);
  const crudo = crypto.getRandomValues(new Uint8Array(32));
  try {
    const llave = await importarLlaveDatos(crudo);
    const llaveMaestra = await envolver(kek, crudo, AAD_MAESTRA);
    const recuperacion = await envolverConRespuesta(crudo, recuperacionInicial);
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
    return { registro, llave, boveda };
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

/** Abre la bóveda con la respuesta de recuperación. Devuelve también la llave de datos en bruto (ponerla a cero al terminar). */
export async function abrirConRecuperacion(
  registro: RegistroBovedaV2,
  respuesta: string,
): Promise<{ crudo: Uint8Array; llave: CryptoKey; boveda: Boveda }> {
  if (!registro.recuperacion) throw new ErrorDescifrado();
  const crudo = await desenvolverRecuperacion(registro.recuperacion, respuesta);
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
  kdfPedido: ParamsKdf = KDF_POR_DEFECTO,
): Promise<RegistroBovedaV2> {
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL));
  const { kek, kdf } = await derivarLlaveNueva(contrasenaMaestra, sal, kdfPedido);
  const llaveMaestra = await envolver(kek, crudo, AAD_MAESTRA);
  return { ...registro, kdf, sal: aBase64(sal), llaveMaestra };
}

/** Pregunta y respuesta nuevas (sal nueva). Lo anterior deja de servir en cuanto se guarde este registro. */
export async function conRecuperacionNueva(
  registro: RegistroBovedaV2,
  crudo: Uint8Array,
  datos: DatosRecuperacion,
): Promise<RegistroBovedaV2> {
  return { ...registro, recuperacion: await envolverConRespuesta(crudo, datos) };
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
