import { useState, type FormEvent } from 'react';
import { validarRecuperacion } from '../lib/respuesta';
import { useEspera } from '../lib/useEspera';
import { CamposRecuperacion } from './CamposRecuperacion';

export type Estado = 'ninguna' | 'clave' | 'respuesta';

interface Props {
  /** 'ninguna' = sin recuperación; 'clave' = clave aleatoria de la versión anterior; 'respuesta' = ya tiene pregunta. */
  estado: Estado;
  /** Devuelve false si la maestra es incorrecta. Lanza si no se pudo guardar. */
  onGuardar: (maestra: string, pregunta: string, respuesta: string) => Promise<boolean>;
  onTerminar: () => void;
  onCancelar: () => void;
  cancelar: string;
}

/** Configura o cambia la pregunta y respuesta. Pide la maestra y solo reemplaza lo anterior tras guardarse. */
export function ConfigurarRecuperacion({ estado, onGuardar, onTerminar, onCancelar, cancelar }: Props) {
  const [maestra, setMaestra] = useState('');
  const [pregunta, setPregunta] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [confirma, setConfirma] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const { restante, refrescar } = useEspera();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (restante > 0 || ocupado) return;
    const problema = validarRecuperacion(pregunta, respuesta, confirma);
    if (problema) return setError(problema);
    setError('');
    setOcupado(true);
    try {
      if (await onGuardar(maestra, pregunta, respuesta)) return onTerminar();
      setError('No se pudo verificar la contraseña maestra.');
      setMaestra('');
      refrescar();
    } catch {
      setError('No se pudo guardar. Lo anterior sigue vigente.');
    }
    setOcupado(false);
  }

  return (
    <form className="tarjeta ancha" onSubmit={enviar}>
      <h2>{estado === 'respuesta' ? 'Cambiar pregunta y respuesta' : 'Configura tu recuperación'}</h2>
      {estado === 'clave' && (
        <p className="aviso" data-testid="aviso-migracion">
          Tu bóveda usa una clave de recuperación aleatoria de la versión anterior. Al guardar tu pregunta y
          respuesta, esa clave <strong>dejará de servir</strong>. Hasta entonces sigue vigente.
        </p>
      )}
      {estado === 'ninguna' && (
        <p className="aviso">Tu bóveda aún no tiene recuperación: sin ella, olvidar la maestra significa perder todo.</p>
      )}
      {estado === 'respuesta' && <p className="aviso">La pregunta y respuesta anteriores dejarán de servir al guardar.</p>}
      <CamposRecuperacion
        pregunta={pregunta} respuesta={respuesta} confirma={confirma}
        onPregunta={setPregunta} onRespuesta={setRespuesta} onConfirma={setConfirma}
      />
      <label>
        Contraseña maestra (para confirmar)
        <input type="password" autoComplete="current-password" value={maestra} onChange={(e) => setMaestra(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {restante > 0 && <p className="aviso">Demasiados intentos. Espera {restante} s.</p>}
      <button className="primario" disabled={ocupado || restante > 0 || !maestra}>
        {ocupado ? 'Guardando…' : estado === 'clave' ? 'Guardar y anular la clave anterior' : 'Guardar'}
      </button>
      <button type="button" onClick={onCancelar} disabled={ocupado}>{cancelar}</button>
    </form>
  );
}
