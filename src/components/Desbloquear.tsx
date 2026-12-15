import { useEffect, useState, type FormEvent } from 'react';
import type { EstadoIntentos } from '../lib/intentos';
import { leerIntentos } from '../lib/intentos';

interface Props {
  onDesbloquear: (c: string) => Promise<boolean>;
  estadoInicial: EstadoIntentos;
  aviso?: string;
}

export function Desbloquear({ onDesbloquear, estadoInicial, aviso }: Props) {
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [hasta, setHasta] = useState(estadoInicial.hasta);
  const [ahora, setAhora] = useState(Date.now());

  useEffect(() => {
    if (hasta <= Date.now()) return;
    const t = setInterval(() => setAhora(Date.now()), 250);
    return () => clearInterval(t);
  }, [hasta]);

  const restante = Math.max(0, Math.ceil((hasta - ahora) / 1000));

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (restante > 0 || ocupado) return;
    setOcupado(true);
    setError('');
    const ok = await onDesbloquear(clave);
    if (!ok) {
      // Mensaje genérico a propósito: no revela nada sobre la bóveda.
      setError('No se pudo desbloquear.');
      setClave('');
      setHasta(leerIntentos().hasta);
      setAhora(Date.now());
      setOcupado(false);
    }
  }

  return (
    <main className="centro">
      <form className="tarjeta" onSubmit={enviar}>
        <h1>Desbloquear</h1>
        {aviso && <p className="aviso" role="status" data-testid="aviso-bloqueo">🔒 {aviso}</p>}
        <label>
          Contraseña maestra
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {restante > 0 && <p className="aviso">Demasiados intentos. Espera {restante} s.</p>}
        <button className="primario" disabled={ocupado || restante > 0 || !clave}>
          {ocupado ? 'Verificando…' : 'Desbloquear'}
        </button>
      </form>
    </main>
  );
}
