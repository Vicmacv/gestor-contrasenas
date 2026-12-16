import { OPCIONES_MINUTOS } from '../lib/config';
import type { Boveda, Entrada } from '../lib/types';
import type { Estado } from './ConfigurarRecuperacion';
import { Exportar } from './Exportar';
import { Importar } from './Importar';

interface Props {
  boveda: Boveda;
  minutos: number;
  onMinutos: (n: number) => void;
  estadoRecuperacion: Estado;
  pregunta: string;
  onConfigurar: () => void;
  onGuardar: (entradas: Entrada[]) => Promise<void>;
  onVolver: () => void;
}

function Recuperacion({ estado, pregunta, onConfigurar }: { estado: Estado; pregunta: string; onConfigurar: () => void }) {
  return (
    <div className="bloque">
      <h3>Recuperación</h3>
      {estado === 'respuesta' ? (
        <>
          <p className="suave" data-testid="estado-recuperacion">Tu pregunta: «{pregunta}»</p>
          <button onClick={onConfigurar}>Cambiar pregunta y respuesta</button>
        </>
      ) : (
        <>
          <p className="suave" data-testid="estado-recuperacion">
            {estado === 'clave'
              ? 'Usas la clave aleatoria de la versión anterior. Cámbiala por una pregunta y respuesta propias.'
              : 'Aún no tienes recuperación. Configúrala para poder entrar si olvidas la maestra.'}
          </p>
          <button onClick={onConfigurar}>Configurar pregunta y respuesta</button>
        </>
      )}
    </div>
  );
}

export function Ajustes({ boveda, minutos, onMinutos, estadoRecuperacion, pregunta, onConfigurar, onGuardar, onVolver }: Props) {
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

      <Recuperacion estado={estadoRecuperacion} pregunta={pregunta} onConfigurar={onConfigurar} />

      <Exportar boveda={boveda} />
      <Importar boveda={boveda} onGuardar={onGuardar} />

      <p className="suave" data-testid="version">
        Versión {__APP_VERSION__} · compilación {__BUILD_ID__}
      </p>
    </section>
  );
}
