import { useState, type FormEvent } from 'react';
import { CATEGORIAS, type Categoria, type Entrada } from '../lib/types';
import type { DatosEntrada } from '../lib/entradas';
import { Fortaleza } from './Fortaleza';
import { Generador } from './Generador';

interface Props {
  inicial?: Entrada;
  onGuardar: (d: DatosEntrada) => Promise<void>;
  onCancelar: () => void;
}

export function FormularioEntrada({ inicial, onGuardar, onCancelar }: Props) {
  const [d, setD] = useState<DatosEntrada>({
    nombre: inicial?.nombre ?? '',
    usuario: inicial?.usuario ?? '',
    contrasena: inicial?.contrasena ?? '',
    url: inicial?.url ?? '',
    notas: inicial?.notas ?? '',
    categoria: inicial?.categoria ?? 'Otros',
  });
  const [ver, setVer] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const campo = <K extends keyof DatosEntrada>(k: K, v: DatosEntrada[K]) => setD((x) => ({ ...x, [k]: v }));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!d.nombre.trim()) return setError('Escribe el nombre de la app o sitio.');
    setError('');
    setOcupado(true);
    await onGuardar({ ...d, nombre: d.nombre.trim(), usuario: d.usuario.trim(), url: d.url.trim() });
    setOcupado(false);
  }

  return (
    <form className="tarjeta ancha" onSubmit={enviar}>
      <h2>{inicial ? 'Editar entrada' : 'Nueva entrada'}</h2>
      <label>
        Nombre de la app o sitio
        <input type="text" value={d.nombre} onChange={(e) => campo('nombre', e.target.value)} autoFocus />
      </label>
      <label>
        Usuario o correo
        <input type="text" autoComplete="off" value={d.usuario} onChange={(e) => campo('usuario', e.target.value)} />
      </label>
      <div className="campo">
        <label htmlFor="f-contrasena">Contraseña</label>
        <span className="con-boton">
          <input
            id="f-contrasena"
            type={ver ? 'text' : 'password'}
            autoComplete="new-password"
            value={d.contrasena}
            onChange={(e) => campo('contrasena', e.target.value)}
          />
          <button type="button" onClick={() => setVer(!ver)} aria-pressed={ver}>{ver ? 'Ocultar' : 'Ver'}</button>
        </span>
        <Fortaleza contrasena={d.contrasena} />
      </div>
      <Generador onUsar={(c) => { campo('contrasena', c); setVer(true); }} />
      <label>
        URL
        <input type="text" inputMode="url" placeholder="https://" value={d.url} onChange={(e) => campo('url', e.target.value)} />
      </label>
      <label>
        Categoría
        <select value={d.categoria} onChange={(e) => campo('categoria', e.target.value as Categoria)}>
          {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label>
        Notas
        <textarea rows={3} value={d.notas} onChange={(e) => campo('notas', e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="acciones">
        <button type="button" onClick={onCancelar}>Cancelar</button>
        <button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
}
