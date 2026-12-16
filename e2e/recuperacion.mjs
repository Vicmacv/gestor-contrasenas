// Prueba en Chrome real de la recuperación por pregunta y respuesta. Uso: node e2e/recuperacion.mjs [url]
import { chromium } from 'playwright-core';
import { argon2id } from 'hash-wasm';

const url = process.argv[2] ?? 'http://localhost:5173/';
const MAESTRA = 'maestra de prueba 2026';
const NUEVA = 'maestra nueva 2027 xyz';
const PREGUNTA = 'Nombre completo de mi segunda nieta';
const RESPUESTA = 'María José  Pérez';
const resultados = [];
const ok = (n, c, d = '') => { resultados.push(!!c); console.log(`${c ? 'PASA ' : 'FALLA'}  ${n}${d ? '  -> ' + d : ''}`); };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));

const texto = () => page.locator('body').innerText();
const esperar = (t, ms = 20000) => page.getByText(t, { exact: false }).first().waitFor({ timeout: ms });
const registro = () => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('gestor-contrasenas');
  r.onerror = () => rej(r.error);
  r.onsuccess = () => {
    const g = r.result.transaction('kv').objectStore('kv').get('boveda');
    g.onsuccess = () => { r.result.close(); res(g.result ?? null); };
  };
}));
const todoAlmacenado = () => page.evaluate(async () => JSON.stringify({
  ls: { ...localStorage }, ss: { ...sessionStorage },
  bd: await new Promise((res) => {
    const r = indexedDB.open('gestor-contrasenas');
    r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').getAll(); g.onsuccess = () => { r.result.close(); res(g.result); }; };
  }),
}));
const _hex = (b64) => Array.from(Buffer.from(b64, 'base64'), (x) => x.toString(16).padStart(2, '0')).join('');

async function agregar(e) {
  await page.getByRole('button', { name: /Nueva/ }).click();
  await page.getByLabel('Nombre de la app o sitio').fill(e.nombre);
  await page.getByLabel('Usuario o correo').fill(e.usuario);
  await page.locator('#f-contrasena').fill(e.contrasena);
  await page.getByLabel('Notas').fill(e.notas);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: '← Volver' }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
}
const bloquear = async () => { await page.getByRole('button', { name: /Bloquear/ }).click(); await esperar('Desbloquear'); };
async function desbloquear(m) {
  await page.locator('input[type=password]').fill(m);
  await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
}
const campos = (pg, p, r, c) => pg.getByLabel('Tu pregunta personal').fill(p)
  .then(() => pg.getByLabel('Respuesta', { exact: true }).fill(r))
  .then(() => pg.getByLabel('Repite la respuesta').fill(c));
const esperarFinEspera = () => page.waitForFunction(() => !/Espera \d+ s/.test(document.body.innerText), null, { timeout: 30000 });
const ENTRADA = { nombre: 'Banco Prueba', usuario: 'usuario.unico@correo.test', contrasena: 'Contr4sena-Unica-777!', notas: 'nota-secreta-xyz' };
const SECRETOS = [MAESTRA, NUEVA, ENTRADA.nombre, ENTRADA.usuario, ENTRADA.contrasena, ENTRADA.notas];
const RESP_LEGIBLES = ['maria jose perez', 'maría josé pérez', 'josé', 'jose pe', 'perez', 'pérez', 'avenida los olivos', 'los olivos'];

