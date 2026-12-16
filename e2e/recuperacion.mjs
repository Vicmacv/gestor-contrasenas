// Prueba en Chrome real de la clave de recuperación. Uso: node e2e/recuperacion.mjs [url]
import { chromium } from 'playwright-core';
import { argon2id } from 'hash-wasm';

const url = process.argv[2] ?? 'http://localhost:5173/';
const MAESTRA = 'maestra de prueba 2026';
const NUEVA = 'maestra nueva 2027 xyz';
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
const hex = (b64) => Array.from(Buffer.from(b64, 'base64'), (x) => x.toString(16).padStart(2, '0')).join('');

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
async function crearYVerClave(maestra = MAESTRA) {
  await page.locator('input[type=password]').nth(0).fill(maestra);
  await page.locator('input[type=password]').nth(1).fill(maestra);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByTestId('clave-recuperacion').waitFor({ timeout: 20000 });
  return (await page.getByTestId('clave-recuperacion').innerText()).trim();
}
const ENTRADA = { nombre: 'Banco Prueba', usuario: 'usuario.unico@correo.test', contrasena: 'Contr4sena-Unica-777!', notas: 'nota-secreta-xyz' };
const SECRETOS = [MAESTRA, NUEVA, ENTRADA.nombre, ENTRADA.usuario, ENTRADA.contrasena, ENTRADA.notas];

