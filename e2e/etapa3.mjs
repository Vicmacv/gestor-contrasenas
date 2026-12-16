// Etapa 3 en Chrome real: generador, fortaleza, copiar con limpieza a los 30 s y limpieza al bloquear.
// Uso: node e2e/etapa3.mjs [url]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const MAESTRA = 'maestra de prueba 2026';
const PW = 'Clave-IG-111';
const resultados = [];
const ok = (n, c, d = '') => { resultados.push(!!c); console.log(`${c ? 'PASA ' : 'FALLA'}  ${n}${d ? '  -> ' + d : ''}`); };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
// Contadores ANTES de que cargue la app: cuántas veces se llama a Math.random y a crypto.getRandomValues.
await ctx.addInitScript(() => {
  window.__rnd = { math: 0, grv: 0 };
  const m = Math.random; Math.random = function () { window.__rnd.math++; return m.call(Math); };
  const g = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = (a) => { window.__rnd.grv++; return g(a); };
});
const page = await ctx.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));
const texto = () => page.locator('body').innerText();
const esperar = (t) => page.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });
const portapapeles = () => page.evaluate(() => navigator.clipboard.readText());
const escribirPP = (t) => page.evaluate((x) => navigator.clipboard.writeText(x), t);
const contadores = () => page.evaluate(() => ({ ...window.__rnd }));
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function desbloquear() {
  await esperar('Desbloquear');
  await page.locator('input[type=password]').fill(MAESTRA);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
}
async function abrirDetalle() {
  await page.getByRole('button', { name: /Instagram/ }).click();
  await page.getByRole('button', { name: 'Copiar', exact: true }).waitFor();
}

await page.goto(url);
await page.evaluate(() => { localStorage.clear(); return indexedDB.deleteDatabase('gestor-contrasenas'); });
await page.reload();
await esperar('Crea tu contraseña maestra');
await page.locator('input[type=password]').nth(0).fill(MAESTRA);
await page.locator('input[type=password]').nth(1).fill(MAESTRA);
await page.getByRole('checkbox').check();
await page.getByLabel('Tu pregunta personal').fill('Nombre completo de mi segunda nieta');
await page.getByLabel('Respuesta', { exact: true }).fill('María José Pérez');
await page.getByLabel('Repite la respuesta').fill('María José Pérez');
await page.getByRole('button', { name: 'Crear bóveda' }).click();
await page.getByLabel('Buscar por nombre').waitFor();

// ───────────── 1. GENERADOR ─────────────
console.log('\n── 1. Generador ──');
await page.getByRole('button', { name: /Nueva/ }).click();
await page.getByLabel('Nombre de la app o sitio').fill('Instagram');
await page.getByLabel('Usuario o correo').fill('ana_ig');
await page.locator('summary', { hasText: 'Generador' }).click();

