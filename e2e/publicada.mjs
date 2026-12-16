// Comprueba la versión PUBLICADA (HTTPS real): abre, es instalable, funciona sin conexión, CSP activa, nada externo.
// Uso: node e2e/publicada.mjs [url] [idCompilacionEsperado]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const url = process.argv[2] ?? 'https://vicmacv.github.io/gestor-contrasenas/';
const esperado = process.argv[3];
const MAESTRA = 'maestra de prueba 2026';
const resultados = [];
const ok = (n, c, d = '') => { resultados.push(!!c); console.log(`${c ? 'PASA ' : 'FALLA'}  ${n}${d ? '  -> ' + d : ''}`); };
const origen = new URL(url).origin;

// ── Lo que ve cualquiera que abra el enlace ──
const r = await fetch(url);
const html = await r.text();
ok('La página responde 200 por HTTPS', r.status === 200 && url.startsWith('https://'), `HTTP ${r.status}`);
const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
ok('El HTML publicado lleva la CSP estricta', csp.includes("default-src 'self'") && csp.includes("script-src 'self' 'wasm-unsafe-eval'") && csp.includes("connect-src 'self'") && !/unsafe-inline|\*/.test(csp));
ok('Sin scripts en línea', !/<script(?![^>]*\ssrc=)[^>]*>/i.test(html));
for (const f of ['manifest.webmanifest', 'sw.js', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png', 'apple-touch-icon.png', 'favicon.svg']) {
  const x = await fetch(new URL(f, url));
  ok(`Se sirve ${f}`, x.status === 200, `HTTP ${x.status} ${x.headers.get('content-type')}`);
}

const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'gestor-pub-'));
const ctx = await chromium.launchPersistentContext(perfil, { channel: 'chrome', headless: true, acceptDownloads: true });
const page = ctx.pages()[0] ?? (await ctx.newPage());
const externas = [];
const errores = [];
let registrar = true;
ctx.on('request', (q) => { const u = new URL(q.url()); if (!['data:', 'blob:', 'about:'].includes(u.protocol) && u.origin !== origen) externas.push(q.url()); });
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => registrar && m.type() === 'error' && errores.push(m.text()));
const filas = () => page.locator('.fila .nombre').allInnerTexts();

await page.goto(url);
await page.getByText('Crea tu contraseña maestra').waitFor({ timeout: 20000 });
ok('Abre y muestra «Crea tu contraseña maestra»', true);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.waitForFunction(async () => { for (const n of await caches.keys()) if (n.includes('precache') && (await (await caches.open(n)).keys()).length >= 10) return true; return false; }, null, { timeout: 30000 });
await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 15000 });
ok('Service worker activo y archivos precargados («Lista para usarse sin conexión»)', true);

const cdp = await ctx.newCDPSession(page);
await page.reload();
const man = await cdp.send('Page.getAppManifest');
const inst = await cdp.send('Page.getInstallabilityErrors');
ok('Chrome lee el manifiesto sin errores', (man.errors ?? []).length === 0, JSON.stringify(man.errors ?? []));
ok('Chrome dice que es INSTALABLE (0 errores)', (inst.installabilityErrors ?? []).length === 0, JSON.stringify(inst.installabilityErrors ?? []));
const m = JSON.parse(man.data);
const abs = (u) => new URL(u, man.url).href; // las rutas del manifiesto son relativas a su propia URL
ok('Manifiesto: id, start_url y scope (resueltos) dentro de /gestor-contrasenas/', [m.id, m.start_url, m.scope].every((u) => abs(u).startsWith(url)), `${abs(m.start_url)} · ${abs(m.scope)}`);
ok('display standalone, iconos 192/512/maskable', m.display === 'standalone' && ['192x192', '512x512'].every((s) => m.icons.some((i) => i.sizes === s)) && m.icons.some((i) => i.purpose === 'maskable'));
ok('La página está controlada por el service worker', await page.evaluate(() => !!navigator.serviceWorker.controller));

