export type Nivel = 'débil' | 'media' | 'fuerte';

export interface Fortaleza {
  nivel: Nivel;
  bits: number;
}

const COMUNES = [
  'password', 'contrasena', 'contraseña', 'qwerty', 'admin', 'letmein', 'welcome', 'iloveyou',
  'abc123', '123456', '12345678', '123456789', '111111', '000000', 'secreto', 'bienvenido',
  'futbol', 'dragon', 'monkey', 'master', 'login',
];

const UMBRAL_MEDIA = 50;
const UMBRAL_FUERTE = 80;

/**
 * Estimación aproximada (heurística, no un cálculo exacto): bits ≈ longitud efectiva × log2(tamaño del alfabeto).
 * Los caracteres repetidos y las secuencias (abc, 123) cuentan mucho menos; las contraseñas típicas, casi nada.
 */
export function evaluarFortaleza(p: string): Fortaleza {
  if (!p) return { nivel: 'débil', bits: 0 };

  let pool = 0;
  if (/[a-z]/.test(p)) pool += 26;
  if (/[A-Z]/.test(p)) pool += 26;
  if (/[0-9]/.test(p)) pool += 10;
  if (/[^A-Za-z0-9]/.test(p)) pool += 33;

  const chars = [...p];
  const unicos = new Set(chars).size;
  let secuencias = 0;
  for (let i = 1; i < chars.length; i++) {
    const d = chars[i].codePointAt(0)! - chars[i - 1].codePointAt(0)!;
    if (Math.abs(d) === 1) secuencias++;
  }
  const repetidos = chars.length - unicos;
  const efectiva = Math.max(1, unicos - secuencias * 0.75) + repetidos * 0.25;
  let bits = efectiva * Math.log2(Math.max(pool, 2));

  const minus = p.toLowerCase();
  if (COMUNES.some((c) => minus === c || (minus.includes(c) && c.length >= minus.length - 4))) {
    bits = Math.min(bits, 20);
  }
  if (chars.length < 8) bits = Math.min(bits, UMBRAL_MEDIA - 1);

  const nivel: Nivel = bits >= UMBRAL_FUERTE ? 'fuerte' : bits >= UMBRAL_MEDIA ? 'media' : 'débil';
  return { nivel, bits: Math.round(bits) };
}
