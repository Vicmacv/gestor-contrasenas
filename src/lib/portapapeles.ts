/**
 * Copia con limpieza automática. Solo se guarda una HUELLA (SHA-256) de lo copiado, nunca el texto,
 * así podemos comprobar "¿el portapapeles aún tiene esa contraseña?" sin retenerla en memoria.
 */
export const SEGUNDOS_LIMPIEZA = 30;
const REINTENTO_MS = 3000;

interface Pendiente {
  huella: string;
  hasta: number; // marca de tiempo (ms) del borrado
}

let pendiente: Pendiente | null = null;
let temporizador: ReturnType<typeof setTimeout> | undefined;
const oyentes = new Set<() => void>();

async function huellaDe(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

const avisar = () => oyentes.forEach((f) => f());

export function suscribir(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/** Referencia estable mientras no cambie el estado (apta para useSyncExternalStore). */
export function estado(): Pendiente | null {
  return pendiente;
}

function programar(ms: number) {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => void vencer(), Math.max(0, ms));
}

/** Borra el portapapeles SOLO si aún contiene lo que copiamos. Si el navegador no deja leerlo, borra igual. */
async function vencer(): Promise<void> {
  const p = pendiente;
  if (!p) return;

  let actual: string | undefined;
  try {
    actual = await navigator.clipboard.readText();
  } catch {
    actual = undefined; // sin permiso de lectura: no se puede verificar
  }
  if (pendiente !== p) return; // se copió otra cosa mientras tanto

  if (actual !== undefined && (await huellaDe(actual)) !== p.huella) {
    // El usuario ya copió otra cosa: no tocar su portapapeles.
    if (pendiente === p) terminar();
    return;
  }
  if (pendiente !== p) return;

  try {
    await navigator.clipboard.writeText('');
    if (pendiente === p) terminar();
  } catch {
    // Típico: la pestaña no tiene el foco. Reintenta hasta lograrlo.
    if (pendiente === p) programar(REINTENTO_MS);
  }
}

function terminar() {
  pendiente = null;
  clearTimeout(temporizador);
  avisar();
}

/** Copia `texto` y programa su borrado a los 30 s. Lanza si el navegador no permite copiar. */
export async function copiarConLimpieza(texto: string): Promise<void> {
  await navigator.clipboard.writeText(texto);
  const p: Pendiente = { huella: await huellaDe(texto), hasta: Date.now() + SEGUNDOS_LIMPIEZA * 1000 };
  pendiente = p;
  programar(SEGUNDOS_LIMPIEZA * 1000);
  avisar();
}

/** Limpia ya (p. ej. al bloquear), con la misma comprobación de "solo si sigue siendo lo nuestro". */
export function limpiarAhora(): Promise<void> {
  clearTimeout(temporizador);
  return vencer();
}

// Los navegadores móviles congelan los temporizadores en segundo plano: al volver, reintentar si ya venció.
if (typeof document !== 'undefined') {
  const alVolver = () => {
    if (pendiente && Date.now() >= pendiente.hasta) void vencer();
  };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && alVolver());
  window.addEventListener('focus', alVolver);
}
