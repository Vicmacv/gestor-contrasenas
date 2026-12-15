import { useSyncExternalStore } from 'react';
import { aplicarActualizacion, descartarAvisoSinConexion, estadoPWA, suscribirPWA } from '../lib/actualizacion';

export function AvisoPWA() {
  const { hayNueva, listaSinConexion } = useSyncExternalStore(suscribirPWA, estadoPWA);
  if (!hayNueva && !listaSinConexion) return null;
  return (
    <div className="aviso-pwa" role="status">
      {hayNueva ? (
        <>
          <span>Hay una versión nueva. Al actualizar se bloqueará la bóveda; tus datos no se pierden.</span>
          <button className="primario" onClick={() => void aplicarActualizacion()}>Actualizar</button>
        </>
      ) : (
        <>
          <span>Lista para usarse sin conexión.</span>
          <button onClick={descartarAvisoSinConexion}>Entendido</button>
        </>
      )}
    </div>
  );
}
