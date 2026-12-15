import { openDB } from 'idb';
import type { RegistroBoveda } from './types';

const BD = 'gestor-contrasenas';
const TABLA = 'kv';
const CLAVE = 'boveda';

const abrir = () =>
  openDB(BD, 1, {
    upgrade(db) {
      db.createObjectStore(TABLA);
    },
  });

export async function leerRegistro(): Promise<RegistroBoveda | null> {
  const db = await abrir();
  return ((await db.get(TABLA, CLAVE)) as RegistroBoveda | undefined) ?? null;
}

export async function escribirRegistro(registro: RegistroBoveda): Promise<void> {
  const db = await abrir();
  await db.put(TABLA, registro, CLAVE);
}
