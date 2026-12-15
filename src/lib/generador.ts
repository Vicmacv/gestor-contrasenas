export interface OpcionesGenerador {
  longitud: number; // 8 a 64
  mayusculas: boolean;
  minusculas: boolean;
  numeros: boolean;
  simbolos: boolean;
}

export const LONGITUD_MIN = 8;
export const LONGITUD_MAX = 64;

export const OPCIONES_POR_DEFECTO: OpcionesGenerador = {
  longitud: 20,
  mayusculas: true,
  minusculas: true,
  numeros: true,
  simbolos: true,
};

const MAYUS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const MINUS = 'abcdefghijklmnopqrstuvwxyz';
const NUMS = '0123456789';
const SIMBOLOS = '!@#$%&*()-_=+[]{}:;,.?/';

/** Entero uniforme en [0, max) con crypto.getRandomValues y muestreo por rechazo (sin sesgo de módulo). */
export function enteroAleatorio(max: number): number {
  if (!Number.isInteger(max) || max < 1 || max > 2 ** 32) throw new RangeError('max fuera de rango');
  const buf = new Uint32Array(1);
  const limite = Math.floor(2 ** 32 / max) * max; // descarta la cola que sesgaría el resultado
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limite);
  return buf[0] % max;
}

export function limitarLongitud(n: number): number {
  if (!Number.isFinite(n)) return OPCIONES_POR_DEFECTO.longitud;
  return Math.min(LONGITUD_MAX, Math.max(LONGITUD_MIN, Math.round(n)));
}

/** Genera una contraseña con al menos un carácter de cada tipo elegido. */
export function generarContrasena(opc: OpcionesGenerador): string {
  const conjuntos = [
    opc.mayusculas && MAYUS,
    opc.minusculas && MINUS,
    opc.numeros && NUMS,
    opc.simbolos && SIMBOLOS,
  ].filter((c): c is string => typeof c === 'string');
  if (conjuntos.length === 0) throw new Error('Elige al menos un tipo de carácter');

  const longitud = limitarLongitud(opc.longitud);
  const todos = conjuntos.join('');
  const chars: string[] = conjuntos.map((c) => c[enteroAleatorio(c.length)]); // uno de cada tipo
  while (chars.length < longitud) chars.push(todos[enteroAleatorio(todos.length)]);

  // Fisher-Yates con aleatoriedad criptográfica, para que los obligatorios no queden al inicio.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = enteroAleatorio(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
