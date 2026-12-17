/// <reference lib="webworker" />
// Calcula Argon2id fuera del hilo principal: la pantalla no se congela y, al terminar el worker,
// el navegador libera toda su memoria (la de WebAssembly nunca se encoge dentro de una misma página).
import { argon2id } from 'hash-wasm';

interface Pedido {
  password: string;
  sal: Uint8Array;
  memoriaKiB: number;
  iteraciones: number;
  paralelismo: number;
}

self.onmessage = async (e: MessageEvent<Pedido>) => {
  const p = e.data;
  try {
    const crudo = await argon2id({
      password: p.password,
      salt: p.sal,
      parallelism: p.paralelismo,
      iterations: p.iteraciones,
      memorySize: p.memoriaKiB,
      hashLength: 32,
      outputType: 'binary',
    });
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ ok: true, crudo }, [crudo.buffer]);
  } catch (err) {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ ok: false, error: String((err as Error)?.message ?? err) });
  }
};