// ═══ 1. Crear con pregunta y respuesta ═══
await page.goto(url);
await esperar('Crea tu contraseña maestra');
await page.locator('input[type=password]').nth(0).fill(MAESTRA);
await page.locator('input[type=password]').nth(1).fill(MAESTRA);
await page.getByRole('checkbox').check();
const crear = page.getByRole('button', { name: 'Crear bóveda' });
ok('1.1 El formulario de creación avisa que pueden adivinar la respuesta', /adivinar/i.test(await page.getByTestId('aviso-adivinar').innerText()) && /redes/i.test(await page.getByTestId('aviso-adivinar').innerText()));
await campos(page, '', 'María José Pérez', 'María José Pérez'); await crear.click();
ok('1.2 Exige una pregunta', (await texto()).includes('Escribe tu pregunta'));
await campos(page, PREGUNTA, 'Anastasia', 'Anastasia'); await crear.click();
ok('1.3 Rechaza una respuesta de una sola palabra', (await texto()).includes('al menos 2 palabras'));
await campos(page, PREGUNTA, 'Ana Lopez Rui', 'Ana Lopez Rui'); await crear.click();
ok('1.4 Rechaza una respuesta con menos de 12 letras', (await texto()).includes('al menos 12 letras'));
await campos(page, PREGUNTA, RESPUESTA, 'María José Lopez'); await crear.click();
ok('1.5 Rechaza si la confirmación no coincide', (await texto()).includes('respuestas no coinciden'));
ok('1.6 Con errores no se guarda nada', (await registro()) === null);
await campos(page, PREGUNTA, RESPUESTA, 'maria JOSE perez'); // la confirmación también se normaliza
await crear.click();
await page.getByLabel('Buscar por nombre').waitFor({ timeout: 40000 });
ok('1.7 Crea la bóveda y entra (la confirmación acepta otra grafía de la misma respuesta)', true);
await agregar(ENTRADA);
let r = await registro();
ok('1.8 Registro v2 con llave de datos envuelta por la maestra y por la respuesta', r.version === 2 && r.llaveMaestra?.datos && r.recuperacion?.tipo === 'respuesta' && r.recuperacion?.datos);
ok('1.9 La pregunta se guarda visible', r.recuperacion.pregunta === PREGUNTA, r.recuperacion.pregunta);
ok('1.10 Argon2id de la respuesta: 128 MB y 4 iteraciones, más pesado que la maestra', r.recuperacion.kdf.memoriaKiB === 131072 && r.recuperacion.kdf.iteraciones === 4 && r.recuperacion.kdf.memoriaKiB > r.kdf.memoriaKiB, JSON.stringify(r.recuperacion.kdf));
ok('1.11 La respuesta tiene su propia sal e IV', r.recuperacion.sal !== r.sal && r.recuperacion.iv !== r.llaveMaestra.iv);
let alm = (await todoAlmacenado()).toLowerCase();
const visibles = [...SECRETOS, ...RESP_LEGIBLES].filter((x) => alm.includes(x.toLowerCase()));
ok('1.12 Nada legible: ni maestra, ni respuesta (en ninguna grafía), ni entradas, en IndexedDB/localStorage/sessionStorage', visibles.length === 0, visibles.join(',') || 'limpio');
ok('1.13 Los almacenes solo contienen el registro cifrado (la pregunta es lo único legible)', alm.includes(PREGUNTA.toLowerCase()) && !alm.includes('"respuesta":') && !alm.includes('"llave"'));

// ═══ 2. «Olvidé mi contraseña» ═══
await bloquear();
for (let i = 1; i <= 2; i++) {
  await page.locator('input[type=password]').fill('incorrecta ' + i);
  await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
  await esperar('No se pudo desbloquear.');
}
await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
await page.getByTestId('pregunta-recuperacion').waitFor();
ok('2.1 «Olvidé mi contraseña» muestra la pregunta', (await page.getByTestId('pregunta-recuperacion').innerText()).trim() === PREGUNTA);
const campo = page.getByLabel('Tu respuesta');
const verificar = page.getByRole('button', { name: /Verificar|Verificando/ });
await campo.fill('Maria Jose Lopez');
await verificar.click();
await esperar('No se pudo verificar la respuesta.');
await esperar('Espera');
ok('2.2 Respuesta incorrecta: mensaje genérico', (await page.locator('.error').innerText()).trim() === 'No se pudo verificar la respuesta.');
ok('2.3 Misma espera que la maestra (2 fallos de maestra + 1 de respuesta activan la espera)', /Espera \d+ s/.test(await texto()), (await texto()).match(/Espera \d+ s/)?.[0]);
ok('2.4 Durante la espera el botón está deshabilitado', await verificar.isDisabled());
await campo.fill('maria jose perez');
ok('2.5 …y no deja intentar la respuesta correcta hasta que pase la espera', await verificar.isDisabled());
await esperarFinEspera();
await verificar.click();
await esperar('Crea una contraseña maestra nueva', 40000);
ok('2.6 Respuesta correcta sin acentos ni mayúsculas ("maria jose perez"): pide maestra nueva', true);
ok('2.7 No entra a la bóveda sin crear la maestra nueva', (await page.getByLabel('Buscar por nombre').count()) === 0);
const p1 = page.locator('input[type=password]').nth(0), p2 = page.locator('input[type=password]').nth(1);
const guardarNueva = page.getByRole('button', { name: 'Guardar y entrar' });
await p1.fill('corta'); await p2.fill('corta'); await guardarNueva.click();
ok('2.8 Rechaza una maestra nueva corta', (await texto()).includes('al menos 10'));
await p1.fill(NUEVA); await p2.fill('otra distinta 12345'); await guardarNueva.click();
ok('2.9 Rechaza si no coinciden', (await texto()).includes('no coinciden'));
const antes = await registro();
await p2.fill(NUEVA); await guardarNueva.click();
await page.getByLabel('Buscar por nombre').waitFor();
ok('2.10 Con maestra nueva válida entra, con las entradas intactas', (await page.locator('.fila .nombre').allInnerTexts()).includes(ENTRADA.nombre));
r = await registro();
ok('2.11 Cambió la sal y la envoltura de la maestra; la recuperación se conserva', r.sal !== antes.sal && r.llaveMaestra.datos !== antes.llaveMaestra.datos && JSON.stringify(r.recuperacion) === JSON.stringify(antes.recuperacion));
await bloquear();
await page.locator('input[type=password]').fill(MAESTRA);
await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
await esperar('No se pudo desbloquear.');
ok('2.12 La maestra vieja ya no abre la bóveda', (await page.getByLabel('Buscar por nombre').count()) === 0);
await page.reload();
await esperar('Desbloquear');
await desbloquear(NUEVA);
ok('2.13 Tras recargar, la maestra nueva abre la bóveda', (await page.locator('.fila .nombre').allInnerTexts()).includes(ENTRADA.nombre));
// segunda recuperación con la grafía original (mayúsculas, acentos y espacios de más)
await bloquear();
await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
await page.getByLabel('Tu respuesta').fill('  MARÍA   JOSÉ PÉREZ ');
await page.getByRole('button', { name: 'Verificar' }).click();
await esperar('Crea una contraseña maestra nueva', 40000);
ok('2.14 También vale "  MARÍA   JOSÉ PÉREZ " (mayúsculas, acentos y espacios de más)', true);
await page.getByRole('button', { name: 'Cancelar' }).click();
await esperar('Desbloquear');
ok('2.15 Cancelar vuelve al desbloqueo sin tocar el registro', JSON.stringify((await registro()).recuperacion) === JSON.stringify(r.recuperacion));
await desbloquear(NUEVA);

