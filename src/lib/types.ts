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

/** Formato antiguo (v1): la llave sale directamente de la contraseña maestra. Solo se lee para migrar. */
export interface RegistroBovedaV1 {
  version: 1;
  kdf: ParamsKdf;
  sal: string; // base64, 16 bytes
  iv: string; // base64, 12 bytes (nuevo en cada guardado)
  datos: string; // base64, AES-256-GCM
}

/** Llave de datos cifrada (AES-GCM) con otra llave. */
export interface LlaveEnvuelta {
  iv: string; // base64
  datos: string; // base64
}

export interface Recuperacion extends LlaveEnvuelta {
  kdf: ParamsKdf;
  sal: string; // base64, propia de la clave de recuperación
}

/**
 * Formato actual (v2). La bóveda se cifra con una llave de datos aleatoria, que se guarda envuelta
 * dos veces: con la llave de la maestra y con la de la clave de recuperación. Nunca en claro.
 */
export interface RegistroBovedaV2 {
  version: 2;
  kdf: ParamsKdf;
  sal: string; // sal de la maestra
  llaveMaestra: LlaveEnvuelta;
  recuperacion: Recuperacion | null; // null = aún sin clave de recuperación (bóvedas migradas)
  iv: string;
  datos: string;
}

export type RegistroBoveda = RegistroBovedaV1 | RegistroBovedaV2;
