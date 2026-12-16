import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { CATEGORIAS, type Boveda, type Categoria, type Entrada } from '../lib/types';
import { actualizarEntrada, filtrarEntradas, nuevaEntrada, type DatosEntrada } from '../lib/entradas';
import { FormularioEntrada } from './FormularioEntrada';
import { DetalleEntrada } from './DetalleEntrada';
import { Fortaleza } from './Fortaleza';
import { Ajustes } from './Ajustes';
import { ConfigurarRecuperacion, type Estado } from './ConfigurarRecuperacion';
import { estado, suscribir } from '../lib/portapapeles';

/** Aviso con cuenta regresiva mientras haya una contraseña en el portapapeles. */
function AvisoPortapapeles() {
  const pendiente = useSyncExternalStore(suscribir, estado);
  const [ahora, setAhora] = useState(Date.now());
  useEffect(() => {
    if (!pendiente) return;
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 250);
    return () => clearInterval(t);
  }, [pendiente]);
  if (!pendiente) return null;
  const s = Math.max(0, Math.ceil((pendiente.hasta - ahora) / 1000));
  return (
    <p className="aviso" data-testid="aviso-portapapeles">
      <span className="solo-lectores" role="status">Contraseña copiada al portapapeles.</span>
      <span aria-hidden="true">
        📋 Copiada. {s > 0 ? <>Se borrará del portapapeles en <strong data-testid="cuenta">{s}</strong> s.</> : 'Borrando del portapapeles…'}
      </span>
    </p>
  );
}

type Vista = { tipo: 'lista' } | { tipo: 'ajustes' } | { tipo: 'recuperacion' } | { tipo: 'detalle'; id: string } | { tipo: 'form'; id?: string };

interface Props {
  boveda: Boveda;
  onGuardar: (entradas: Entrada[]) => Promise<void>;
  onBloquear: () => void;
  minutos: number;
  onMinutos: (n: number) => void;
  estadoRecuperacion: Estado;
  pregunta: string;
  onConfigurarRecuperacion: (maestra: string, pregunta: string, respuesta: string) => Promise<boolean>;
}

