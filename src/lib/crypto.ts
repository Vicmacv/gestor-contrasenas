import { argon2id } from 'hash-wasm';
import type { Boveda, ParamsKdf, RegistroBoveda } from './types';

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

/** Crea una bóveda vacía protegida con la contraseña maestra. */
export async function crearBoveda(
  contrasenaMaestra: string,
  kdf: ParamsKdf = KDF_POR_DEFECTO,
): Promise<{ registro: RegistroBoveda; llave: CryptoKey; boveda: Boveda }> {
  const sal = crypto.getRandomValues(new Uint8Array(TAM_SAL));
  const llave = await derivarLlave(contrasenaMaestra, sal, kdf);
  const boveda: Boveda = { version: 1, entradas: [] };
  const { iv, datos } = await cifrar(llave, boveda);
  const registro: RegistroBoveda = {
    version: 1,
    kdf,
    sal: aBase64(sal),
    iv: aBase64(iv),
    datos: aBase64(datos),
  };
  return { registro, llave, boveda };
}

/** Abre la bóveda. Lanza ErrorDescifrado si la contraseña es incorrecta o los datos están alterados. */
export async function abrirBoveda(
  registro: RegistroBoveda,
  contrasenaMaestra: string,
): Promise<{ llave: CryptoKey; boveda: Boveda }> {
  const llave = await derivarLlave(contrasenaMaestra, deBase64(registro.sal), registro.kdf);
  const boveda = await descifrarBoveda(llave, registro);
  return { llave, boveda };
}

/** Re-cifra TODA la bóveda con un IV nuevo. Conserva sal y parámetros. */
export async function guardarBoveda(
  registro: RegistroBoveda,
  llave: CryptoKey,
  boveda: Boveda,
): Promise<RegistroBoveda> {
  const { iv, datos } = await cifrar(llave, boveda);
  return { ...registro, iv: aBase64(iv), datos: aBase64(datos) };
}
