import { useEffect, useState } from 'react';
import { leerRegistro, escribirRegistro } from './lib/almacen';
import { crearBoveda, abrirBoveda, guardarBoveda } from './lib/crypto';
import { leerIntentos, registrarFallo, reiniciarIntentos } from './lib/intentos';
import type { Boveda, Entrada, RegistroBoveda } from './lib/types';
import { Principal } from './components/Principal';
import { limpiarAhora } from './lib/portapapeles';
import { CrearMaestra } from './components/CrearMaestra';
import { Desbloquear } from './components/Desbloquear';

/** Datos que solo existen en memoria mientras la bóveda está desbloqueada. */
interface Sesion {
  llave: CryptoKey;
  boveda: Boveda;
  registro: RegistroBoveda;
}

export function App() {
  const [cargando, setCargando] = useState(true);
  const [registro, setRegistro] = useState<RegistroBoveda | null>(null);
  const [sesion, setSesion] = useState<Sesion | null>(null);

  useEffect(() => {
    leerRegistro()
      .then(setRegistro)
      .finally(() => setCargando(false));
  }, []);

  async function crear(contrasena: string) {
    const { registro: nuevo, llave, boveda } = await crearBoveda(contrasena);
    await escribirRegistro(nuevo);
    reiniciarIntentos();
    setRegistro(nuevo);
    setSesion({ llave, boveda, registro: nuevo });
  }

  /** Devuelve true si se desbloqueó; false si la contraseña fue incorrecta. */
  async function desbloquear(contrasena: string): Promise<boolean> {
    if (!registro) return false;
    try {
      const { llave, boveda } = await abrirBoveda(registro, contrasena);
      reiniciarIntentos();
      setSesion({ llave, boveda, registro });
      return true;
    } catch {
      registrarFallo();
      return false;
    }
  }

  /** Re-cifra toda la bóveda (IV nuevo) y la guarda. Lanza si falla; no cambia el estado en ese caso. */
  async function guardarEntradas(entradas: Entrada[]) {
    if (!sesion) return;
    const boveda: Boveda = { ...sesion.boveda, entradas };
    const nuevo = await guardarBoveda(sesion.registro, sesion.llave, boveda);
    await escribirRegistro(nuevo);
    setRegistro(nuevo);
    setSesion({ ...sesion, boveda, registro: nuevo });
  }

  function bloquear() {
    void limpiarAhora(); // borra el portapapeles si aún contiene una contraseña copiada desde la app
    setSesion(null); // descarta llave y datos descifrados
  }

  if (cargando) return <main className="centro">Cargando…</main>;
  if (!registro) return <CrearMaestra onCrear={crear} />;
  if (!sesion) return <Desbloquear onDesbloquear={desbloquear} estadoInicial={leerIntentos()} />;

  return <Principal boveda={sesion.boveda} onGuardar={guardarEntradas} onBloquear={bloquear} />;
}