const campoPw = page.locator('#f-contrasena');
const num = page.locator('#g-longitud');
const tipos = { Mayúsculas: /[A-Z]/, Minúsculas: /[a-z]/, Números: /[0-9]/, Símbolos: /[^A-Za-z0-9]/ };
async function fijarTipos(activos) {
  for (const [nombre] of Object.entries(tipos)) {
    const cb = page.getByRole('checkbox', { name: nombre, exact: true });
    const quiere = activos.includes(nombre);
    if ((await cb.isChecked()) !== quiere) {
      // Para no quedarnos sin ningún tipo, primero activar y luego desactivar
      if (quiere) await cb.check(); else if (await cb.isEnabled()) await cb.uncheck();
    }
  }
}
async function generar(veces) {
  const out = [];
  for (let i = 0; i < veces; i++) {
    await page.getByRole('button', { name: 'Generar y usar' }).click();
    out.push(await campoPw.inputValue());
  }
  return out;
}
const configs = [
  { long: 20, activos: ['Mayúsculas', 'Minúsculas', 'Números', 'Símbolos'] },
  { long: 8, activos: ['Números'] },
  { long: 64, activos: ['Mayúsculas', 'Minúsculas'] },
  { long: 12, activos: ['Símbolos'] },
  { long: 33, activos: ['Minúsculas', 'Números', 'Símbolos'] },
  { long: 16, activos: ['Mayúsculas', 'Números'] },
];
for (const c of configs) {
  await fijarTipos([...new Set([...c.activos, 'Minúsculas'])]); // asegurar al menos uno mientras se cambian
  await fijarTipos(c.activos);
  await num.fill(String(c.long)); await num.blur();
  const muestras = await generar(25);
  const bien = muestras.every((p) => p.length === c.long &&
    Object.entries(tipos).every(([n, re]) => re.test(p) === c.activos.includes(n)));
  ok(`Longitud ${c.long} + tipos [${c.activos.join(', ')}]: 25 de 25 correctas`, bien, bien ? muestras[0] : muestras.find((p) => p.length !== c.long) ?? muestras[0]);
}
await fijarTipos(['Mayúsculas', 'Minúsculas', 'Números', 'Símbolos']);

await num.fill('3'); await num.blur();
ok('Longitud menor a 8 se corrige a 8', (await num.inputValue()) === '8' && (await generar(1))[0].length === 8);
await num.fill('500'); await num.blur();
ok('Longitud mayor a 64 se corrige a 64', (await num.inputValue()) === '64' && (await generar(1))[0].length === 64);
await num.fill('20'); await num.blur();

// Siempre queda al menos un tipo
await fijarTipos(['Números']);
ok('No deja desmarcar el último tipo (casilla deshabilitada)', await page.getByRole('checkbox', { name: 'Números', exact: true }).isDisabled());
await fijarTipos(['Mayúsculas', 'Minúsculas', 'Números', 'Símbolos']);

// Origen de la aleatoriedad
const antes = await contadores();
await generar(20);
const despues = await contadores();
ok('Generar NO llama a Math.random (20 contraseñas)', despues.math - antes.math === 0, `Math.random: ${despues.math - antes.math} llamadas`);
ok('Generar SÍ usa crypto.getRandomValues', despues.grv - antes.grv >= 20, `getRandomValues: ${despues.grv - antes.grv} llamadas`);
const distintas = new Set(await generar(40));
ok('40 contraseñas generadas son todas distintas', distintas.size === 40);

// Fortaleza
const nivel = () => page.locator('.campo .fortaleza').getAttribute('data-nivel');
ok('Fortaleza de una contraseña generada de 20: fuerte', (await nivel()) === 'fuerte');
await page.getByRole('button', { name: 'Ocultar' }).click().catch(() => {});
await campoPw.fill('123456');   ok('Fortaleza en vivo: «123456» → débil', (await nivel()) === 'débil');
await campoPw.fill(PW);         ok(`Fortaleza en vivo: «${PW}» → media`, (await nivel()) === 'media');
await campoPw.fill('caballo grapa bateria correcta 2026'); ok('Fortaleza en vivo: frase larga → fuerte', (await nivel()) === 'fuerte');
await campoPw.fill(PW);
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
await page.getByLabel('Buscar por nombre').waitFor();
await abrirDetalle();
ok('El detalle muestra la fortaleza', (await page.locator('dd .fortaleza').getAttribute('data-nivel')) === 'media');
await page.getByRole('button', { name: '← Volver' }).click();
ok('La lista muestra la fortaleza de cada entrada', (await page.locator('.fila .fortaleza').first().getAttribute('data-nivel')) === 'media');
ok('La lista sigue sin mostrar contraseñas', !(await texto()).includes(PW));

