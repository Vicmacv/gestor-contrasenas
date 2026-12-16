// Etapa 4 en Chrome real (sin pantalla): bloqueo automático y respaldo cifrado.
// Uso: node e2e/etapa4.mjs [url]
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const url = process.argv[2] ?? 'http://localhost:5173/';
const MAESTRA = 'maestra de prueba 2026';
const MARCA = 'Marca-Heap-Zq7!';
const PWB = 'respaldo secreto 2026';
const resultados = [];
const ok = (n, c, d = '') => { resultados.push(!!c); console.log(`${c ? 'PASA ' : 'FALLA'}  ${n}${d ? '  -> ' + d : ''}`); };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errores = [];

const ENTRADAS = [
  { nombre: 'Instagram', usuario: 'ana_ig', contrasena: 'Clave-IG-111', url: 'https://instagram.com', categoria: 'Redes', notas: 'nota con ñandú ✓' },
  { nombre: 'Banco Azul', usuario: 'ana@correo.com', contrasena: MARCA, url: '', categoria: 'Bancos', notas: 'Token en el cajón' },
  { nombre: 'Café Central', usuario: 'ana', contrasena: 'Clave-Cafe-333', url: '', categoria: 'Compras', notas: '' },
];

async function nueva({ reloj = false, maestra = MAESTRA } = {}) {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));
  if (reloj) await page.clock.install({ time: Date.now() });
  await page.goto(url);
  await page.getByText('Crea tu contraseña maestra').waitFor();
  await page.locator('input[type=password]').nth(0).fill(maestra);
  await page.locator('input[type=password]').nth(1).fill(maestra);
  await page.getByRole('checkbox').check();
  await page.getByLabel('Tu pregunta personal').fill('Nombre completo de mi segunda nieta');
  await page.getByLabel('Respuesta', { exact: true }).fill('María José Pérez');
  await page.getByLabel('Repite la respuesta').fill('María José Pérez');
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
  return { ctx, page };
}
const texto = (page) => page.locator('body').innerText();
const filas = (page) => page.locator('.fila .nombre').allInnerTexts();
const bloqueada = async (page) => (await texto(page)).includes('Desbloquear') && (await page.getByLabel('Buscar por nombre').count()) === 0;
async function esperarBloqueo(page, ms = 8000) {
  for (let t = 0; t < ms; t += 200) { if (await bloqueada(page)) return true; await dormir(200); }
  return false;
}
async function agregar(page, e) {
  await page.getByRole('button', { name: /Nueva/ }).click();
  await page.getByLabel('Nombre de la app o sitio').fill(e.nombre);
  await page.getByLabel('Usuario o correo').fill(e.usuario);
  await page.locator('#f-contrasena').fill(e.contrasena);
  await page.getByLabel('URL').fill(e.url);
  await page.getByLabel('Categoría').selectOption(e.categoria);
  await page.getByLabel('Notas').fill(e.notas);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: '← Volver' }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
}
async function desbloquear(page, maestra = MAESTRA) {
  await page.getByText('Desbloquear').first().waitFor();
  await page.locator('input[type=password]').fill(maestra);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.getByLabel('Buscar por nombre').waitFor({ timeout: 15000 });
}
const abrirAjustes = async (page) => { await page.getByRole('button', { name: /Ajustes/ }).click(); await page.getByRole('heading', { name: 'Ajustes' }).waitFor(); };
const cerrarAjustes = async (page) => { await page.getByRole('button', { name: '← Volver' }).click(); await page.getByLabel('Buscar por nombre').waitFor(); };
const portapapeles = (page) => page.evaluate(() => navigator.clipboard.readText());
async function copiarContrasena(page, nombre) {
  await page.getByRole('button', { name: new RegExp(nombre) }).click();
  await page.getByRole('button', { name: 'Copiar', exact: true }).click();
  await page.getByTestId('aviso-portapapeles').waitFor();
  await page.getByRole('button', { name: '← Volver' }).click();
}
const registro = (page) => page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('gestor-contrasenas'); r.onsuccess = () => res(r.result); });
  return new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('boveda'); r.onsuccess = () => res(r.result); });
});