// ═══ 3. Cambiar pregunta y respuesta en Ajustes ═══
await page.getByRole('button', { name: /Ajustes/ }).click();
ok('3.1 Ajustes muestra la pregunta actual', (await page.getByTestId('estado-recuperacion').innerText()).includes(PREGUNTA));
await page.getByRole('button', { name: 'Cambiar pregunta y respuesta' }).click();
const P2 = 'Calle donde crecí de niño';
await campos(page, P2, 'Avenida Los Olivos', 'Avenida Los Olivos');
await page.getByLabel('Contraseña maestra (para confirmar)').fill('maestra equivocada 1');
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
await esperar('No se pudo verificar la contraseña maestra.');
ok('3.2 Con maestra incorrecta no cambia nada', JSON.stringify((await registro()).recuperacion) === JSON.stringify(r.recuperacion));
await campos(page, P2, 'Avenida', 'Avenida');
await page.getByLabel('Contraseña maestra (para confirmar)').fill(NUEVA);
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
ok('3.3 Las mismas reglas de respuesta al cambiarla', (await texto()).includes('al menos 2 palabras'));
await campos(page, P2, 'Avenida Los Olivos', 'avenida  los olivos');
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
await page.getByTestId('estado-recuperacion').waitFor({ timeout: 40000 }).catch(() => {});
await page.getByLabel('Buscar por nombre').waitFor();
const r3 = await registro();
ok('3.4 Guardado: pregunta nueva visible, sal nueva y envoltura nueva', r3.recuperacion.pregunta === P2 && r3.recuperacion.sal !== r.recuperacion.sal && r3.recuperacion.datos !== r.recuperacion.datos);
ok('3.5 Las entradas siguen intactas', (await page.locator('.fila .nombre').allInnerTexts()).includes(ENTRADA.nombre));
await bloquear();
await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
ok('3.6 «Olvidé mi contraseña» muestra la pregunta nueva', (await page.getByTestId('pregunta-recuperacion').innerText()).trim() === P2);
await page.getByLabel('Tu respuesta').fill('María José Pérez');
await page.getByRole('button', { name: 'Verificar' }).click();
await esperar('No se pudo verificar la respuesta.');
ok('3.7 La respuesta anterior quedó anulada', (await page.getByText('Crea una contraseña maestra nueva').count()) === 0);
await page.getByLabel('Tu respuesta').fill('AVENIDA los   Olivos');
await esperarFinEspera();
await page.getByRole('button', { name: 'Verificar' }).click();
await esperar('Crea una contraseña maestra nueva', 40000);
ok('3.8 La respuesta nueva funciona', true);
await page.getByRole('button', { name: 'Cancelar' }).click();
await esperar('Desbloquear');
await desbloquear(NUEVA);
alm = (await todoAlmacenado()).toLowerCase();
const vis2 = [...SECRETOS, ...RESP_LEGIBLES].filter((x) => alm.includes(x.toLowerCase()));
ok('3.9 Tras los cambios sigue sin quedar nada legible (salvo la pregunta)', vis2.length === 0 && alm.includes(P2.toLowerCase()), vis2.join(',') || 'limpio');
ok('3.10 Con pregunta configurada no hay avisos de recuperación pendiente', (await page.getByTestId('aviso-sin-recuperacion').count()) === 0);

