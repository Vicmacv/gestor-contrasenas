/** Tiempo máximo con la app oculta antes de bloquear. */
export const OCULTO_MAX_MS = 60_000;

export type MotivoBloqueo = 'inactividad' | 'oculta';

export interface EstadoActividad {
  ahora: number;
  ultimaActividad: number;
  minutos: number;
  /** Momento en que la app se ocultó, o null si está visible. */
  ocultoDesde: number | null;
}

/** Decide si toca bloquear. Se basa en marcas de tiempo (no en temporizadores), así sobrevive a pestañas congeladas. */
export function motivoDeBloqueo(e: EstadoActividad): MotivoBloqueo | null {
  if (e.ocultoDesde !== null && e.ahora - e.ocultoDesde >= OCULTO_MAX_MS) return 'oculta';
  if (e.ahora - e.ultimaActividad >= e.minutos * 60_000) return 'inactividad';
  return null;
}

const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll', 'input', 'click'] as const;

/**
 * Vigila la actividad del usuario y la visibilidad de la pestaña. Devuelve una función para detenerla.
 * `leerMinutos` se consulta en cada comprobación, así un cambio en Ajustes se aplica de inmediato.
 */
export function vigilarInactividad(opts: {
  leerMinutos: () => number;
  alBloquear: (motivo: MotivoBloqueo) => void;
}): () => void {
  let ultimaActividad = Date.now();
  let ocultoDesde: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
  let terminado = false;

  const comprobar = () => {
    if (terminado) return;
    const motivo = motivoDeBloqueo({ ahora: Date.now(), ultimaActividad, minutos: opts.leerMinutos(), ocultoDesde });
    if (motivo) {
      terminado = true;
      opts.alBloquear(motivo);
    }
  };
  const marcar = () => {
    ultimaActividad = Date.now();
  };
  const alCambiarVisibilidad = () => {
    if (document.visibilityState === 'hidden') {
      ocultoDesde = Date.now();
    } else {
      comprobar(); // ¿estuvo oculta demasiado tiempo?
      ocultoDesde = null;
    }
  };

  EVENTOS.forEach((ev) => window.addEventListener(ev, marcar, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', alCambiarVisibilidad);
  const intervalo = setInterval(comprobar, 1000);

  return () => {
    terminado = true;
    clearInterval(intervalo);
    EVENTOS.forEach((ev) => window.removeEventListener(ev, marcar, { capture: true }));
    document.removeEventListener('visibilitychange', alCambiarVisibilidad);
  };
}