// Inspección del montón de JavaScript con el depurador de Chrome (CDP)
async function monton(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const contar = async (protoExpr, filtro) => {
    const { result: proto } = await cdp.send('Runtime.evaluate', { expression: protoExpr });
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.objectId });
    const r = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: filtro, returnByValue: true });
    await cdp.send('Runtime.releaseObject', { objectId: objects.objectId });
    await cdp.send('Runtime.releaseObject', { objectId: proto.objectId });
    return r.result.value;
  };
  const llaves = await contar('CryptoKey.prototype', 'function(){return this.length}');
  const entradas = await contar('Object.prototype',
    `function(){let n=0;for(const o of this){try{if(o&&o.contrasena===${JSON.stringify(MARCA)})n++}catch(e){}}return n}`);
  await cdp.detach();
  return { llaves, entradas };
}

async function seccion(titulo, fn) {
  console.log(`\n── ${titulo} ──`);
  try { await fn(); } catch (e) { ok(`${titulo}: la prueba se interrumpió`, false, String(e.message).split('\n')[0]); }
}

// ═════════ 1. BLOQUEO AUTOMÁTICO ═════════
await seccion('1a. Bloqueo por inactividad (reloj controlado, valor por defecto)', async () => {
  const { ctx, page } = await nueva({ reloj: true });
  await agregar(page, ENTRADAS[1]);
  await abrirAjustes(page);
  ok('El valor por defecto es 5 minutos', (await page.getByLabel('Bloquear tras').inputValue()) === '5');
  await cerrarAjustes(page);

  await page.clock.fastForward(4 * 60_000 + 50_000);
  await dormir(1500);
  ok('A los 4:50 sin actividad sigue desbloqueada', !(await bloqueada(page)));
  await page.mouse.move(120, 120); // actividad
  await page.clock.fastForward(4 * 60_000);
  await dormir(1500);
  ok('Tras actividad, 4:00 más NO bloquea (la cuenta se reinicia)', !(await bloqueada(page)));
  await page.clock.fastForward(70_000);
  ok('A los 5:10 desde la última actividad se bloquea', await esperarBloqueo(page));
  ok('Muestra el motivo: «Se bloqueó por inactividad.»', (await page.getByTestId('aviso-bloqueo').innerText()).includes('por inactividad'));
  ok('No queda ninguna entrada en pantalla', !(await texto(page)).includes('Banco Azul'));
  await ctx.close();
});

await seccion('1b. Al bloquear por inactividad: borra la llave y los datos de la memoria, y limpia el portapapeles', async () => {
  const { ctx, page } = await nueva({ reloj: true });
  await agregar(page, ENTRADAS[1]);
  await copiarContrasena(page, 'Banco Azul');
  const tCopia = Date.now();
  ok('La contraseña está en el portapapeles', (await portapapeles(page)) === MARCA);
  const antes = await monton(ctx, page);
  ok('Desbloqueada: hay 1 CryptoKey y datos descifrados en memoria (el método detecta)', antes.llaves >= 1 && antes.entradas >= 1, `CryptoKey=${antes.llaves}, entradas descifradas=${antes.entradas}`);

  const ahora = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(ahora + 5 * 60_000 + 5_000); // salta el reloj sin disparar temporizadores
  ok('Se bloquea al detectar la inactividad', await esperarBloqueo(page));
  let pp = MARCA;
  for (let i = 0; i < 25 && pp !== ''; i++) { await dormir(150); pp = await portapapeles(page); }
  const seg = (Date.now() - tCopia) / 1000;
  ok('El portapapeles quedó vacío por el bloqueo (no por el temporizador de 30 s)', pp === '' && seg < 25, `vacío a los ${seg.toFixed(1)} s de copiar`);
  const despues = await monton(ctx, page);
  ok('La llave ya no está en memoria (0 CryptoKey tras recolectar basura)', despues.llaves === 0, `CryptoKey=${despues.llaves}`);
  ok('Los datos descifrados ya no están en memoria (0 entradas)', despues.entradas === 0, `entradas descifradas=${despues.entradas}`);
  await desbloquear(page);
  ok('Con la maestra se vuelve a abrir y los datos siguen', (await filas(page)).includes('Banco Azul'));
  await ctx.close();
});

