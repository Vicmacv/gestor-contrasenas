import { useState } from 'react';
import { copiarConLimpieza } from '../lib/portapapeles';

interface Props {
  clave: string;
  titulo: string;
  onContinuar: () => void | Promise<void>;
  onCancelar?: () => void;
}

/** Muestra la clave de recuperación una sola vez. No deja continuar sin marcar «Ya la guardé». */
export function MostrarClave({ clave, titulo, onContinuar, onCancelar }: Props) {
  const [guardada, setGuardada] = useState(false);
  const [copiada, setCopiada] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  async function copiar() {
    await copiarConLimpieza(clave);
    setCopiada(true);
  }

  async function continuar() {
    setOcupado(true);
    setError('');
    try {
      await onContinuar();
    } catch {
      setError('No se pudo guardar. Inténtalo de nuevo.');
      setOcupado(false);
    }
  }

  return (
    <main className="centro">
      <section className="tarjeta">
        <h1>{titulo}</h1>
        <p>
          Esta clave es la <strong>única forma de recuperar tus datos</strong> si olvidas la contraseña
          maestra. Guárdala fuera de esta app: en papel o en un lugar seguro.
        </p>
        <p className="clave-recuperacion" data-testid="clave-recuperacion" aria-label="Clave de recuperación">
          {clave}
        </p>
        <button type="button" onClick={copiar}>
          {copiada ? '✓ Copiada (se borra en 30 s)' : '📋 Copiar'}
        </button>
        <p className="aviso">
          ⚠️ No se volverá a mostrar. Quien tenga esta clave puede abrir tu bóveda, así que no la
          guardes junto a la contraseña maestra.
        </p>
        <label className="casilla">
          <input type="checkbox" checked={guardada} onChange={(e) => setGuardada(e.target.checked)} />
          Ya la guardé
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primario" disabled={!guardada || ocupado} onClick={continuar}>
          {ocupado ? 'Guardando…' : 'Continuar'}
        </button>
        {onCancelar && (
          <button type="button" onClick={onCancelar} disabled={ocupado}>Cancelar</button>
        )}
      </section>
    </main>
  );
}
