/** Ajustes no sensibles (se guardan en claro en localStorage). */
export const OPCIONES_MINUTOS = [1, 2, 5, 10, 15, 30] as const;
export const MINUTOS_POR_DEFECTO = 5;
const CLAVE = 'gestor:config';

export function minutosValidos(n: unknown): n is (typeof OPCIONES_MINUTOS)[number] {
  return typeof n === 'number' && (OPCIONES_MINUTOS as readonly number[]).includes(n);
}

export function leerMinutos(): number {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? '');
    if (minutosValidos(v?.minutos)) return v.minutos;
  } catch {
    /* sin datos */
  }
  return MINUTOS_POR_DEFECTO;
}

export function guardarMinutos(minutos: number): void {
  if (minutosValidos(minutos)) localStorage.setItem(CLAVE, JSON.stringify({ minutos }));
}