await seccion('1c. Pestaña oculta (visibilidad simulada en Chrome sin pantalla; la real va en etapa4-oculta.mjs)', async () => {
  const { ctx, page } = await nueva({ reloj: true });
  await agregar(page, ENTRADAS[1]);
  await copiarContrasena(page, 'Banco Azul');
  const tCopia = Date.now();
  const visibilidad = (v) => page.evaluate((x) => {
    if (!('__vis' in window)) Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__vis });
    window.__vis = x; document.dispatchEvent(new Event('visibilitychange'));
  }, v);
  const salto = async (ms) => page.clock.setSystemTime((await page.evaluate(() => Date.now())) + ms);

  await visibilidad('hidden'); await salto(45_000); await dormir(2000);
  ok('Oculta 45 s: sigue desbloqueada', !(await bloqueada(page)));
  await visibilidad('visible'); await dormir(1500);
  ok('Al volver tras 45 s NO se bloquea', !(await bloqueada(page)));
  await visibilidad('hidden'); await salto(61_000);
  ok('Oculta 61 s: se bloquea', await esperarBloqueo(page));
  ok('Muestra el motivo: «la app estuvo oculta»', (await page.getByTestId('aviso-bloqueo').innerText()).includes('oculta'));
  let pp = MARCA;
  for (let i = 0; i < 25 && pp !== ''; i++) { await dormir(150); pp = await portapapeles(page); }
  ok('Al bloquear por ocultar, el portapapeles queda vacío', pp === '' && (Date.now() - tCopia) / 1000 < 25);
  await ctx.close();
});

await seccion('1d. Bloqueo por inactividad en tiempo real (1 minuto, sin reloj simulado)', async () => {
  const { ctx, page } = await nueva();
  await agregar(page, ENTRADAS[0]);
  await abrirAjustes(page);
  await page.getByLabel('Bloquear tras').selectOption('1');
  await cerrarAjustes(page);
  const t0 = Date.now(); // última actividad
  await dormir(30_000);
  ok('A los 30 s sigue desbloqueada', !(await bloqueada(page)));
  await dormir(Math.max(0, 63_000 - (Date.now() - t0)));
  ok('A los ~63 s se bloquea', await bloqueada(page), `${Math.round((Date.now() - t0) / 1000)} s`);
  await page.reload();
  await page.getByText('Desbloquear').first().waitFor();
  await desbloquear(page);
  await abrirAjustes(page);
  ok('El ajuste de 1 minuto se conserva tras recargar', (await page.getByLabel('Bloquear tras').inputValue()) === '1');
  await ctx.close();
});

// ═════════ 2. EXPORTAR ═════════
let respaldoTexto = '';
const nombreRespaldo = 'respaldo.json';
const exportar = async (page, clave) => {
  const f = page.locator('form[aria-labelledby=t-exportar]');
  await f.getByLabel('Contraseña del respaldo').fill(clave);
  await f.getByLabel('Repite la contraseña').fill(clave);
  const [dl] = await Promise.all([page.waitForEvent('download'), f.getByRole('button', { name: 'Exportar respaldo' }).click()]);
  return { dl, texto: fs.readFileSync(await dl.path(), 'utf8') };
};
const subir = async (page, nombre, contenido) =>
  page.locator('input[type=file]').setInputFiles({ name: nombre, mimeType: 'application/json', buffer: Buffer.from(contenido) });
const imp = (page) => page.locator('section[aria-labelledby=t-importar]');
async function abrirRespaldo(page, contenido, clave) {
  await subir(page, nombreRespaldo, contenido);
  await imp(page).getByLabel('Contraseña del respaldo').fill(clave);
  await imp(page).getByRole('button', { name: 'Abrir respaldo' }).click();
}

