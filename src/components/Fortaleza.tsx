import { evaluarFortaleza } from '../lib/fortaleza';

/** Tres segmentos + texto: el nivel nunca depende solo del color. */
export function Fortaleza({ contrasena }: { contrasena: string }) {
  const { nivel } = evaluarFortaleza(contrasena);
  const llenos = nivel === 'fuerte' ? 3 : nivel === 'media' ? 2 : 1;
  return (
    <span className={`fortaleza nivel-${nivel === 'débil' ? 'debil' : nivel}`} data-nivel={nivel}>
      <span className="segmentos" aria-hidden="true">
        {[1, 2, 3].map((i) => <span key={i} className={i <= llenos ? 'seg lleno' : 'seg'} />)}
      </span>
      <span className="texto-nivel">{contrasena ? nivel : 'sin contraseña'}</span>
    </span>
  );
}
