import { useState } from 'react';
import type { Entrada } from '../lib/types';
import { urlSegura } from '../lib/entradas';

interface Props {
  entrada: Entrada;
  onVolver: () => void;
  onEditar: () => void;
  onEliminar: () => void;
}

export function DetalleEntrada({ entrada: e, onVolver, onEditar, onEliminar }: Props) {
  const [ver, setVer] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const enlace = urlSegura(e.url);

  return (
    <section className="tarjeta ancha">
      <button className="volver" onClick={onVolver}>← Volver</button>
      <h2>{e.nombre} <span className="etiqueta">{e.categoria}</span></h2>
      <dl>
        <dt>Usuario o correo</dt>
        <dd>{e.usuario || '—'}</dd>
        <dt>Contraseña</dt>
        <dd className="con-boton">
          <code data-testid="contrasena">{ver ? e.contrasena || '(vacía)' : '••••••••'}</code>
          <button onClick={() => setVer(!ver)} aria-pressed={ver}>{ver ? 'Ocultar' : 'Ver'}</button>
        </dd>
        <dt>URL</dt>
        <dd>
          {enlace ? <a href={enlace} target="_blank" rel="noopener noreferrer">{e.url}</a> : e.url || '—'}
        </dd>
        {e.notas && (<><dt>Notas</dt><dd className="notas">{e.notas}</dd></>)}
      </dl>
      {confirmando ? (
        <div className="acciones peligro" role="alertdialog" aria-label="Confirmar eliminación">
          <span>¿Eliminar «{e.nombre}»? No se puede deshacer.</span>
          <button onClick={() => setConfirmando(false)}>Cancelar</button>
          <button className="peligro-btn" onClick={onEliminar}>Sí, eliminar</button>
        </div>
      ) : (
        <div className="acciones">
          <button onClick={onEditar}>Editar</button>
          <button className="peligro-btn" onClick={() => setConfirmando(true)}>Eliminar</button>
        </div>
      )}
    </section>
  );
}