const A = await nueva();
await seccion('2. Exportar: el archivo no contiene nada legible y usa su propia sal e IV', async () => {
  for (const e of ENTRADAS) await agregar(A.page, e);
  await abrirAjustes(A.page);
  const reg = await registro(A.page);
  const r1 = await exportar(A.page, PWB);
  respaldoTexto = r1.texto;
  const r2 = await exportar(A.page, PWB);
  const j1 = JSON.parse(r1.texto), j2 = JSON.parse(r2.texto);
  ok('El nombre del archivo es respaldo-gestor-AAAA-MM-DD.json', /^respaldo-gestor-\d{4}-\d{2}-\d{2}\.json$/.test(r1.dl.suggestedFilename()), r1.dl.suggestedFilename());
  ok('Es JSON con solo: formato, version, kdf, sal, iv, datos', Object.keys(j1).sort().join() === 'datos,formato,iv,kdf,sal,version', Object.keys(j1).join());
  const legible = ['Instagram', 'Banco', 'Café', 'ana', 'Clave-', MARCA, 'ñandú', 'cajón', 'instagram.com', 'Redes', 'Bancos', 'Compras', PWB, MAESTRA, 'entradas'];
  ok('No hay NADA legible en el archivo (nombres, usuarios, contraseñas, notas, URL, categorías, claves)', legible.every((s) => !r1.texto.includes(s)), legible.filter((s) => r1.texto.includes(s)).join(','));
  const plano = Buffer.from(j1.datos, 'base64').toString('latin1');
  ok('Tampoco dentro de los datos cifrados (decodificados)', ['Instagram', MARCA, 'Clave-'].every((s) => !plano.includes(s)));
  ok('Parámetros: Argon2id 64 MB, 3 iteraciones', j1.kdf.memoriaKiB === 65536 && j1.kdf.iteraciones === 3);
  ok('Sal de 16 bytes e IV de 12 bytes', Buffer.from(j1.sal, 'base64').length === 16 && Buffer.from(j1.iv, 'base64').length === 12);
  ok('Dos exportaciones seguidas tienen sal, IV y datos distintos', j1.sal !== j2.sal && j1.iv !== j2.iv && j1.datos !== j2.datos);
  ok('La sal y el IV del respaldo son distintos a los de la bóveda guardada', j1.sal !== reg.sal && j1.iv !== reg.iv && j2.sal !== reg.sal && j2.iv !== reg.iv);
  const f = A.page.locator('form[aria-labelledby=t-exportar]');
  await f.getByLabel('Contraseña del respaldo').fill('corta'); await f.getByLabel('Repite la contraseña').fill('corta');
  await f.getByRole('button', { name: 'Exportar respaldo' }).click();
  ok('Rechaza una contraseña de respaldo corta', (await texto(A.page)).includes('al menos 10'));
  await f.getByLabel('Contraseña del respaldo').fill(PWB); await f.getByLabel('Repite la contraseña').fill('no coincide 123');
  await f.getByRole('button', { name: 'Exportar respaldo' }).click();
  ok('Rechaza si las contraseñas no coinciden', (await texto(A.page)).includes('no coinciden'));
  await cerrarAjustes(A.page);
});

// ═════════ 3. IMPORTAR ═════════
await seccion('3a. Importar con contraseña incorrecta, archivo alterado o inválido: falla SIN dañar la bóveda', async () => {
  const p = A.page;
  await abrirAjustes(p);
  const regAntes = JSON.stringify(await registro(p));
  const filasAntes = JSON.stringify(await (async () => { await cerrarAjustes(p); const f = await filas(p); await abrirAjustes(p); return f; })());

  await abrirRespaldo(p, respaldoTexto, 'contraseña equivocada 1');
  await imp(p).getByRole('alert').waitFor();
  const m1 = await imp(p).getByRole('alert').innerText();
  ok('Contraseña incorrecta: mensaje de error', m1.includes('contraseña incorrecta o archivo alterado'), m1);

  const j = JSON.parse(respaldoTexto);
  const b = Buffer.from(j.datos, 'base64'); b[b.length >> 1] ^= 0x01;
  await subir(p, nombreRespaldo, JSON.stringify({ ...j, datos: b.toString('base64') }));
  await imp(p).getByLabel('Contraseña del respaldo').fill(PWB);
  await imp(p).getByRole('button', { name: 'Abrir respaldo' }).click();
  await imp(p).getByRole('alert').filter({ hasText: 'archivo alterado' }).waitFor();
  const m2 = await imp(p).getByRole('alert').innerText();
  ok('Archivo alterado (con la contraseña correcta): mismo mensaje genérico, no distingue la causa', m2 === m1, m2);

  const kdf = { ...j.kdf, memoriaKiB: 4_000_000 };
  await subir(p, nombreRespaldo, JSON.stringify({ ...j, kdf }));
  await imp(p).getByLabel('Contraseña del respaldo').fill(PWB);
  await imp(p).getByRole('button', { name: 'Abrir respaldo' }).click();
  await imp(p).getByRole('alert').filter({ hasText: 'no es un respaldo válido' }).waitFor();
  ok('Un archivo que pide 4 GB de memoria se rechaza sin intentarlo', true);

  await subir(p, 'notas.json', '{"hola":"mundo"}');
  await imp(p).getByLabel('Contraseña del respaldo').fill(PWB);
  await imp(p).getByRole('button', { name: 'Abrir respaldo' }).click();
  await imp(p).getByRole('alert').filter({ hasText: 'no es un respaldo válido' }).waitFor();
  ok('Un JSON cualquiera se rechaza: «no es un respaldo válido»', true);

  const regDespues = JSON.stringify(await registro(p));
  await cerrarAjustes(p);
  ok('La bóveda guardada en disco quedó byte a byte idéntica', regAntes === regDespues);
  ok('La lista de entradas no cambió', JSON.stringify(await filas(p)) === filasAntes, (await filas(p)).join(', '));
});