// ───────────── 2. COPIAR + LIMPIEZA A LOS 30 s ─────────────
console.log('\n── 2. Copiar con limpieza ──');
await escribirPP('texto previo');
await abrirDetalle();
await page.getByRole('button', { name: 'Copiar', exact: true }).click();
await page.getByTestId('aviso-portapapeles').waitFor();
const t0 = Date.now();
ok('Copiar pone la contraseña en el portapapeles', (await portapapeles()) === PW, `portapapeles = «${await portapapeles()}»`);
const c0 = Number(await page.getByTestId('cuenta').innerText());
ok('Aparece la cuenta regresiva (≈30 s)', c0 >= 29 && c0 <= 30, `${c0} s`);
await dormir(3000);
const c1 = Number(await page.getByTestId('cuenta').innerText());
ok('La cuenta regresiva baja', c1 < c0 && c1 >= 26, `${c0} s → ${c1} s`);
await page.getByRole('button', { name: '← Volver' }).click();
ok('El aviso sigue visible al navegar a la lista', await page.getByTestId('aviso-portapapeles').isVisible());
await dormir(Math.max(0, 28000 - (Date.now() - t0)));
ok('A los ~28 s la contraseña AÚN está en el portapapeles', (await portapapeles()) === PW);
await dormir(Math.max(0, 31500 - (Date.now() - t0)));
const tras = await portapapeles();
ok('A los 30 s el portapapeles queda vacío', tras === '', `portapapeles = «${tras}» a los ${Math.round((Date.now() - t0) / 1000)} s`);
ok('El aviso desaparece', (await page.getByTestId('aviso-portapapeles').count()) === 0);

// Si el usuario copió otra cosa, NO se toca
await abrirDetalle();
await page.getByRole('button', { name: 'Copiar', exact: true }).click();
await page.getByTestId('aviso-portapapeles').waitFor();
const t1 = Date.now();
await escribirPP('otra cosa que copié después');
await dormir(31500);
const intacto = await portapapeles();
ok('Si el portapapeles ya tiene otro texto, a los 30 s NO se borra', intacto === 'otra cosa que copié después', `portapapeles = «${intacto}» a los ${Math.round((Date.now() - t1) / 1000)} s`);
ok('El aviso desaparece también en ese caso', (await page.getByTestId('aviso-portapapeles').count()) === 0);

// ───────────── 3. BLOQUEAR LIMPIA EL PORTAPAPELES ─────────────
console.log('\n── 3. Bloquear limpia el portapapeles ──');
await page.getByRole('button', { name: 'Copiar', exact: true }).click();
ok('Copiado de nuevo', (await portapapeles()) === PW);
await page.getByRole('button', { name: /Bloquear/ }).click();
await esperar('Desbloquear');
let pp = PW;
for (let i = 0; i < 20 && pp !== ''; i++) { await dormir(150); pp = await portapapeles(); }
ok('Al bloquear, el portapapeles queda vacío de inmediato', pp === '', `portapapeles = «${pp}»`);

await desbloquear();
await abrirDetalle();
await page.getByRole('button', { name: 'Copiar', exact: true }).click();
await escribirPP('algo ajeno');
await page.getByRole('button', { name: /Bloquear/ }).click();
await esperar('Desbloquear');
await dormir(1000);
ok('Al bloquear, si el portapapeles tiene otra cosa, NO se toca', (await portapapeles()) === 'algo ajeno');

// Nada en claro en disco
const volcado = JSON.stringify(await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('gestor-contrasenas'); r.onsuccess = () => res(r.result); });
  const reg = await new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('boveda'); r.onsuccess = () => res(r.result); });
  return { reg, ls: { ...localStorage }, ss: { ...sessionStorage } };
}));
ok('La contraseña copiada no quedó en IndexedDB/localStorage/sessionStorage', !volcado.includes(PW) && !volcado.includes('Instagram'));
ok('Sin errores de consola/página', errores.length === 0, errores.join(' | '));

await browser.close();
const f = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - f}/${resultados.length} pruebas pasan`);
process.exit(f ? 1 : 0);
