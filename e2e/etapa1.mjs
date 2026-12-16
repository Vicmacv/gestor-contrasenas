// Prueba manual automatizada de la etapa 1 en Chrome real. Uso: node e2e/etapa1.mjs [url]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const MAESTRA = 'maestra de prueba 2026';
const resultados = [];
const ok = (nombre, cond, detalle = '') => {
  resultados.push({ nombre, ok: !!cond });
  console.log(`${cond ? 'PASA ' : 'FALLA'}  ${nombre}${detalle ? '  -> ' + detalle : ''}`);
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext()).newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));

const texto = () => page.locator('body').innerText();
const esperar = (t) => page.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });

await page.goto(url);
await esperar('Crea tu contraseña maestra');
ok('Primer uso: pide crear contraseña maestra', true);

// Validaciones
const [c1, c2] = [page.locator('input[type=password]').nth(0), page.locator('input[type=password]').nth(1)];
const crear = page.getByRole('button', { name: 'Crear bóveda' });
await page.getByLabel('Tu pregunta personal').fill('Nombre completo de mi segunda nieta');
await page.getByLabel('Respuesta', { exact: true }).fill('María José Pérez');
await page.getByLabel('Repite la respuesta').fill('María José Pérez');
await c1.fill('corta'); await c2.fill('corta'); await crear.click();
ok('Rechaza contraseña corta', (await texto()).includes('al menos 10'));
await c1.fill(MAESTRA); await c2.fill('otra distinta 123'); await crear.click();
ok('Rechaza si no coinciden', (await texto()).includes('no coinciden'));
await c2.fill(MAESTRA); await crear.click();
ok('Rechaza si no marca "entiendo"', (await texto()).includes('no se puede recuperar'));

// Crear
await page.getByRole('checkbox').check();
await crear.click();
await esperar('Mis contraseñas');
ok('Crea la bóveda y entra', true);

// Bloquear
await page.getByRole('button', { name: /Bloquear/ }).click();
await esperar('Desbloquear');
ok('Botón Bloquear vuelve a la pantalla de desbloqueo', !(await texto()).includes('Mis contraseñas'));

// Incorrecta x3
const clave = page.locator('input[type=password]');
const boton = page.getByRole('button', { name: /Desbloquear|Verificando/ });
const mensajes = [];
for (let i = 1; i <= 3; i++) {
  await clave.fill('incorrecta ' + i);
  await boton.click();
  await esperar('No se pudo desbloquear.');
  mensajes.push((await page.locator('.error').innerText()).trim());
  if (i < 3) await page.waitForTimeout(300);
}
ok('Contraseña incorrecta: mensaje genérico', mensajes.every((m) => m === 'No se pudo desbloquear.'), JSON.stringify(mensajes[0]));
await esperar('Espera');
const t3 = await texto();
ok('Tras 3 fallos aparece la espera', /Espera \d+ s/.test(t3), t3.match(/Espera \d+ s/)?.[0]);
await clave.fill(MAESTRA);
ok('Durante la espera el botón está deshabilitado (aun con la clave correcta)', await boton.isDisabled());

// La espera sobrevive a recargar
await page.reload();
await esperar('Desbloquear');
ok('La espera persiste tras recargar', /Espera \d+ s/.test(await texto()));

// Correcta tras la espera
await page.getByText(/Espera \d+ s/).waitFor({ state: 'detached', timeout: 15000 });
await clave.fill(MAESTRA);
await boton.click();
await esperar('Mis contraseñas');
ok('Contraseña correcta desbloquea (tras la espera)', true);

// Recarga: persistencia
await page.reload();
await esperar('Desbloquear');
const t = await texto();
ok('Recarga: bóveda guardada y vuelve a pedir la maestra', t.includes('Desbloquear') && !t.includes('Crea tu contraseña') && !t.includes('Mis contraseñas'));
await clave.fill(MAESTRA);
await boton.click();
await esperar('Mis contraseñas');
ok('Tras recargar, la clave correcta vuelve a abrir la misma bóveda', true);

// Qué quedó guardado
const guardado = await page.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('gestor-contrasenas'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const reg = await new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('boveda'); r.onsuccess = () => res(r.result); });
  return { reg, ls: JSON.stringify({ ...localStorage }) };
});
const volcado = JSON.stringify(guardado);
ok('IndexedDB solo guarda registro cifrado (kdf, sal, llaves envueltas, iv, datos)', Object.keys(guardado.reg).sort().join() === 'datos,iv,kdf,llaveMaestra,recuperacion,sal,version', Object.keys(guardado.reg).join());
ok('La contraseña maestra no aparece en lo guardado', !volcado.includes(MAESTRA));
ok('Sin errores de consola/página', errores.length === 0, errores.join(' | '));

await browser.close();
const fallos = resultados.filter((r) => !r.ok).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas pasan`);
process.exit(fallos ? 1 : 0);
