import { registerSW } from 'virtual:pwa-register';

export interface EstadoPWA {
  /** Hay una versión nueva descargada, esperando a que el usuario la acepte. */
  hayNueva: boolean;
  /** La app quedó guardada y ya funciona sin conexión (solo se avisa la primera vez). */
  listaSinConexion: boolean;
}

let estadoActual: EstadoPWA = { hayNueva: false, listaSinConexion: false };
const oyentes = new Set<() => void>();
let actualizar: ((recargar?: boolean) => Promise<void>) | undefined;

function cambiar(parcial: Partial<EstadoPWA>) {
  estadoActual = { ...estadoActual, ...parcial }; // objeto nuevo: apto para useSyncExternalStore
  oyentes.forEach((f) => f());
}

export const suscribirPWA = (f: () => void) => {
  oyentes.add(f);
  return () => oyentes.delete(f);
};
export const estadoPWA = () => estadoActual;
export const descartarAvisoSinConexion = () => cambiar({ listaSinConexion: false });

/** Activa la versión nueva y recarga. La bóveda guardada no se toca; quedará bloqueada. */
export const aplicarActualizacion = () => actualizar?.(true);

export function iniciarPWA(): void {
  actualizar = registerSW({
    immediate: true,
    onNeedRefresh: () => cambiar({ hayNueva: true }),
    onOfflineReady: () => cambiar({ listaSinConexion: true }),
    onRegisteredSW(_url, registro) {
      if (!registro) return;
      const buscar = () => void registro.update().catch(() => {}); // sin conexión falla en silencio
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && buscar());
      setInterval(buscar, 60 * 60 * 1000);
    },
  });
}