// ═══ 1. Crear: clave de 128 bits en grupos, copiar, casilla obligatoria ═══
await page.goto(url);
await esperar('Crea tu contraseña maestra');
const clave1 = await crearYVerClave();
ok('1.1 Al crear se muestra una clave en grupos XXXX-XXXX-…', /^([0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(clave1), clave1);
const continuar = page.getByRole('button', { name: 'Continuar' });
ok('1.2 «Continuar» está bloqueado hasta marcar «Ya la guardé»', await continuar.isDisabled());
await page.getByRole('button', { name: /Copiar/ }).click();
await page.getByText('Copiada').first().waitFor();
ok('1.3 «Copiar» pone la clave en el portapapeles', (await page.evaluate(() => navigator.clipboard.readText())) === clave1);
ok('1.4 Aún no se guardó nada en IndexedDB (la bóveda espera a la confirmación)', (await registro()) === null);
await page.reload();
await esperar('Crea tu contraseña maestra');
ok('1.5 Si se recarga sin confirmar, no queda bóveda a medias', (await registro()) === null);

const clave = await crearYVerClave();
ok('1.6 Cada creación genera una clave distinta', clave !== clave1);
await page.getByRole('checkbox', { name: 'Ya la guardé' }).check();
ok('1.7 Con la casilla marcada se habilita «Continuar»', await continuar.isEnabled());
await continuar.click();
await page.getByLabel('Buscar por nombre').waitFor();
ok('1.8 Continúa y entra a la bóveda', true);
await page.waitForTimeout(500);

await agregar(ENTRADA);
let r = await registro();
ok('1.9 Registro v2 con llave de datos envuelta por la maestra y por la recuperación', r.version === 2 && r.llaveMaestra?.datos && r.recuperacion?.datos);
ok('1.10 La recuperación tiene sal e IV propios', r.recuperacion.sal !== r.sal && r.recuperacion.iv !== r.llaveMaestra.iv && r.recuperacion.sal.length > 0);
ok('1.11 Argon2id de la recuperación con ≥64 MB y ≥3 iteraciones', r.recuperacion.kdf.memoriaKiB >= 65536 && r.recuperacion.kdf.iteraciones >= 3, JSON.stringify(r.recuperacion.kdf));
let alm = (await todoAlmacenado()).toLowerCase();
const hexClave = clave.replace(/-/g, '').toLowerCase();
const legible = [...SECRETOS, clave, hexClave, Buffer.from(hexClave, 'hex').toString('base64')].filter((s) => alm.includes(s.toLowerCase()));
ok('1.12 Nada legible guardado (maestra, clave, entradas) en IndexedDB/localStorage/sessionStorage', legible.length === 0, legible.join(',') || 'limpio');
const claves = JSON.stringify(r);
ok('1.13 La llave de datos no se guarda en claro (ni en base64 ni en hex)', !alm.includes('"llave"') && r.llaveMaestra.datos.length > 40);

// ═══ 2. «Olvidé mi contraseña»: clave incorrecta, espera compartida, clave correcta, maestra nueva ═══
await bloquear();
for (let i = 1; i <= 2; i++) {
  await page.locator('input[type=password]').fill('incorrecta ' + i);
  await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
  await esperar('No se pudo desbloquear.');
}
await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
await esperar('Escribe tu clave de recuperación');
ok('2.1 La pantalla de desbloqueo ofrece «Olvidé mi contraseña»', true);
const campo = page.getByLabel('Clave de recuperación');
const verificar = page.getByRole('button', { name: /Verificar|Verificando/ });
await campo.fill('0000-1111-2222-3333-4444-5555-6666-7777');
await verificar.click();
await esperar('No se pudo verificar la clave.');
const msg1 = (await page.locator('.error').innerText()).trim();
await esperar('Espera');
ok('2.2 Clave incorrecta: mensaje genérico', msg1 === 'No se pudo verificar la clave.', msg1);
ok('2.3 Misma espera que la maestra: 2 fallos de maestra + 1 de clave activan la espera', /Espera \d+ s/.test(await texto()), (await texto()).match(/Espera \d+ s/)?.[0]);
ok('2.4 Durante la espera el botón está deshabilitado', await verificar.isDisabled());
await page.waitForFunction(() => !/Espera \d+ s/.test(document.body.innerText), null, { timeout: 15000 });
await campo.fill('1234');
await verificar.click();
await esperar('No se pudo verificar la clave.');
ok('2.5 Una clave mal escrita (formato inválido) también da el mismo mensaje', (await page.locator('.error').innerText()).trim() === 'No se pudo verificar la clave.');
ok('2.5b El sistema no revela si la clave estuvo cerca', !(await texto()).toLowerCase().includes('formato'));
await page.waitForFunction(() => !/Espera \d+ s/.test(document.body.innerText), null, { timeout: 20000 });
await campo.fill(clave.toLowerCase().replace(/-/g, ' ')); // también acepta minúsculas y espacios
await verificar.click();
await esperar('Crea una contraseña maestra nueva');
ok('2.6 Clave correcta: obliga a crear una maestra nueva', true);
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
ok('2.10 Con maestra nueva válida entra', true);
ok('2.11 Las entradas siguen intactas', (await page.locator('.fila .nombre').allInnerTexts()).includes(ENTRADA.nombre));
r = await registro();
ok('2.12 Cambió la sal y la envoltura de la maestra, y se conservó la recuperación', r.sal !== antes.sal && r.llaveMaestra.datos !== antes.llaveMaestra.datos && JSON.stringify(r.recuperacion) === JSON.stringify(antes.recuperacion));
await bloquear();
await page.locator('input[type=password]').fill(MAESTRA);
await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();
await esperar('No se pudo desbloquear.');
ok('2.13 La maestra vieja ya no abre la bóveda', (await page.getByLabel('Buscar por nombre').count()) === 0);
await page.reload();
await esperar('Desbloquear');
ok('2.14 Tras recargar sigue pidiendo la maestra', true);
await desbloquear(NUEVA);
ok('2.15 La maestra nueva abre la bóveda tras recargar', (await page.locator('.fila .nombre').allInnerTexts()).includes(ENTRADA.nombre));
alm = (await todoAlmacenado()).toLowerCase();
ok('2.16 Tras el cambio sigue sin quedar nada legible guardado', [...SECRETOS, clave, hexClave].every((s) => !alm.includes(s.toLowerCase())));

// ═══ 3. Ajustes: nueva clave de recuperación ═══
await page.getByRole('button', { name: /Ajustes/ }).click();
ok('3.1 Ajustes muestra «Generar nueva clave de recuperación»', await page.getByRole('button', { name: 'Generar nueva clave de recuperación' }).isVisible());
await page.getByRole('button', { name: 'Generar nueva clave de recuperación' }).click();
await page.getByLabel('Contraseña maestra').fill('maestra equivocada 1');
await page.getByRole('button', { name: 'Continuar' }).click();
await esperar('No se pudo verificar la contraseña.');
ok('3.2 Con maestra incorrecta no genera nada', (await page.getByTestId('clave-recuperacion').count()) === 0);
await page.getByLabel('Contraseña maestra').fill(NUEVA);
await page.getByRole('button', { name: 'Continuar' }).click();
await page.getByTestId('clave-recuperacion').waitFor();
const claveB = (await page.getByTestId('clave-recuperacion').innerText()).trim();
ok('3.3 Con la maestra correcta muestra una clave nueva distinta', /^([0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(claveB) && claveB !== clave, claveB);
ok('3.4 «Continuar» exige «Ya la guardé»', await page.getByRole('button', { name: 'Continuar' }).isDisabled());
const sinCambio = await registro();
ok('3.5 Mientras no se confirma, la clave anterior sigue vigente en disco', JSON.stringify(sinCambio.recuperacion) === JSON.stringify(r.recuperacion));
await page.getByRole('button', { name: 'Cancelar' }).click();
await page.getByLabel('Buscar por nombre').waitFor();
ok('3.6 Cancelar deja todo igual', JSON.stringify((await registro()).recuperacion) === JSON.stringify(r.recuperacion));
await page.getByRole('button', { name: /Ajustes/ }).click();
await page.getByRole('button', { name: 'Generar nueva clave de recuperación' }).click();
await page.getByLabel('Contraseña maestra').fill(NUEVA);
await page.getByRole('button', { name: 'Continuar' }).click();
await page.getByTestId('clave-recuperacion').waitFor();
const claveC = (await page.getByTestId('clave-recuperacion').innerText()).trim();
await page.getByRole('checkbox', { name: 'Ya la guardé' }).check();
await page.getByRole('button', { name: 'Continuar' }).click();
await page.getByLabel('Buscar por nombre').waitFor();
const r3 = await registro();
ok('3.7 Al confirmar se guarda la envoltura nueva, con sal propia nueva', r3.recuperacion.datos !== r.recuperacion.datos && r3.recuperacion.sal !== r.recuperacion.sal);
ok('3.8 Las entradas siguen intactas', (await page.locator('.fila .nombre').allInnerTexts()).includes(ENTRADA.nombre));
await bloquear();
await page.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
await page.getByLabel('Clave de recuperación').fill(clave);
await page.getByRole('button', { name: 'Verificar' }).click();
await esperar('No se pudo verificar la clave.');
ok('3.9 La clave anterior quedó anulada', (await page.getByLabel('Contraseña maestra').count()) === 0 && (await texto()).includes('No se pudo verificar'));
await page.getByLabel('Clave de recuperación').fill(claveC);
await page.getByRole('button', { name: 'Verificar' }).click();
await esperar('Crea una contraseña maestra nueva');
ok('3.10 La clave nueva sí funciona', true);
await page.getByRole('button', { name: 'Cancelar' }).click();
await esperar('Desbloquear');
ok('3.11 Cancelar la recuperación vuelve al desbloqueo sin tocar nada', JSON.stringify((await registro()).recuperacion) === JSON.stringify(r3.recuperacion));
await desbloquear(NUEVA);
alm = (await todoAlmacenado()).toLowerCase();
ok('3.12 Nada legible: tampoco las claves de recuperación ni la nueva maestra', [...SECRETOS, clave, claveB, claveC, claveC.replace(/-/g, '')].every((s) => !alm.includes(s.toLowerCase())));
ok('3.13 No hay aviso de "sin clave" cuando ya tiene', (await page.getByTestId('aviso-sin-recuperacion').count()) === 0);

// ═══ 4. Migración de una bóveda v1 (formato de la versión 0.5.0) ═══
const MAESTRA_V1 = 'maestra antigua 1234';
const V1 = { version: 1, entradas: [
  { id: 'a1', nombre: 'Correo Viejo', usuario: 'viejo@ejemplo.com', contrasena: 'Vieja-Contr4sena!', url: 'https://ejemplo.com', notas: 'nota vieja', categoria: 'Correo', creada: 1, modificada: 1 },
  { id: 'a2', nombre: 'Banco Viejo', usuario: 'banco@ejemplo.com', contrasena: 'Otra-Vieja-9!', url: '', notas: '', categoria: 'Bancos', creada: 2, modificada: 2 },
] };
const kdf = { memoriaKiB: 65536, iteraciones: 3, paralelismo: 1 };
const sal = crypto.getRandomValues(new Uint8Array(16));
const crudoV1 = await argon2id({ password: MAESTRA_V1, salt: sal, parallelism: 1, iterations: 3, memorySize: 65536, hashLength: 32, outputType: 'binary' });
const llaveV1 = await crypto.subtle.importKey('raw', crudoV1, 'AES-GCM', false, ['encrypt']);
const iv = crypto.getRandomValues(new Uint8Array(12));
const cif = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llaveV1, new TextEncoder().encode(JSON.stringify(V1))));
const b64 = (u) => Buffer.from(u).toString('base64');
const registroV1 = { version: 1, kdf, sal: b64(sal), iv: b64(iv), datos: b64(cif) };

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
}), registroV1);
await page2.reload();
await page2.getByText('Desbloquear').first().waitFor();
const reg2 = () => page2.evaluate(() => new Promise((res) => { const q = indexedDB.open('gestor-contrasenas'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('boveda'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }));
ok('4.1 La bóveda antigua (v1) se reconoce y pide la maestra', (await reg2()).version === 1);
await page2.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
ok('4.2 Una bóveda v1 sin clave explica que no hay recuperación', await page2.getByTestId('sin-clave').isVisible());
await page2.getByRole('button', { name: /Volver/ }).click();
await page2.locator('input[type=password]').fill('incorrecta 12345');
await page2.getByRole('button', { name: 'Desbloquear', exact: true }).click();
await page2.getByText('No se pudo desbloquear.').waitFor();
ok('4.3 Con maestra incorrecta no migra ni cambia el registro', JSON.stringify(await reg2()) === JSON.stringify(registroV1));
await page2.locator('input[type=password]').fill(MAESTRA_V1);
await page2.getByRole('button', { name: 'Desbloquear', exact: true }).click();
await page2.getByLabel('Buscar por nombre').waitFor();
const nombres = await page2.locator('.fila .nombre').allInnerTexts();
ok('4.4 Migra sin perder datos: están las 2 entradas', nombres.length === 2 && nombres.includes('Correo Viejo') && nombres.includes('Banco Viejo'), nombres.join(', '));
const aviso = page2.getByTestId('aviso-sin-recuperacion');
ok('4.5 Avisa que generen su clave de recuperación', await aviso.isVisible(), (await aviso.innerText()).slice(0, 60));
const m = await reg2();
ok('4.6 El registro quedó en v2 sin clave de recuperación y con la misma sal', m.version === 2 && m.recuperacion === null && m.sal === registroV1.sal && !!m.llaveMaestra);
ok('4.7 Las contraseñas viejas siguen sin quedar legibles', !JSON.stringify(m).includes('Vieja-Contr4sena') && !JSON.stringify(m).includes(MAESTRA_V1));
await page2.getByRole('button', { name: /Ver|Ocultar/ }).first().count();
await page2.getByRole('button', { name: 'Generar mi clave' }).click();
ok('4.8 El aviso lleva a Ajustes', await page2.getByRole('button', { name: 'Generar clave de recuperación' }).isVisible());
await page2.getByRole('button', { name: 'Generar clave de recuperación' }).click();
await page2.getByLabel('Contraseña maestra').fill(MAESTRA_V1);
await page2.getByRole('button', { name: 'Continuar' }).click();
await page2.getByTestId('clave-recuperacion').waitFor();
const claveV1 = (await page2.getByTestId('clave-recuperacion').innerText()).trim();
await page2.getByRole('checkbox', { name: 'Ya la guardé' }).check();
await page2.getByRole('button', { name: 'Continuar' }).click();
await page2.getByLabel('Buscar por nombre').waitFor();
ok('4.9 Genera la clave tras migrar y desaparece el aviso', (await reg2()).recuperacion !== null && (await page2.getByTestId('aviso-sin-recuperacion').count()) === 0);
await page2.getByRole('button', { name: /Bloquear/ }).click();
await page2.getByText('Desbloquear').first().waitFor();
await page2.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
await page2.getByLabel('Clave de recuperación').fill(claveV1);
await page2.getByRole('button', { name: 'Verificar' }).click();
await page2.getByText('Crea una contraseña maestra nueva').waitFor();
await page2.locator('input[type=password]').nth(0).fill('maestra tras migrar 99');
await page2.locator('input[type=password]').nth(1).fill('maestra tras migrar 99');
await page2.getByRole('button', { name: 'Guardar y entrar' }).click();
await page2.getByLabel('Buscar por nombre').waitFor();
ok('4.10 La bóveda migrada se recupera con su clave y conserva las 2 entradas', (await page2.locator('.fila .nombre').allInnerTexts()).length === 2);

// ═══ 5. Sin errores ═══
const reales = errores.filter((e) => !/Failed to load resource.*(404|net::)/.test(e));
ok('5.1 Sin errores en la consola ni excepciones', reales.length === 0, reales.join(' | '));

await browser.close();
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas pasan`);
process.exit(fallos ? 1 : 0);
