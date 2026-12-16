import { useEffect, useRef, useState, type FormEvent } from 'react';
import { abrirConRecuperacion, conMaestraNueva } from '../lib/crypto';
import { registrarFallo, reiniciarIntentos } from '../lib/intentos';
import { useEspera } from '../lib/useEspera';
import type { Boveda, RegistroBovedaV2 } from '../lib/types';

const MIN = 10;

interface Props {
  registro: RegistroBovedaV2 | null; // null = bóveda v1 aún sin migrar
  onListo: (nuevo: RegistroBovedaV2, llave: CryptoKey, boveda: Boveda) => Promise<void>;
  onVolver: () => void;
}

/** «Olvidé mi contraseña»: 1) clave de recuperación, 2) contraseña maestra nueva obligatoria. */
export function Recuperar({ registro, onListo, onVolver }: Props) {
  const [clave, setClave] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirma, setConfirma] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const { restante, refrescar } = useEspera();
  // Resultado del paso 1. La llave en bruto se pone a cero al terminar o al salir.
  const paso1 = useRef<{ crudo: Uint8Array; llave: CryptoKey; boveda: Boveda } | null>(null);
  const [verificada, setVerificada] = useState(false);
  const rec = registro?.recuperacion;
  const esRespuesta = rec?.tipo === 'respuesta';

  useEffect(() => () => { paso1.current?.crudo.fill(0); }, []);

  async function verificar(e: FormEvent) {
    e.preventDefault();
    if (restante > 0 || ocupado) return;
    setOcupado(true);
    setError('');
    try {
      paso1.current = await abrirConRecuperacion(registro!, clave);
      reiniciarIntentos();
      setClave('');
      setVerificada(true);
    } catch {
      registrarFallo(); // la misma espera que al desbloquear con la maestra
      refrescar();
      setError(esRespuesta ? 'No se pudo verificar la respuesta.' : 'No se pudo verificar la clave.'); // mensaje genérico
      setClave('');
    }
    setOcupado(false);
  }

  async function guardarNueva(e: FormEvent) {
    e.preventDefault();
    const p = paso1.current;
    if (!p || ocupado) return;
    if (nueva.length < MIN) return setError(`Usa al menos ${MIN} caracteres.`);
    if (nueva !== confirma) return setError('Las contraseñas no coinciden.');
    setError('');
    setOcupado(true);
    try {
      const nuevo = await conMaestraNueva(registro!, p.crudo, nueva);
      await onListo(nuevo, p.llave, p.boveda);
      p.crudo.fill(0);
      paso1.current = null;
    } catch {
      setError('No se pudo guardar la contraseña nueva. Tus datos siguen intactos.');
      setOcupado(false);
    }
  }

  function volver() {
    paso1.current?.crudo.fill(0);
    paso1.current = null;
    onVolver();
  }

  if (!rec) {
    return (
      <main className="centro">
        <section className="tarjeta">
          <h1>Olvidé mi contraseña</h1>
          <p className="aviso" data-testid="sin-clave">
            Esta bóveda todavía no tiene una pregunta de recuperación, así que no hay forma de recuperarla
            sin la contraseña maestra.
          </p>
          <button onClick={onVolver}>← Volver</button>
        </section>
      </main>
    );
  }

  if (!verificada) {
    return (
      <main className="centro">
        <form className="tarjeta" onSubmit={verificar}>
          <h1>Olvidé mi contraseña</h1>
          {esRespuesta ? (
            <>
              <p>Responde tu pregunta personal. Después tendrás que crear una contraseña maestra nueva.</p>
              <p className="pregunta-recuperacion" data-testid="pregunta-recuperacion">{rec.pregunta}</p>
              <label>
                Tu respuesta
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  autoFocus
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <p>Escribe la clave de recuperación (formato anterior). Después tendrás que crear una contraseña maestra nueva.</p>
              <label>
                Clave de recuperación
                <input
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  autoFocus
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                />
              </label>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          {restante > 0 && <p className="aviso">Demasiados intentos. Espera {restante} s.</p>}
          <button className="primario" disabled={ocupado || restante > 0 || !clave}>
            {ocupado ? 'Verificando…' : 'Verificar'}
          </button>
          <button type="button" onClick={volver}>← Volver</button>
        </form>
      </main>
    );
  }

  return (
    <main className="centro">
      <form className="tarjeta" onSubmit={guardarNueva}>
        <h1>Crea una contraseña maestra nueva</h1>
        <p>Verificado. Tus entradas siguen intactas; solo cambia la contraseña que las abre.</p>
        <label>
          Contraseña maestra nueva
          <input type="password" autoComplete="new-password" autoFocus value={nueva} onChange={(e) => setNueva(e.target.value)} />
        </label>
        <label>
          Repite la contraseña
          <input type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar y entrar'}</button>
        <button type="button" onClick={volver} disabled={ocupado}>Cancelar</button>
      </form>
    </main>
  );
}
