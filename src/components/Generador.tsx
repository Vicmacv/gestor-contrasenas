import { useState } from 'react';
import {
  generarContrasena, limitarLongitud, LONGITUD_MAX, LONGITUD_MIN, OPCIONES_POR_DEFECTO, type OpcionesGenerador,
} from '../lib/generador';

const TIPOS: { clave: 'mayusculas' | 'minusculas' | 'numeros' | 'simbolos'; texto: string }[] = [
  { clave: 'mayusculas', texto: 'Mayúsculas' },
  { clave: 'minusculas', texto: 'Minúsculas' },
  { clave: 'numeros', texto: 'Números' },
  { clave: 'simbolos', texto: 'Símbolos' },
];

export function Generador({ onUsar }: { onUsar: (contrasena: string) => void }) {
  const [opc, setOpc] = useState<OpcionesGenerador>(OPCIONES_POR_DEFECTO);
  const [texto, setTexto] = useState(String(OPCIONES_POR_DEFECTO.longitud)); // permite borrar mientras se escribe
  const activos = TIPOS.filter((t) => opc[t.clave]).length;

  const fijarLongitud = (n: number) => {
    const v = limitarLongitud(n);
    setOpc((o) => ({ ...o, longitud: v }));
    setTexto(String(v));
  };

  return (
    <details className="generador">
      <summary>Generador de contraseñas</summary>
      <div className="generador-cuerpo">
        <div className="campo">
          <label htmlFor="g-longitud">Longitud ({LONGITUD_MIN} a {LONGITUD_MAX})</label>
          <span className="con-boton">
            <input
              type="range" aria-label="Longitud (control deslizante)"
              min={LONGITUD_MIN} max={LONGITUD_MAX} value={opc.longitud}
              onChange={(e) => fijarLongitud(Number(e.target.value))}
            />
            <input
              id="g-longitud" type="number" className="numero"
              min={LONGITUD_MIN} max={LONGITUD_MAX} value={texto}
              onChange={(e) => {
                setTexto(e.target.value);
                const n = Number(e.target.value);
                if (e.target.value !== '' && n >= LONGITUD_MIN && n <= LONGITUD_MAX) setOpc((o) => ({ ...o, longitud: Math.round(n) }));
              }}
              onBlur={() => fijarLongitud(Number(texto))}
            />
          </span>
        </div>
        <fieldset>
          <legend>Incluir</legend>
          {TIPOS.map((t) => (
            <label key={t.clave} className="casilla">
              <input
                type="checkbox"
                checked={opc[t.clave]}
                disabled={opc[t.clave] && activos === 1} // siempre queda al menos un tipo
                onChange={(e) => setOpc((o) => ({ ...o, [t.clave]: e.target.checked }))}
              />
              {t.texto}
            </label>
          ))}
        </fieldset>
        <button type="button" className="primario" onClick={() => onUsar(generarContrasena({ ...opc, longitud: limitarLongitud(Number(texto) || opc.longitud) }))}>
          Generar y usar
        </button>
      </div>
    </details>
  );
}