await seccion('3b. Importar pide confirmar: no cambia nada hasta confirmar', async () => {
  const p = A.page;
  // Dejar la bóveda distinta del respaldo: borrar «Banco Azul», cambiar contraseña de Instagram, añadir Netflix
  await p.getByRole('button', { name: /Banco Azul/ }).click();
  await p.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await p.getByRole('button', { name: 'Sí, eliminar' }).click();
  await p.getByLabel('Buscar por nombre').waitFor();
  await p.getByRole('button', { name: /Instagram/ }).click();
  await p.getByRole('button', { name: 'Editar' }).click();
  await p.locator('#f-contrasena').fill('Nueva-IG-999');
  await p.getByRole('button', { name: 'Guardar', exact: true }).click();
  await p.getByRole('button', { name: '← Volver' }).click();
  await agregar(p, { nombre: 'Netflix', usuario: 'ana@correo.com', contrasena: 'Clave-NF-444', url: '', categoria: 'Otros', notas: '' });
  const antes = await filas(p);
  ok('Preparada: la bóveda actual difiere del respaldo', JSON.stringify(antes) === '["Café Central","Instagram","Netflix"]', antes.join(', '));

  await abrirAjustes(p);
  const regAntes = JSON.stringify(await registro(p));
  await abrirRespaldo(p, respaldoTexto, PWB);
  await imp(p).getByRole('status').waitFor();
  ok('Con la contraseña correcta se muestra un resumen (3 del respaldo / 3 actuales) y avisa que no se ha cambiado nada',
    /3.*entradas.*3/s.test(await imp(p).innerText()) && (await imp(p).innerText()).includes('Aún no se ha cambiado nada'));
  ok('«Continuar» está deshabilitado hasta elegir combinar o reemplazar', await imp(p).getByRole('button', { name: 'Continuar' }).isDisabled());
  ok('Al abrir el respaldo la bóveda sigue idéntica en disco', JSON.stringify(await registro(p)) === regAntes);

  // Reemplazar: pide confirmar
  await imp(p).getByRole('radio', { name: /Reemplazar/ }).check();
  await imp(p).getByRole('button', { name: 'Continuar' }).click();
  const dlg = imp(p).getByRole('alertdialog');
  await dlg.waitFor();
  ok('Reemplazar pide confirmación explícita con advertencia de borrado', (await dlg.innerText()).includes('Se borrarán tus 3 entradas actuales') && await dlg.getByRole('button', { name: 'Sí, reemplazar' }).isVisible());
  ok('Mientras no se confirma, la bóveda en disco no cambia', JSON.stringify(await registro(p)) === regAntes);
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await cerrarAjustes(p);
  ok('Cancelar: la lista queda igual', JSON.stringify(await filas(p)) === JSON.stringify(antes));
});

