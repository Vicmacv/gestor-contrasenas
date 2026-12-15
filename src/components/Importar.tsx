import { useState, type FormEvent } from 'react';
import { ErrorDescifrado } from '../lib/crypto';
import { MAX_BYTES, abrirRespaldo, combinarEntradas, ErrorRespaldoInvalido } from '../lib/respaldo';
import type { Boveda, Entrada } from '../lib/types';

type Modo = 'combinar' | 'reemplazar';

interface Props {
  boveda: Boveda;
  onGuardar: (entradas: Entrada[]) => Promise<void>;
}

export function Importar({ boveda, onGuardar }: Props) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [clave, setClave] = useState('');
  const [abierto, setAbierto] = useState<Entrada[] | null>(null); // contenido ya descifrado, aún sin aplicar
  const [modo, setModo] = useState<Modo | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [version, setVersion] = useState(0); // para vaciar el selector de archivo

  function reiniciar() {
    setArchivo(null); setClave(''); setAbierto(null); setModo(null); setConfirmando(false); setError('');
    setVersion((v) => v + 1);
  }

  async function abrir(e: FormEvent) {
    e.preventDefault();
    if (!archivo || !clave) return;
    setError(''); setHecho(''); setOcupado(true);
    try {
      if (archivo.size > MAX_BYTES) throw new ErrorRespaldoInvalido('El archivo es demasiado grande');
      const b = await abrirRespaldo(await archivo.text(), clave);
      setAbierto(b.entradas); // todavía NO se toca la bóveda
      setClave('');
    } catch (err) {
      // Mensaje genérico: no distingue contraseña incorrecta de archivo alterado.
      setError(
        err instanceof ErrorRespaldoInvalido
          ? err.message + '.'
          : err instanceof ErrorDescifrado
            ? 'No se pudo abrir el respaldo: contraseña incorrecta o archivo alterado.'
            : 'No se pudo leer el archivo.',
      );
    }
    setOcupado(false);
  }

  async function aplicar() {
    if (!abierto || !modo) return;
    setOcupado(true); setError('');
    try {
      if (modo === 'reemplazar') {
        await onGuardar(abierto);
        setHecho(`Bóveda reemplazada: ahora tiene ${abierto.length} entradas.`);
      } else {
        const r = combinarEntradas(boveda.entradas, abierto);
        await onGuardar(r.entradas);
        setHecho(`Combinado: ${r.agregadas} agregadas, ${r.actualizadas} actualizadas, ${r.omitidas} omitidas (ya estaban).`);
      }
      reiniciar();
    } catch {
      setError('No se pudo guardar. No se hizo ningún cambio.');
      setConfirmando(false);
    }
    setOcupado(false);
  }

  return (
    <section className="bloque" aria-labelledby="t-importar">
      <h3 id="t-importar">Importar respaldo</h3>

      {!abierto && (
        <form onSubmit={abrir} className="formulario-interno">
          <label>
            Archivo de respaldo (.json)
            <input
              key={version}
              type="file"
              accept=".json,application/json"
              onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setError(''); setHecho(''); }}
            />
          </label>
          {archivo && (
            <label>
              Contraseña del respaldo
              <input type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} />
            </label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          {hecho && <p className="exito" role="status">{hecho}</p>}
          <button className="primario" disabled={!archivo || !clave || ocupado}>
            {ocupado ? 'Abriendo…' : 'Abrir respaldo'}
          </button>
        </form>
      )}

      {abierto && !confirmando && (
        <div className="formulario-interno">
          <p role="status">
            ✅ Respaldo abierto: <strong>{abierto.length}</strong> entradas. Tu bóveda actual tiene{' '}
            <strong>{boveda.entradas.length}</strong>. Aún no se ha cambiado nada.
          </p>
          <fieldset>
            <legend>¿Qué quieres hacer?</legend>
            <label className="casilla">
              <input type="radio" name="modo" checked={modo === 'combinar'} onChange={() => setModo('combinar')} />
              Combinar: agregar las nuevas y conservar las que ya tengo
            </label>
            <label className="casilla">
              <input type="radio" name="modo" checked={modo === 'reemplazar'} onChange={() => setModo('reemplazar')} />
              Reemplazar: borrar mis entradas actuales y dejar solo las del respaldo
            </label>
          </fieldset>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="acciones">
            <button type="button" onClick={reiniciar}>Cancelar</button>
            <button className="primario" disabled={!modo} onClick={() => setConfirmando(true)}>Continuar</button>
          </div>
        </div>
      )}

      {abierto && confirmando && modo && (
        <div className="formulario-interno" role="alertdialog" aria-label="Confirmar importación">
          <p className={modo === 'reemplazar' ? 'aviso' : undefined}>
            {modo === 'reemplazar'
              ? `Se borrarán tus ${boveda.entradas.length} entradas actuales y se reemplazarán por las ${abierto.length} del respaldo. No se puede deshacer.`
              : `Se combinarán las ${abierto.length} entradas del respaldo con tus ${boveda.entradas.length} actuales. Las ya existentes no se duplican.`}
          </p>
          <div className="acciones">
            <button onClick={() => setConfirmando(false)} disabled={ocupado}>Volver</button>
            <button className={modo === 'reemplazar' ? 'peligro-btn' : 'primario'} onClick={aplicar} disabled={ocupado}>
              {ocupado ? 'Guardando…' : modo === 'reemplazar' ? 'Sí, reemplazar' : 'Sí, combinar'}
            </button>
            <button onClick={reiniciar} disabled={ocupado}>Cancelar</button>
          </div>
        </div>
      )}
    </section>
  );
}
