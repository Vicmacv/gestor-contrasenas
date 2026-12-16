import { useEffect, useState } from 'react';
import { leerIntentos } from './intentos';

/** Cuenta regresiva de la espera por intentos fallidos (compartida por todas las pantallas que piden claves). */
export function useEspera() {
  const [hasta, setHasta] = useState(() => leerIntentos().hasta);
  const [ahora, setAhora] = useState(Date.now());

  useEffect(() => {
    if (hasta <= Date.now()) return;
    const t = setInterval(() => setAhora(Date.now()), 250);
    return () => clearInterval(t);
  }, [hasta]);

  return {
    restante: Math.max(0, Math.ceil((hasta - ahora) / 1000)),
    /** Vuelve a leer el estado guardado (tras registrar un fallo). */
    refrescar() {
      setHasta(leerIntentos().hasta);
      setAhora(Date.now());
    },
  };
}
