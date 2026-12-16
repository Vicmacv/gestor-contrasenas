/** Reglas de la pregunta y respuesta de recuperación. */
export const MIN_PALABRAS = 2;
export const MIN_LETRAS = 12;
export const MIN_PREGUNTA = 10;
export const MAX_PREGUNTA = 200;

/**
 * Forma canónica de la respuesta antes de derivar la llave: minúsculas, sin acentos y sin espacios de más.
 * «María José  Pérez» y «maria jose perez» dan el mismo resultado.
 */
export function normalizarRespuesta(texto: string): string {
  return texto
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '') // quita acentos y diacríticos
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** La pregunta se guarda visible: solo se limpian espacios. */
export function normalizarPregunta(texto: string): string {
  return texto.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** Devuelve el mensaje de error o null si la pregunta y la respuesta son aceptables. */
export function validarRecuperacion(pregunta: string, respuesta: string, confirma: string): string | null {
  const p = normalizarPregunta(pregunta);
  if (p.length < MIN_PREGUNTA) return `Escribe tu pregunta (al menos ${MIN_PREGUNTA} caracteres).`;
  if (p.length > MAX_PREGUNTA) return `La pregunta es demasiado larga (máximo ${MAX_PREGUNTA} caracteres).`;
  const r = normalizarRespuesta(respuesta);
  const palabras = r.split(' ').filter(Boolean).length;
  if (palabras < MIN_PALABRAS) return `La respuesta debe tener al menos ${MIN_PALABRAS} palabras.`;
  const letras = (r.match(/\p{L}/gu) ?? []).length;
  if (letras < MIN_LETRAS) return `La respuesta debe tener al menos ${MIN_LETRAS} letras.`;
  if (r !== normalizarRespuesta(confirma)) return 'Las respuestas no coinciden.';
  return null;
}