export function Principal({ boveda, onGuardar, onBloquear, minutos, onMinutos, estadoRecuperacion, pregunta, onConfigurarRecuperacion }: Props) {
  const [vista, setVista] = useState<Vista>(
    // Bóvedas sin pregunta de recuperación (antiguas o con la clave aleatoria): se pide configurarla al entrar.
    () => (estadoRecuperacion === 'respuesta' ? { tipo: 'lista' } : { tipo: 'recuperacion' }),
  );
  const [texto, setTexto] = useState('');
  const [categoria, setCategoria] = useState<Categoria | 'Todas'>('Todas');
  const [error, setError] = useState('');

  const visibles = useMemo(
    () => filtrarEntradas(boveda.entradas, texto, categoria),
    [boveda.entradas, texto, categoria],
  );
  const porId = (id?: string) => boveda.entradas.find((e) => e.id === id);

  async function guardar(entradas: Entrada[], despues: Vista) {
    setError('');
    try {
      await onGuardar(entradas);
      setVista(despues);
    } catch {
      setError('No se pudo guardar. Tus cambios no se aplicaron.');
    }
  }

  const guardarForm = (datos: DatosEntrada, id?: string) => {
    const original = porId(id);
    if (original) {
      const act = actualizarEntrada(original, datos);
      return guardar(boveda.entradas.map((e) => (e.id === id ? act : e)), { tipo: 'detalle', id: act.id });
    }
    const nueva = nuevaEntrada(datos);
    // Cuenta nueva: vuelve a la lista, lista para agregar otra.
    return guardar([...boveda.entradas, nueva], { tipo: 'lista' });
  };

  const eliminar = (id: string) =>
    guardar(boveda.entradas.filter((e) => e.id !== id), { tipo: 'lista' });

  return (
    <main className="app">
      <header className="barra">
        <h1>Mis contraseñas</h1>
        <span className="acciones">
          <button onClick={() => setVista({ tipo: 'ajustes' })}>⚙ Ajustes</button>
          <button onClick={onBloquear}>🔒 Bloquear</button>
        </span>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <AvisoPortapapeles />
      {estadoRecuperacion !== 'respuesta' && vista.tipo !== 'recuperacion' && (
        <p className="aviso" data-testid="aviso-sin-recuperacion">
          🔑 {estadoRecuperacion === 'clave'
            ? 'Tu recuperación usa la clave aleatoria de la versión anterior.'
            : 'Tu bóveda aún no tiene recuperación.'}{' '}
          Configura tu pregunta y respuesta para poder entrar si olvidas la maestra.{' '}
          <button className="enlace" onClick={() => setVista({ tipo: 'recuperacion' })}>Configurar ahora</button>
        </p>
      )}

      {vista.tipo === 'form' && (
        <FormularioEntrada
          inicial={porId(vista.id)}
          onGuardar={(d) => guardarForm(d, vista.id)}
          onCancelar={() => setVista(vista.id ? { tipo: 'detalle', id: vista.id } : { tipo: 'lista' })}
        />
      )}

      {vista.tipo === 'recuperacion' && (
        <ConfigurarRecuperacion
          estado={estadoRecuperacion}
          onGuardar={onConfigurarRecuperacion}
          onTerminar={() => setVista({ tipo: 'lista' })}
          onCancelar={() => setVista({ tipo: 'lista' })}
          cancelar={estadoRecuperacion === 'respuesta' ? 'Cancelar' : 'Ahora no'}
        />
      )}

      {vista.tipo === 'ajustes' && (
        <Ajustes
          boveda={boveda}
          minutos={minutos}
          onMinutos={onMinutos}
          estadoRecuperacion={estadoRecuperacion}
          pregunta={pregunta}
          onConfigurar={() => setVista({ tipo: 'recuperacion' })}
          onGuardar={(entradas) => onGuardar(entradas)}
          onVolver={() => setVista({ tipo: 'lista' })}
        />
      )}

      {vista.tipo === 'detalle' && porId(vista.id) && (
        <DetalleEntrada
          key={vista.id}
          entrada={porId(vista.id)!}
          onVolver={() => setVista({ tipo: 'lista' })}
          onEditar={() => setVista({ tipo: 'form', id: vista.id })}
          onEliminar={() => eliminar(vista.id)}
        />
      )}

      {vista.tipo === 'lista' && (
        <>
          <div className="herramientas">
            <input
              type="search"
              placeholder="Buscar por nombre…"
              aria-label="Buscar por nombre"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
            <button className="primario" onClick={() => setVista({ tipo: 'form' })}>＋ Nueva</button>
          </div>
          <div className="chips" role="group" aria-label="Filtrar por categoría">
            {(['Todas', ...CATEGORIAS] as const).map((c) => (
              <button
                key={c}
                className={c === categoria ? 'chip activo' : 'chip'}
                aria-pressed={c === categoria}
                onClick={() => setCategoria(c)}
              >
                {c}
              </button>
            ))}
          </div>

          {boveda.entradas.length === 0 ? (
            <p className="vacio">Aún no tienes entradas. Pulsa «Nueva» para agregar la primera.</p>
          ) : visibles.length === 0 ? (
            <p className="vacio">Nada coincide con tu búsqueda.</p>
          ) : (
            <ul className="lista">
              {visibles.map((e) => (
                <li key={e.id}>
                  <button className="fila" onClick={() => setVista({ tipo: 'detalle', id: e.id })}>
                    <span className="nombre">{e.nombre}</span>
                    <span className="sub">{e.usuario || '—'}</span>
                    <span className="etiqueta">{e.categoria}</span>
                    <Fortaleza contrasena={e.contrasena} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
