import type { Categoria, Entrada } from './types';

export type DatosEntrada = Pick<Entrada, 'nombre' | 'usuario' | 'contrasena' | 'url' | 'notas' | 'categoria'>;

export function nuevaEntrada(datos: DatosEntrada, ahora = Date.now()): Entrada {
  return { ...datos, id: crypto.randomUUID(), creada: ahora, modificada: ahora };
}

export function actualizarEntrada(original: Entrada, datos: DatosEntrada, ahora = Date.now()): Entrada {
  return { ...original, ...datos, modificada: ahora };
}

/** Minúsculas y sin acentos, para que "cafe" encuentre "Café". */
export function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Busca por nombre y filtra por categoría. Ordena alfabéticamente. */
export function filtrarEntradas(entradas: Entrada[], texto: string, categoria: Categoria | 'Todas'): Entrada[] {
  const q = normalizar(texto);
  return entradas
    .filter((e) => (categoria === 'Todas' || e.categoria === categoria) && normalizar(e.nombre).includes(q))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
}

/** Solo http(s) se convierte en enlace; evita esquemas como javascript:. */
export function urlSegura(url: string): string | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}
