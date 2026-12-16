import { useEffect, useReducer, useRef, useState } from 'react';
import { leerRegistro, escribirRegistro } from './lib/almacen';
import { crearBoveda, abrirBoveda, guardarBoveda, llaveDatosConMaestra, conRecuperacionNueva } from './lib/crypto';
import { registrarFallo, reiniciarIntentos } from './lib/intentos';
import type { Boveda, Entrada, RegistroBoveda, RegistroBovedaV2 } from './lib/types';
import { Principal } from './components/Principal';
import { AvisoPWA } from './components/AvisoPWA';
import { limpiarAhora } from './lib/portapapeles';
import { guardarMinutos, leerMinutos } from './lib/config';
import { vigilarInactividad, type MotivoBloqueo } from './lib/inactividad';
import { CrearMaestra } from './components/CrearMaestra';
import { Desbloquear } from './components/Desbloquear';
import { MostrarClave } from './components/MostrarClave';
import { Recuperar } from './components/Recuperar';

/** Datos que solo existen en memoria mientras la bóveda está desbloqueada. */
interface Sesion {
  llave: CryptoKey;
  boveda: Boveda;
  registro: RegistroBovedaV2;
}

/** Clave de recuperación recién generada, mostrada hasta que el usuario confirme que la guardó. */
interface ClavePendiente {
  titulo: string;
  clave: string;
  alConfirmar: () => Promise<void>;
  alCancelar?: () => void;
}

export function App() {
  const [cargando, setCargando] = useState(true);
  const [registro, setRegistro] = useState<RegistroBoveda | null>(null);
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [minutos, setMinutos] = useState(leerMinutos);
  const minutosRef = useRef(minutos);
  minutosRef.current = minutos;
  const [aviso, setAviso] = useState('');
  const [olvide, setOlvide] = useState(false);
  const [pendiente, setPendiente] = useState<ClavePendiente | null>(null);
  const sesionRef = useRef<Sesion | null>(null);
  sesionRef.current = sesion;

  useEffect(() => {
    leerRegistro()
      .then(setRegistro)
      .finally(() => setCargando(false));
  }, []);

  /** La bóveda no se guarda hasta que el usuario confirme que guardó su clave de recuperación. */
  async function crear(contrasena: string) {
    const { registro: nuevo, llave, boveda, claveRecuperacion } = await crearBoveda(contrasena);
    setPendiente({
      titulo: 'Guarda tu clave de recuperación',
      clave: claveRecuperacion,
      alConfirmar: async () => {
        await escribirRegistro(nuevo);
        // Pide al navegador que no borre la bóveda si falta espacio (puede ignorarlo o pedir permiso).
        void navigator.storage?.persist?.().catch(() => {});
        reiniciarIntentos();
        setRegistro(nuevo);
        setSesion({ llave, boveda, registro: nuevo });
        setPendiente(null);
      },
    });
  }

  /** Devuelve true si se desbloqueó; false si la contraseña fue incorrecta. */
  async function desbloquear(contrasena: string): Promise<boolean> {
    if (!registro) return false;
    try {
      const abierta = await abrirBoveda(registro, contrasena);
      // Bóveda del formato antiguo: ya migrada en memoria; se guarda antes de entrar.
      if (abierta.migrado) await escribirRegistro(abierta.registro);
      reiniciarIntentos();
      setAviso('');
      setRegistro(abierta.registro);
      setSesion({ llave: abierta.llave, boveda: abierta.boveda, registro: abierta.registro });
      return true;
    } catch {
      registrarFallo();
      return false;
    }
  }

  /** «Olvidé mi contraseña»: tras verificar la clave de recuperación, guarda la maestra nueva y entra. */
  async function terminarRecuperacion(nuevo: RegistroBovedaV2, llave: CryptoKey, boveda: Boveda) {
    await escribirRegistro(nuevo);
    reiniciarIntentos();
    setAviso('');
    setOlvide(false);
    setRegistro(nuevo);
    setSesion({ llave, boveda, registro: nuevo });
  }

  /** Ajustes → nueva clave de recuperación. Pide la maestra. La anterior se anula al confirmar. */
  async function nuevaClave(maestra: string): Promise<boolean> {
    const actual = sesionRef.current;
    if (!actual) return false;
    let crudo: Uint8Array;
    try {
      crudo = await llaveDatosConMaestra(actual.registro, maestra);
    } catch {
      registrarFallo();
      return false;
    }
    reiniciarIntentos();
    const { registro: conNueva, claveRecuperacion } = await conRecuperacionNueva(actual.registro, crudo);
    crudo.fill(0);
    setPendiente({
      titulo: 'Tu nueva clave de recuperación',
      clave: claveRecuperacion,
      alConfirmar: async () => {
        const vigente = sesionRef.current;
        if (!vigente) throw new Error('bloqueada');
        const act: RegistroBovedaV2 = { ...vigente.registro, recuperacion: conNueva.recuperacion };
        await escribirRegistro(act);
        setRegistro(act);
        setSesion({ ...vigente, registro: act });
        setPendiente(null);
      },
      alCancelar: () => setPendiente(null),
    });
    return true;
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
    setPendiente(null); // descarta una clave de recuperación que aún no se había confirmado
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
    if (pendiente) {
      return (
        <MostrarClave
          titulo={pendiente.titulo}
          clave={pendiente.clave}
          onContinuar={pendiente.alConfirmar}
          onCancelar={pendiente.alCancelar}
        />
      );
    }
    if (!registro) return <CrearMaestra onCrear={crear} />;
    if (!sesion && olvide) {
      return (
        <Recuperar
          registro={registro.version === 2 ? registro : null}
          onListo={terminarRecuperacion}
          onVolver={() => setOlvide(false)}
        />
      );
    }
    if (!sesion) return <Desbloquear onDesbloquear={desbloquear} onOlvide={() => setOlvide(true)} aviso={aviso} />;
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
        tieneRecuperacion={sesion.registro.recuperacion !== null}
        onNuevaClave={nuevaClave}
      />
    </>
  );
}
