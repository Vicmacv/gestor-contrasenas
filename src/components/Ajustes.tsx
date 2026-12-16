import { useState, type FormEvent } from 'react';
import { useEspera } from '../lib/useEspera';
import { OPCIONES_MINUTOS } from '../lib/config';
import type { Boveda, Entrada } from '../lib/types';
import { Exportar } from './Exportar';
import { Importar } from './Importar';

interface Props {
  boveda: Boveda;
  minutos: number;
  onMinutos: (n: number) => void;
  tieneRecuperacion: boolean;
  onNuevaClave: (maestra: string) => Promise<boolean>;
  onGuardar: (entradas: Entrada[]) => Promise<void>;
  onVolver: () => void;
}

function ClaveRecuperacion({ tiene, onNueva }: { tiene: boolean; onNueva: (m: string) => Promise<boolean> }) {
  const [abierto, setAbierto] = useState(false);
  const [maestra, setMaestra] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const { restante, refrescar } = useEspera();

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (restante > 0 || ocupado) return;
    setOcupado(true);
    setError('');
    const ok = await onNueva(maestra); // si sale bien, la app muestra la clave nueva
    if (!ok) {
      setError('No se pudo verificar la contraseña.');
      setMaestra('');
      refrescar();
      setOcupado(false);
    }
  }

  return (
    <div className="bloque">
      <h3>Clave de recuperación</h3>
      <p className="suave" data-testid="estado-recuperacion">
        {tiene
          ? 'Tienes una clave de recuperación. Si generas otra, la anterior deja de servir.'
          : 'Aún no tienes clave de recuperación. Genérala para poder recuperar tus datos si olvidas la maestra.'}
      </p>
      {!abierto ? (
        <button onClick={() => setAbierto(true)}>
          {tiene ? 'Generar nueva clave de recuperación' : 'Generar clave de recuperación'}
        </button>
      ) : (
        <form onSubmit={enviar} className="bloque sin-borde">
          <label>
            Contraseña maestra
            <input type="password" autoComplete="current-password" autoFocus value={maestra} onChange={(e) => setMaestra(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          {restante > 0 && <p className="aviso">Demasiados intentos. Espera {restante} s.</p>}
          <button className="primario" disabled={ocupado || restante > 0 || !maestra}>
            {ocupado ? 'Verificando…' : 'Continuar'}
          </button>
          <button type="button" onClick={() => { setAbierto(false); setMaestra(''); setError(''); }}>Cancelar</button>
        </form>
      )}
    </div>
  );
}

export function Ajustes({ boveda, minutos, onMinutos, tieneRecuperacion, onNuevaClave, onGuardar, onVolver }: Props) {
  return (
    <section className="tarjeta ancha">
      <button className="volver" onClick={onVolver}>← Volver</button>
      <h2>Ajustes</h2>

      <div className="bloque">
        <h3>Bloqueo automático</h3>
        <label>
          Bloquear tras
          <select value={minutos} onChange={(e) => onMinutos(Number(e.target.value))}>
            {OPCIONES_MINUTOS.map((m) => (
              <option key={m} value={m}>{m} {m === 1 ? 'minuto' : 'minutos'} sin actividad</option>
            ))}
          </select>
        </label>
        <p className="suave">También se bloquea si la app queda oculta más de 1 minuto.</p>
      </div>

      <ClaveRecuperacion tiene={tieneRecuperacion} onNueva={onNuevaClave} />

      <Exportar boveda={boveda} />
      <Importar boveda={boveda} onGuardar={onGuardar} />

      <p className="suave" data-testid="version">
        Versión {__APP_VERSION__} · compilación {__BUILD_ID__}
      </p>
    </section>
  );
}
