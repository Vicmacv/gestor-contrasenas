import { argon2id } from 'hash-wasm';
import type { ParamsKdf } from './types';

/** Argon2id no pudo reservar memoria o terminó con error (típico en celulares con poca RAM libre). */
export class ErrorMemoria extends Error {
  constructor(detalle: string) {
    super(`Argon2 falló: ${detalle}`);
    this.name = 'ErrorMemoria';
  }
}

function directo(password: string, sal: Uint8Array, kdf: ParamsKdf): Promise<Uint8Array> {
  return argon2id({
    password,
    salt: sal,
    parallelism: kdf.paralelismo,
    iterations: kdf.iteraciones,
    memorySize: kdf.memoriaKiB,
    hashLength: 32,
    outputType: 'binary',
  });
}

/** Un worker nuevo por cálculo: al cerrarlo se libera su memoria, así dos derivaciones seguidas no se suman. */
function enWorker(password: string, sal: Uint8Array, kdf: ParamsKdf): Promise<Uint8Array> {
  return new Promise((resolver, rechazar) => {
    let w: Worker;
    try {
      w = new Worker(new URL('./argon2.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      // Navegador sin workers de módulo: se calcula aquí mismo.
      directo(password, sal, kdf).then(resolver, rechazar);
      return;
    }
    w.onmessage = (e: MessageEvent<{ ok: true; crudo: Uint8Array } | { ok: false; error: string }>) => {
      w.terminate();
      if (e.data.ok) resolver(new Uint8Array(e.data.crudo));
      else rechazar(new ErrorMemoria(e.data.error));
    };
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      rechazar(new ErrorMemoria(e.message || 'el worker se detuvo'));
    };
    w.postMessage({ password, sal: new Uint8Array(sal), ...kdf });
  });
}

/** Argon2id con salida de 32 bytes. En el navegador corre en un worker; en las pruebas (Node), directo. */
export function argon2Crudo(password: string, sal: Uint8Array, kdf: ParamsKdf): Promise<Uint8Array> {
  return typeof Worker === 'undefined' ? directo(password, sal, kdf) : enWorker(password, sal, kdf);
}