await seccion('3c. Combinar con la contraseña correcta', async () => {
  const p = A.page;
  await abrirAjustes(p);
  await abrirRespaldo(p, respaldoTexto, PWB);
  await imp(p).getByRole('status').waitFor();
  await imp(p).getByRole('radio', { name: /Combinar/ }).check();
  await imp(p).getByRole('button', { name: 'Continuar' }).click();
  const dlg = imp(p).getByRole('alertdialog');
  await dlg.waitFor();
  ok('Combinar también pide confirmación', (await dlg.innerText()).includes('Se combinarán') && await dlg.getByRole('button', { name: 'Sí, combinar' }).isVisible());
  await dlg.getByRole('button', { name: 'Sí, combinar' }).click();
  await imp(p).getByText('Combinado:').waitFor();
  const m = await imp(p).getByRole('status').innerText();
  ok('Resultado: 1 agregada, 0 actualizadas, 2 omitidas', m.includes('1 agregadas, 0 actualizadas, 2 omitidas'), m);
  await cerrarAjustes(p);
  const f = await filas(p);
  ok('Combinar restaura «Banco Azul» y conserva lo que ya había', JSON.stringify(f) === '["Banco Azul","Café Central","Instagram","Netflix"]', f.join(', '));
  await p.getByRole('button', { name: /Instagram/ }).click();
  await p.getByRole('button', { name: 'Ver', exact: true }).click();
  ok('Gana la versión más reciente: Instagram conserva la contraseña editada (no la del respaldo)', (await p.getByTestId('contrasena').innerText()) === 'Nueva-IG-999');
  await p.getByRole('button', { name: '← Volver' }).click();
  await p.getByRole('button', { name: /Banco Azul/ }).click();
  await p.getByRole('button', { name: 'Ver', exact: true }).click();
  ok('La entrada restaurada tiene su contraseña original', (await p.getByTestId('contrasena').innerText()) === MARCA);
  await p.getByRole('button', { name: '← Volver' }).click();
});

await seccion('3d. Reemplazar con la contraseña correcta (y persiste tras recargar)', async () => {
  const p = A.page;
  await abrirAjustes(p);
  await abrirRespaldo(p, respaldoTexto, PWB);
  await imp(p).getByRole('status').waitFor();
  await imp(p).getByRole('radio', { name: /Reemplazar/ }).check();
  await imp(p).getByRole('button', { name: 'Continuar' }).click();
  await imp(p).getByRole('button', { name: 'Sí, reemplazar' }).click();
  await imp(p).getByText('Bóveda reemplazada').waitFor();
  await cerrarAjustes(p);
  ok('Reemplazar deja exactamente las 3 entradas del respaldo (Netflix desaparece)', JSON.stringify(await filas(p)) === '["Banco Azul","Café Central","Instagram"]', (await filas(p)).join(', '));
  await p.getByRole('button', { name: /Instagram/ }).click();
  await p.getByRole('button', { name: 'Ver', exact: true }).click();
  ok('Instagram vuelve a su contraseña del respaldo', (await p.getByTestId('contrasena').innerText()) === 'Clave-IG-111');
  await p.reload();
  await desbloquear(p);
  ok('Tras recargar y desbloquear, lo importado persiste', JSON.stringify(await filas(p)) === '["Banco Azul","Café Central","Instagram"]');
  await abrirAjustes(p);
  const reg = JSON.stringify(await registro(p));
  ok('Tras importar, lo guardado sigue sin nada legible', ['Instagram', 'Clave-', MARCA, 'ñandú'].every((s) => !reg.includes(s)));
  await cerrarAjustes(p);
});

await seccion('3e. Pasar los datos a otro dispositivo (bóveda nueva con OTRA maestra)', async () => {
  const B = await nueva({ maestra: 'otra maestra distinta 77' });
  await abrirAjustes(B.page);
  await abrirRespaldo(B.page, respaldoTexto, PWB);
  await imp(B.page).getByRole('status').waitFor();
  await imp(B.page).getByRole('radio', { name: /Combinar/ }).check();
  await imp(B.page).getByRole('button', { name: 'Continuar' }).click();
  await imp(B.page).getByRole('button', { name: 'Sí, combinar' }).click();
  await imp(B.page).getByText('Combinado:').waitFor();
  await cerrarAjustes(B.page);
  ok('Una bóveda nueva con otra maestra recibe las 3 entradas', JSON.stringify(await filas(B.page)) === '["Banco Azul","Café Central","Instagram"]', (await filas(B.page)).join(', '));
  await B.page.getByRole('button', { name: /Café Central/ }).click();
  await B.page.getByRole('button', { name: 'Ver', exact: true }).click();
  ok('Los datos llegan completos (contraseña de «Café Central»)', (await B.page.getByTestId('contrasena').innerText()) === 'Clave-Cafe-333');
  await B.ctx.close();
});

await A.ctx.close();
ok('Sin errores de consola/página', errores.length === 0, errores.join(' | '));
await browser.close();
const f = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - f}/${resultados.length} pruebas pasan`);
process.exit(f ? 1 : 0);
