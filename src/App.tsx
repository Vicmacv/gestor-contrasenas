import { useEffect, useReducer, useRef, useState } from 'react';
import { leerRegistro, escribirRegistro } from './lib/almacen';
import { crearBoveda, abrirBoveda, guardarBoveda } from './lib/crypto';
import { leerIntentos, registrarFallo, reiniciarIntentos } from './lib/intentos';
import type { Boveda, Entrada, RegistroBoveda } from './lib/types';
import { Principal } from './components/Principal';
import { AvisoPWA } from './components/AvisoPWA';
import { limpiarAhora } from './lib/portapapeles';
import { guardarMinutos, leerMinutos } from './lib/config';
import { vigilarInactividad, type MotivoBloqueo } from './lib/inactividad';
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
  const [minutos, setMinutos] = useState(leerMinutos);
  const minutosRef = useRef(minutos);
  minutosRef.current = minutos;
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    leerRegistro()
      .then(setRegistro)
      .finally(() => setCargando(false));
  }, []);

  async function crear(contrasena: string) {
    const { registro: nuevo, llave, boveda } = await crearBoveda(contrasena);
    await escribirRegistro(nuevo);
    // Pide al navegador que no borre la bóveda si falta espacio (puede ignorarlo o pedir permiso).
    void navigator.storage?.persist?.().catch(() => {});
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
      setAviso('');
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

  function bloquear(motivo?: MotivoBloqueo) {
    void limpiarAhora(); // borra el portapapeles si aún contiene una contraseña copiada desde la app
    setAviso(
      motivo === 'inactividad'
        ? 'Se bloqueó por inactividad.'
        : motivo === 'oculta'
          ? 'Se bloqueó porque la app estuvo oculta.'
          : '',
    );
    setSesion(null); // descarta llave y datos descifrados
  }

  function cambiarMinutos(n: number) {
    guardarMinutos(n);
    setMinutos(n);
  }

  const desbloqueada = sesion !== null;

  // React conserva la versión anterior del árbol (con el estado viejo, incluida la llave y los datos
  // descifrados) hasta el siguiente renderizado. Tras bloquear forzamos uno más para que el recolector
  // de basura pueda liberarlos de inmediato. Verificado con el depurador de Chrome (e2e/etapa4.mjs).
  const [, redibujar] = useReducer((n: number) => n + 1, 0);
  const estuvoDesbloqueada = useRef(false);
  useEffect(() => {
    if (desbloqueada) estuvoDesbloqueada.current = true;
    else if (estuvoDesbloqueada.current) {
      estuvoDesbloqueada.current = false;
      redibujar();
    }
  }, [desbloqueada]);

  // Bloqueo automático: solo mientras la bóveda está desbloqueada.
  useEffect(() => {
    if (!desbloqueada) return;
    return vigilarInactividad({ leerMinutos: () => minutosRef.current, alBloquear: bloquear });
  }, [desbloqueada]); // eslint-disable-line react-hooks/exhaustive-deps

  const pantalla = (() => {
    if (cargando) return <main className="centro">Cargando…</main>;
    if (!registro) return <CrearMaestra onCrear={crear} />;
    if (!sesion) return <Desbloquear onDesbloquear={desbloquear} estadoInicial={leerIntentos()} aviso={aviso} />;
    return null;
  })();
  if (pantalla) return <><AvisoPWA />{pantalla}</>;
  if (!sesion) return null;

  return (
    <>
      <AvisoPWA />
      <Principal
        boveda={sesion.boveda}
        onGuardar={guardarEntradas}
        onBloquear={() => bloquear()}
        minutos={minutos}
        onMinutos={cambiarMinutos}
      />
    </>
  );
}
