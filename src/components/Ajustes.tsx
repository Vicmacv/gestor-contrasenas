import { OPCIONES_MINUTOS } from '../lib/config';
import type { Boveda, Entrada } from '../lib/types';
import { Exportar } from './Exportar';
import { Importar } from './Importar';

interface Props {
  boveda: Boveda;
  minutos: number;
  onMinutos: (n: number) => void;
  onGuardar: (entradas: Entrada[]) => Promise<void>;
  onVolver: () => void;
}

export function Ajustes({ boveda, minutos, onMinutos, onGuardar, onVolver }: Props) {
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

      <Exportar boveda={boveda} />
      <Importar boveda={boveda} onGuardar={onGuardar} />

      <p className="suave" data-testid="version">
        Versión {__APP_VERSION__} · compilación {__BUILD_ID__}
      </p>
    </section>
  );
}