// ═══ 4. Migración desde 0.6.0 (bóveda con clave aleatoria) ═══
const MAESTRA_V6 = 'maestra de la seis 1234';
const CLAVE_V6 = 'A1B2C3D4E5F60718293A4B5C6D7E8F90';
const ENT = [
  { id: 'a1', nombre: 'Correo Viejo', usuario: 'viejo@ejemplo.com', contrasena: 'Vieja-Contr4sena!', url: 'https://ejemplo.com', notas: 'nota vieja', categoria: 'Correo', creada: 1, modificada: 1 },
  { id: 'a2', nombre: 'Banco Viejo', usuario: 'banco@ejemplo.com', contrasena: 'Otra-Vieja-9!', url: '', notas: '', categoria: 'Bancos', creada: 2, modificada: 2 },
];
const b64 = (u) => Buffer.from(u).toString('base64');
const enc = (t) => new TextEncoder().encode(t);
const kdf = { memoriaKiB: 65536, iteraciones: 3, paralelismo: 1 };
const kekDe = async (pw, sal) => crypto.subtle.importKey('raw', await argon2id({ password: pw, salt: sal, parallelism: 1, iterations: 3, memorySize: 65536, hashLength: 32, outputType: 'binary' }), 'AES-GCM', false, ['encrypt']);
async function envolver(kek, crudo, aad) { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv: b64(iv), datos: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc(aad) }, kek, crudo))) }; }
const crudo = crypto.getRandomValues(new Uint8Array(32));
const salM = crypto.getRandomValues(new Uint8Array(16)), salR = crypto.getRandomValues(new Uint8Array(16));
const llaveDatos = await crypto.subtle.importKey('raw', crudo, 'AES-GCM', false, ['encrypt']);
const ivB = crypto.getRandomValues(new Uint8Array(12));
const registro060 = {
  version: 2, kdf, sal: b64(salM),
  llaveMaestra: await envolver(await kekDe(MAESTRA_V6, salM), crudo, 'gestor-contrasenas/llave-datos/maestra/v2'),
  recuperacion: { kdf, sal: b64(salR), ...(await envolver(await kekDe(CLAVE_V6, salR), crudo, 'gestor-contrasenas/llave-datos/recuperacion/v2')) },
  iv: b64(ivB), datos: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivB }, llaveDatos, enc(JSON.stringify({ version: 1, entradas: ENT }))))),
};
const ctx2 = await browser.newContext();
const page2 = await ctx2.newPage();
page2.on('pageerror', (e) => errores.push(e.message));
page2.on('console', (m) => m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));
await page2.goto(url);
await page2.getByText('Crea tu contraseña maestra').waitFor();
await page2.evaluate((reg) => new Promise((res, rej) => {
  const q = indexedDB.open('gestor-contrasenas', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('kv');
  q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(reg, 'boveda'); t.oncomplete = () => { q.result.close(); res(); }; t.onerror = () => rej(t.error); };
}), registro060);
await page2.reload();
await page2.getByText('Desbloquear').first().waitFor();
const reg2 = () => page2.evaluate(() => new Promise((res) => { const q = indexedDB.open('gestor-contrasenas'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('boveda'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }));
ok('4.1 Se reconoce una bóveda de la 0.6.0 (clave aleatoria, sin pregunta)', (await reg2()).recuperacion.tipo === undefined);
await page2.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
ok('4.2 Antes de migrar, «Olvidé» sigue pidiendo la clave aleatoria', await page2.getByLabel('Clave de recuperación').isVisible());
await page2.getByLabel('Clave de recuperación').fill('0000-1111-2222-3333-4444-5555-6666-7777');
await page2.getByRole('button', { name: 'Verificar' }).click();
await page2.getByText('No se pudo verificar la clave.').waitFor();
ok('4.3 …con mensaje genérico si es incorrecta', true);
await page2.getByRole('button', { name: /Volver/ }).click();
await page2.locator('input[type=password]').fill(MAESTRA_V6);
await page2.getByRole('button', { name: 'Desbloquear', exact: true }).click();
await page2.getByTestId('aviso-migracion').waitFor({ timeout: 40000 });
ok('4.4 Al desbloquear pide configurar la pregunta y avisa que la clave aleatoria dejará de servir', /dejará de servir/.test(await page2.getByTestId('aviso-migracion').innerText()));
ok('4.5 Hasta confirmar, la clave aleatoria sigue guardada y vigente', JSON.stringify((await reg2()).recuperacion) === JSON.stringify(registro060.recuperacion));
await page2.getByRole('button', { name: 'Ahora no' }).click();
await page2.getByLabel('Buscar por nombre').waitFor();
const nombres = await page2.locator('.fila .nombre').allInnerTexts();
ok('4.6 «Ahora no»: entra con las 2 entradas intactas y queda un aviso', nombres.length === 2 && (await page2.getByTestId('aviso-sin-recuperacion').isVisible()), nombres.join(', '));
ok('4.7 Sin confirmar, el registro no cambió', JSON.stringify((await reg2()).recuperacion) === JSON.stringify(registro060.recuperacion));
await page2.getByRole('button', { name: 'Configurar ahora' }).click();
await campos(page2, 'Mi primera mascota de la infancia', 'Capitán Tormenta', 'Capitán Tormenta');
await page2.getByLabel('Contraseña maestra (para confirmar)').fill('incorrecta 12345');
await page2.getByRole('button', { name: 'Guardar y anular la clave anterior' }).click();
await page2.getByText('No se pudo verificar la contraseña maestra.').waitFor();
ok('4.8 Con maestra incorrecta no se quita la clave aleatoria', JSON.stringify((await reg2()).recuperacion) === JSON.stringify(registro060.recuperacion));
await page2.getByLabel('Contraseña maestra (para confirmar)').fill(MAESTRA_V6);
await page2.getByRole('button', { name: 'Guardar y anular la clave anterior' }).click();
await page2.getByLabel('Buscar por nombre').waitFor({ timeout: 40000 });
await page2.waitForTimeout(300);
const m = await reg2();
ok('4.9 Tras confirmar: recuperación por respuesta, con la pregunta visible', m.recuperacion.tipo === 'respuesta' && m.recuperacion.pregunta === 'Mi primera mascota de la infancia');
ok('4.10 La clave aleatoria se quitó: ya no está su envoltura en el registro', !JSON.stringify(m).includes(registro060.recuperacion.datos) && !JSON.stringify(m).includes(registro060.recuperacion.sal));
const nombres2 = await page2.locator('.fila .nombre').allInnerTexts();
ok('4.11 Sin perder datos y sin aviso pendiente', nombres2.length === 2 && (await page2.getByTestId('aviso-sin-recuperacion').count()) === 0);
const alm2 = JSON.stringify(m).toLowerCase();
ok('4.12 Nada legible tras migrar (maestra, respuesta, contraseñas viejas)', ['capitan tormenta', 'capitán', MAESTRA_V6, 'vieja-contr4sena', CLAVE_V6.toLowerCase()].every((x) => !alm2.includes(x.toLowerCase())));
await page2.getByRole('button', { name: /Bloquear/ }).click();
await page2.getByText('Desbloquear').first().waitFor();
await page2.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
ok('4.13 «Olvidé» ahora muestra la pregunta nueva', (await page2.getByTestId('pregunta-recuperacion').innerText()).trim() === 'Mi primera mascota de la infancia');
await page2.getByLabel('Tu respuesta').fill('CAPITAN   tormenta');
await page2.getByRole('button', { name: 'Verificar' }).click();
await page2.getByText('Crea una contraseña maestra nueva').waitFor({ timeout: 40000 });
await page2.locator('input[type=password]').nth(0).fill('maestra tras migrar 99');
await page2.locator('input[type=password]').nth(1).fill('maestra tras migrar 99');
await page2.getByRole('button', { name: 'Guardar y entrar' }).click();
await page2.getByLabel('Buscar por nombre').waitFor();
ok('4.14 La bóveda migrada se recupera con su respuesta y conserva las 2 entradas', (await page2.locator('.fila .nombre').allInnerTexts()).length === 2);

// ═══ 5. Sin errores ═══
const reales = errores.filter((e) => !/Failed to load resource.*(404|net::)/.test(e));
ok('5.1 Sin errores en la consola ni excepciones', reales.length === 0, reales.join(' | '));

await browser.close();
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas pasan`);
process.exit(fallos ? 1 : 0);