// Usar la app de verdad
await page.locator('input[type=password]').nth(0).fill(MAESTRA);
await page.locator('input[type=password]').nth(1).fill(MAESTRA);
await page.getByRole('checkbox').check();
await page.getByLabel('Tu pregunta personal').fill('Nombre completo de mi segunda nieta');
await page.getByLabel('Respuesta', { exact: true }).fill('María José Pérez');
await page.getByLabel('Repite la respuesta').fill('María José Pérez');
await page.getByRole('button', { name: 'Crear bóveda' }).click();
await page.getByLabel('Buscar por nombre').waitFor({ timeout: 20000 });
await page.getByRole('button', { name: /Nueva/ }).click();
await page.getByLabel('Nombre de la app o sitio').fill('Instagram');
await page.getByLabel('Usuario o correo').fill('ana_ig');
await page.getByRole('button', { name: 'Generar y usar' }).click().catch(async () => { await page.locator('summary', { hasText: 'Generador' }).click(); await page.getByRole('button', { name: 'Generar y usar' }).click(); });
const generada = await page.locator('#f-contrasena').inputValue();
ok('En la versión publicada el generador crea una contraseña de 20 caracteres', generada.length === 20, generada.replace(/./g, '•'));
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
await page.getByRole('button', { name: '← Volver' }).click();
ok('Crea la bóveda y guarda una entrada', JSON.stringify(await filas()) === '["Instagram"]');
await page.getByRole('button', { name: /Ajustes/ }).click();
const version = await page.getByTestId('version').innerText();
ok('Muestra la versión compilada por GitHub Actions', /compilación [0-9a-f]{7}/.test(version) && (!esperado || version.includes(esperado)), version);
await page.getByRole('button', { name: '← Volver' }).click();
await page.getByRole('button', { name: /Bloquear/ }).click();

// SIN CONEXIÓN
registrar = false;
await ctx.setOffline(true);
await page.reload();
await page.getByText('Desbloquear').first().waitFor({ timeout: 20000 });
ok('SIN CONEXIÓN: recargar abre la app publicada', true);
await page.locator('input[type=password]').fill(MAESTRA);
await page.getByRole('button', { name: 'Desbloquear' }).click();
await page.getByLabel('Buscar por nombre').waitFor({ timeout: 20000 });
ok('SIN CONEXIÓN: desbloquea y ve sus datos', JSON.stringify(await filas()) === '["Instagram"]');
const nueva = await ctx.newPage();
await nueva.goto(url);
await nueva.getByText('Desbloquear').first().waitFor({ timeout: 15000 });
ok('SIN CONEXIÓN: una pestaña nueva también abre la app (arranque en frío)', true);
await nueva.close();
await ctx.setOffline(false);
registrar = true;

// CSP en la página publicada
const v = await page.evaluate(async () => {
  const violaciones = []; document.addEventListener('securitypolicyviolation', (e) => violaciones.push(e.violatedDirective));
  let f = 'PERMITIDO'; try { await fetch('https://example.com/x'); } catch { f = 'bloqueado'; }
  const s = document.createElement('script'); s.textContent = 'window.__x = 1'; document.body.append(s);
  await new Promise((ok) => setTimeout(ok, 400));
  return { fetch: f, inline: window.__x === 1 ? 'EJECUTADO' : 'bloqueado', violaciones };
});
ok('CSP viva en la página publicada: fetch externo y script inyectado, bloqueados', v.fetch === 'bloqueado' && v.inline === 'bloqueado' && v.violaciones.includes('connect-src'));
ok('Ninguna petición salió de vicmacv.github.io (ningún recurso externo)', externas.filter((u) => !u.startsWith('https://example.com')).length === 0, externas.filter((u) => !u.startsWith('https://example.com')).join(', ') || origen);
ok('Sin errores de consola/página (salvo nuestro intento de violar la CSP)', errores.filter((e) => !/example\.com|Content Security Policy|inline script/.test(e)).length === 0, errores.filter((e) => !/example\.com|Content Security Policy|inline script/.test(e)).join(' | '));

await ctx.close();
fs.rmSync(perfil, { recursive: true, force: true });
const f = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - f}/${resultados.length} pruebas pasan`);
process.exit(f ? 1 : 0);
