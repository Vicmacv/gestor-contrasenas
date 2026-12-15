import { useState, type FormEvent } from 'react';
import { crearRespaldo, nombreArchivo } from '../lib/respaldo';
import type { Boveda } from '../lib/types';

const MIN = 10;

function descargar(nombre: string, contenido: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Exportar({ boveda }: { boveda: Boveda }) {
  const [clave, setClave] = useState('');
  const [confirma, setConfirma] = useState('');
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setHecho('');
    if (clave.length < MIN) return setError(`Usa al menos ${MIN} caracteres.`);
    if (clave !== confirma) return setError('Las contraseñas no coinciden.');
    setError('');
    setOcupado(true);
    try {
      const archivo = await crearRespaldo(boveda, clave);
      const nombre = nombreArchivo();
      descargar(nombre, JSON.stringify(archivo));
      setHecho(`Respaldo creado: ${nombre} (${boveda.entradas.length} entradas).`);
      setClave('');
      setConfirma('');
    } catch {
      setError('No se pudo crear el respaldo.');
    }
    setOcupado(false);
  }

  return (
    <form className="bloque" onSubmit={enviar} aria-labelledby="t-exportar">
      <h3 id="t-exportar">Exportar respaldo cifrado</h3>
      <p className="suave">
        Crea un archivo <code>.json</code> cifrado con su propia contraseña. Sirve para pasar tus datos del celular a la
        computadora. <strong>Sin esa contraseña no se puede abrir.</strong>
      </p>
      <label>
        Contraseña del respaldo
        <input type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} />
      </label>
      <label>
        Repite la contraseña
        <input type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {hecho && <p className="exito" role="status">{hecho}</p>}
      <button className="primario" disabled={ocupado}>{ocupado ? 'Cifrando…' : 'Exportar respaldo'}</button>
    </form>
  );
}
