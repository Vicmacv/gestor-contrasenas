import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorMemoria } from '../lib/argon2';
import { validarRecuperacion } from '../lib/respuesta';
import { CamposRecuperacion } from './CamposRecuperacion';

const MIN = 10;

export function CrearMaestra({ onCrear }: { onCrear: (c: string, pregunta: string, respuesta: string) => Promise<void> }) {
  const [clave, setClave] = useState('');
  const [confirma, setConfirma] = useState('');
  const [entiendo, setEntiendo] = useState(false);
  const [pregunta, setPregunta] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [confirmaResp, setConfirmaResp] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const refError = useRef<HTMLParagraphElement>(null);

  // En celular el formulario es largo: lleva el mensaje a la vista para que no pase inadvertido.
  useEffect(() => {
    if (error) refError.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (clave.length < MIN) return setError(`Usa al menos ${MIN} caracteres.`);
    if (clave !== confirma) return setError('Las contraseñas no coinciden.');
    if (!entiendo) return setError('Confirma que entiendes que no se puede recuperar.');
    const problema = validarRecuperacion(pregunta, respuesta, confirmaResp);
    if (problema) return setError(problema);
    setError('');
    setOcupado(true);
    try {
      await onCrear(clave, pregunta, respuesta);
    } catch (e) {
      console.error('No se pudo crear la bóveda', e);
      setError(
        e instanceof ErrorMemoria
          ? 'Tu celular no tuvo memoria libre suficiente. Cierra las demás apps y vuelve a tocar «Crear bóveda».'
          : `No se pudo crear la bóveda (${e instanceof Error ? e.name + ': ' + e.message : String(e)}). Inténtalo de nuevo.`,
      );
      setOcupado(false);
    }
  }

  return (
    <main className="centro">
      <form className="tarjeta" onSubmit={enviar}>
        <h1>Crea tu contraseña maestra</h1>
        <p>Es la única que tendrás que recordar. Protege todas las demás.</p>
        <p className="aviso">
          ⚠️ No hay servidor ni correo de rescate. Si olvidas la maestra, <strong>solo tu pregunta y respuesta
          de recuperación</strong> (más abajo) pueden salvar tus datos.
        </p>
        <label>
          Contraseña maestra
          <input type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
        </label>
        <label>
          Repite la contraseña
          <input type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
        </label>
        <CamposRecuperacion
          pregunta={pregunta} respuesta={respuesta} confirma={confirmaResp}
          onPregunta={setPregunta} onRespuesta={setRespuesta} onConfirma={setConfirmaResp}
        />
        <label className="casilla">
          <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
          Entiendo que, si olvido la maestra y la respuesta de recuperación, no podré recuperar mis datos.
        </label>
        {error && <p className="error" role="alert" ref={refError}>{error}</p>}
        <button className="primario" disabled={ocupado}>
          {ocupado ? 'Creando… (puede tardar unos segundos)' : 'Crear bóveda'}
        </button>
        {ocupado && <p className="suave" role="status">Protegiendo tu bóveda. No cierres la app.</p>}
      </form>
    </main>
  );
}
