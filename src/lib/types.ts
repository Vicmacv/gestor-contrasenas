export const CATEGORIAS = ['Redes', 'Bancos', 'Trabajo', 'Correo', 'Compras', 'Otros'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export interface Entrada {
  id: string;
  nombre: string;
  usuario: string;
  contrasena: string;
  url: string;
  notas: string;
  categoria: Categoria;
  creada: number;
  modificada: number;
}

/** Contenido descifrado de la bóveda. */
export interface Boveda {
  version: 1;
  entradas: Entrada[];
}

export interface ParamsKdf {
  memoriaKiB: number;
  iteraciones: number;
  paralelismo: number;
}

/** Lo único que se guarda en disco: todo cifrado salvo sal y parámetros. */
export interface RegistroBoveda {
  version: 1;
  kdf: ParamsKdf;
  sal: string; // base64, 16 bytes
  iv: string; // base64, 12 bytes (nuevo en cada guardado)
  datos: string; // base64, AES-256-GCM
}
