import { useState, type FormEvent } from 'react';

const MIN = 10;

export function CrearMaestra({ onCrear }: { onCrear: (c: string) => Promise<void> }) {
  const [clave, setClave] = useState('');
  const [confirma, setConfirma] = useState('');
  const [entiendo, setEntiendo] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (clave.length < MIN) return setError(`Usa al menos ${MIN} caracteres.`);
    if (clave !== confirma) return setError('Las contraseñas no coinciden.');
    if (!entiendo) return setError('Confirma que entiendes que no se puede recuperar.');
    setError('');
    setOcupado(true);
    try {
      await onCrear(clave);
    } catch {
      setError('No se pudo crear la bóveda. Inténtalo de nuevo.');
      setOcupado(false);
    }
  }

  return (
    <main className="centro">
      <form className="tarjeta" onSubmit={enviar}>
        <h1>Crea tu contraseña maestra</h1>
        <p>Es la única que tendrás que recordar. Protege todas las demás.</p>
        <p className="aviso">
          ⚠️ <strong>No se puede recuperar.</strong> Si la olvidas, perderás todos tus datos: no hay
          servidor ni correo de rescate.
        </p>
        <label>
          Contraseña maestra
          <input type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
        </label>
        <label>
          Repite la contraseña
          <input type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
        </label>
        <label className="casilla">
          <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
          Entiendo que, si la olvido, no podré recuperar mis datos.
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primario" disabled={ocupado}>
          {ocupado ? 'Creando…' : 'Crear bóveda'}
        </button>
      </form>
    </main>
  );
}
