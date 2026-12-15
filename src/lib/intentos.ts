/** Espera creciente tras varios intentos fallidos (los 3 primeros son gratis). */
export function esperaSegundos(fallos: number): number {
  if (fallos < 3) return 0;
  return Math.min(2 ** (fallos - 3) * 5, 15 * 60); // 5 s, 10 s, 20 s ... tope 15 min
}

const CLAVE = 'gestor:intentos';

export interface EstadoIntentos {
  fallos: number;
  hasta: number; // marca de tiempo (ms) hasta la que está bloqueado
}

export function leerIntentos(): EstadoIntentos {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? '');
    if (typeof v.fallos === 'number' && typeof v.hasta === 'number') return v;
  } catch {
    /* sin datos */
  }
  return { fallos: 0, hasta: 0 };
}

export function registrarFallo(ahora = Date.now()): EstadoIntentos {
  const fallos = leerIntentos().fallos + 1;
  const estado = { fallos, hasta: ahora + esperaSegundos(fallos) * 1000 };
  localStorage.setItem(CLAVE, JSON.stringify(estado));
  return estado;
}

export function reiniciarIntentos(): void {
  localStorage.removeItem(CLAVE);
}
