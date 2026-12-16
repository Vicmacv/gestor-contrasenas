// Etapa 5: PWA (manifiesto, service worker, sin conexión), CSP en la versión compilada y actualizaciones.
// Compila dos versiones (v1 y v2), las «publica» en un servidor que imita GitHub Pages y las prueba en Chrome real.
// Uso: node e2e/etapa5.mjs
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { servir } from './servidor.mjs';

const MAESTRA = 'maestra de prueba 2026';
const PWB = 'respaldo secreto 2026';
const BASE = '/gestor-contrasenas/';
const resultados = [];
const ok = (n, c, d = '') => { resultados.push(!!c); console.log(`${c ? 'PASA ' : 'FALLA'}  ${n}${d ? '  -> ' + d : ''}`); };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Compilar y «publicar» ─────────────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gestor-e2e-'));
const compilar = (id) => {
  const salida = path.join(tmp, 'build-' + id);
  execSync(`npx vite build --outDir "${salida}" --emptyOutDir`, { env: { ...process.env, BUILD_ID: id }, stdio: 'pipe', shell: true });
  return salida;
};
console.log('Compilando v1 y v2…');
const build = { v1: compilar('v1'), v2: compilar('v2') };
const sitio = path.join(tmp, 'sitio');
const publicar = (v) => { fs.rmSync(sitio, { recursive: true, force: true }); fs.cpSync(build[v], sitio, { recursive: true }); };
publicar('v1');
const srv = await servir({ dir: sitio, base: BASE, puerto: 4181 });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true });
const page = await ctx.newPage();
const origenes = new Set();
const externas = [];
let registrarErrores = true;
const errores = [];
ctx.on('request', (r) => {
  const u = new URL(r.url());
  if (['data:', 'blob:', 'about:'].includes(u.protocol)) return;
  origenes.add(u.origin);
  if (u.origin !== srv.origen) externas.push(r.url());
});
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => registrarErrores && m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));
const texto = () => page.locator('body').innerText();
const registro = () => page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('gestor-contrasenas'); r.onsuccess = () => res(r.result); });
  return new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('boveda'); r.onsuccess = () => res(r.result); });
});
const filas = () => page.locator('.fila .nombre').allInnerTexts();
async function seccion(t, fn) { console.log(`\n── ${t} ──`); try { await fn(); } catch (e) { ok(`${t}: la prueba se interrumpió`, false, String(e.message).split('\n')[0]); } }
async function desbloquear() {
  await page.getByText('Desbloquear').first().waitFor({ timeout: 20000 });
  await page.locator('input[type=password]').fill(MAESTRA);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await page.getByLabel('Buscar por nombre').waitFor({ timeout: 20000 });
}
async function agregar(e) {
  await page.getByRole('button', { name: /Nueva/ }).click();
  await page.getByLabel('Nombre de la app o sitio').fill(e.nombre);
  await page.getByLabel('Usuario o correo').fill(e.usuario);
  await page.locator('#f-contrasena').fill(e.contrasena);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: '← Volver' }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
}
const abrirAjustes = async () => { await page.getByRole('button', { name: /Ajustes/ }).click(); await page.getByRole('heading', { name: 'Ajustes' }).waitFor(); };
const cerrarAjustes = async () => { await page.getByRole('button', { name: '← Volver' }).click(); await page.getByLabel('Buscar por nombre').waitFor(); };
const urlsDeclaradas = () => {
  const sw = fs.readFileSync(path.join(sitio, 'sw.js'), 'utf8');
  return [...new Set([...sw.matchAll(/url:\s*"([^"]+)"/g)].map((m) => m[1]))];
};
const urlsEnCache = () => page.evaluate(async () => {
  const out = [];
  for (const n of await caches.keys()) if (n.includes('precache')) for (const r of await (await caches.open(n)).keys()) out.push(new URL(r.url).pathname.replace(/^.*gestor-contrasenas\//, ''));
  return out;
});
const precacheListo = (min = 14) => page.waitForFunction(async (m) => {
  const nombres = await caches.keys();
  for (const n of nombres) if (n.includes('precache') && (await (await caches.open(n)).keys()).length >= m) return true;
  return false;
}, min, { timeout: 30000 });

// ═════════ 1. MANIFIESTO + SERVICE WORKER → INSTALABLE ═════════
await seccion('1. Manifiesto y service worker: instalable', async () => {
  await page.goto(srv.url);
  await page.getByText('Crea tu contraseña maestra').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await precacheListo();
  await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 15000 });
  ok('Aviso «Lista para usarse sin conexión» tras la primera carga', true);

  const m = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  ok('El HTML enlaza el manifiesto', await page.locator('link[rel=manifest]').count() === 1);
  ok('Manifiesto: nombre, idioma y modo «standalone»', m.name === 'Gestor de contraseñas' && m.lang === 'es' && m.display === 'standalone', `${m.name} / ${m.lang} / ${m.display}`);
  ok('start_url y scope relativos (funcionan en una subcarpeta como /gestor-contrasenas/)', m.start_url === './' && m.scope === './');
  ok('Colores de tema y de fondo definidos', /^#[0-9a-f]{6}$/i.test(m.theme_color) && /^#[0-9a-f]{6}$/i.test(m.background_color));
  ok('Iconos: 192, 512 y 512 «maskable»', ['192x192:any', '512x512:any', '512x512:maskable'].every((k) => m.icons.some((i) => `${i.sizes}:${i.purpose}` === k)));

  const iconos = await page.evaluate(async (lista) => {
    const out = [];
    for (const i of lista) {
      const r = await fetch(new URL(i.src, document.querySelector('link[rel=manifest]').href));
      const bmp = await createImageBitmap(await r.blob());
      out.push({ src: i.src, estado: r.status, tipo: r.headers.get('content-type'), w: bmp.width, h: bmp.height, esperado: i.sizes });
    }
    const a = await fetch(document.querySelector('link[rel=apple-touch-icon]').href);
    out.push({ src: 'apple-touch-icon', estado: a.status, tipo: a.headers.get('content-type'), ...(({ width: w, height: h }) => ({ w, h }))(await createImageBitmap(await a.blob())), esperado: '180x180' });
    return out;
  }, m.icons);
  ok('Los iconos existen, son PNG y miden lo que declaran (incluido apple-touch-icon 180)', iconos.every((i) => i.estado === 200 && i.tipo === 'image/png' && `${i.w}x${i.h}` === i.esperado), iconos.map((i) => `${i.src}=${i.w}x${i.h}`).join(' '));

  const cdp = await ctx.newCDPSession(page);
  const man = await cdp.send('Page.getAppManifest');
  ok('Chrome lee el manifiesto sin errores', (man.errors ?? []).length === 0, JSON.stringify(man.errors ?? []));
  const inst = await cdp.send('Page.getInstallabilityErrors');
  const reales = (inst.installabilityErrors ?? []).filter((e) => e.errorId !== 'in-incognito'); // el contexto de Playwright es «incógnito»
  ok('Chrome no reporta ningún error de instalabilidad (salvo «in-incognito», propio del contexto de prueba)', reales.length === 0, JSON.stringify(inst.installabilityErrors));
  await cdp.detach();
  // Perfil normal (no incógnito): aquí Chrome debe decir 0 errores
  const perfil = fs.mkdtempSync(path.join(tmp, 'perfil-'));
  const pctx = await chromium.launchPersistentContext(perfil, { channel: 'chrome', headless: true });
  const pp = pctx.pages()[0] ?? (await pctx.newPage());
  await pp.goto(srv.url);
  await pp.evaluate(() => navigator.serviceWorker.ready);
  await pp.reload();
  const c2 = await pctx.newCDPSession(pp);
  const inst2 = await c2.send('Page.getInstallabilityErrors');
  ok('En un perfil normal de Chrome: INSTALABLE (0 errores de instalabilidad)', (inst2.installabilityErrors ?? []).length === 0, JSON.stringify(inst2.installabilityErrors ?? []));
  await pctx.close();

  const decl = urlsDeclaradas(), enCache = await urlsEnCache();
  const faltan = decl.filter((u) => !enCache.some((c) => c.startsWith(u)));
  ok(`Todos los archivos que declara el service worker (${decl.length}) están en la caché`, faltan.length === 0, faltan.length ? 'faltan: ' + faltan.join(', ') : `${enCache.length} entradas en caché`);
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { activo: r?.active?.state, alcance: r?.scope }; });
  ok('Service worker activo y con el alcance de la app', sw.activo === 'activated' && sw.alcance.endsWith(BASE), `${sw.activo} · ${sw.alcance}`);
  await page.reload();
  ok('Tras recargar, la página está controlada por el service worker', await page.evaluate(() => !!navigator.serviceWorker.controller));
});

// ═════════ 2. SIN INTERNET ═════════
await seccion('2. Funciona sin internet', async () => {
  await page.getByText('Crea tu contraseña maestra').waitFor();
  await page.locator('input[type=password]').nth(0).fill(MAESTRA);
  await page.locator('input[type=password]').nth(1).fill(MAESTRA);
  await page.getByRole('checkbox').check();
  await page.getByLabel('Tu pregunta personal').fill('Nombre completo de mi segunda nieta');
  await page.getByLabel('Respuesta', { exact: true }).fill('María José Pérez');
  await page.getByLabel('Repite la respuesta').fill('María José Pérez');
  await page.getByRole('button', { name: 'Crear bóveda' }).click();
  await page.getByLabel('Buscar por nombre').waitFor();
  await agregar({ nombre: 'Instagram', usuario: 'ana_ig', contrasena: 'Clave-IG-111' });
  await agregar({ nombre: 'Banco Azul', usuario: 'ana@correo.com', contrasena: 'Clave-Banco-222' });
  await page.getByRole('button', { name: /Bloquear/ }).click();

  registrarErrores = false; // sin red, Chrome registra errores de red inevitables al buscar actualizaciones
  await ctx.setOffline(true);
  await page.reload();
  const t = await texto();
  ok('SIN CONEXIÓN: recargar abre la app (no la página de error de Chrome)', t.includes('Desbloquear'), t.slice(0, 60).replace(/\n/g, ' '));
  await desbloquear();
  ok('SIN CONEXIÓN: desbloquea (Argon2/WebAssembly funciona) y lista las entradas', JSON.stringify(await filas()) === '["Banco Azul","Instagram"]');
  await agregar({ nombre: 'Netflix', usuario: 'ana', contrasena: 'Clave-NF-333' });
  ok('SIN CONEXIÓN: guarda una entrada nueva', (await filas()).includes('Netflix'));
  await abrirAjustes();
  const f = page.locator('form[aria-labelledby=t-exportar]');
  await f.getByLabel('Contraseña del respaldo').fill(PWB);
  await f.getByLabel('Repite la contraseña').fill(PWB);
  const [dl] = await Promise.all([page.waitForEvent('download'), f.getByRole('button', { name: 'Exportar respaldo' }).click()]);
  ok('SIN CONEXIÓN: exporta un respaldo', JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).formato === 'gestor-contrasenas-respaldo');
  await cerrarAjustes();
  const nueva = await ctx.newPage();
  await nueva.goto(srv.url);
  await nueva.getByText('Desbloquear').first().waitFor({ timeout: 15000 });
  ok('SIN CONEXIÓN: una pestaña nueva también abre la app (arranque en frío)', await nueva.getByText('Desbloquear').first().isVisible());
  await nueva.close();
  await ctx.setOffline(false);
  registrarErrores = true;
  await page.reload();
  await desbloquear();
  ok('Al volver la conexión todo sigue igual (3 entradas)', (await filas()).length === 3);
});

// ═════════ 3. CSP ESTRICTA Y SIN RECURSOS EXTERNOS ═════════
await seccion('3. CSP estricta activa en la versión compilada; sin recursos externos', async () => {
  const html = await (await fetch(srv.url)).text();
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
  const dir = Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v.join(' ')]));
  ok('El HTML publicado incluye la CSP', csp.length > 0);
  ok("default-src 'self', connect-src 'self', object-src 'none', base-uri 'none', form-action 'none'",
    dir['default-src'] === "'self'" && dir['connect-src'] === "'self'" && dir['object-src'] === "'none'" && dir['base-uri'] === "'none'" && dir['form-action'] === "'none'");
  ok("script-src solo 'self' + 'wasm-unsafe-eval' (sin unsafe-inline ni unsafe-eval)", dir['script-src'] === "'self' 'wasm-unsafe-eval'");
  ok("style-src 'self', manifest-src 'self', worker-src 'self'", dir['style-src'] === "'self'" && dir['manifest-src'] === "'self'" && dir['worker-src'] === "'self'");
  ok('La CSP no contiene comodines, http:, unsafe-inline ni unsafe-eval (wasm-unsafe-eval es solo para WebAssembly)', !/\*|http:|https:|unsafe-inline|unsafe-eval/.test(csp.replace(/wasm-unsafe-eval/g, '')));
  ok('El HTML no tiene scripts en línea ni controladores on…=', !/<script(?![^>]*\ssrc=)[^>]*>/i.test(html) && !/\son[a-z]+=/i.test(html));
  ok('El HTML y el CSS no referencian recursos externos', ![...html.matchAll(/(?:src|href)="(https?:)?\/\//g)].length && !/url\(\s*['"]?https?:/.test(fs.readdirSync(path.join(sitio, 'assets')).filter((a) => a.endsWith('.css')).map((a) => fs.readFileSync(path.join(sitio, 'assets', a), 'utf8')).join('')));

  // La CSP se aplica de verdad: intentos de violarla en la página real
  registrarErrores = false; // estos intentos provocan errores de consola a propósito
  const hojaEval = path.join(sitio, 'prueba-eval.js'); // script del PROPIO sitio (permitido por 'self') que intenta usar eval
  fs.writeFileSync(hojaEval, "try { eval('1'); window.__eval = 'PERMITIDO'; } catch (e) { window.__eval = 'bloqueado'; }");
  await page.evaluate(() => new Promise((ok, no) => { const s = document.createElement('script'); s.src = './prueba-eval.js'; s.onload = ok; s.onerror = no; document.body.append(s); }));
  const evalDesdeSitio = await page.evaluate(() => window.__eval);
  fs.rmSync(hojaEval);
  const r = await page.evaluate(async () => {
    const violaciones = [];
    document.addEventListener('securitypolicyviolation', (e) => violaciones.push(e.violatedDirective));
    const salida = {};
    try { await fetch('https://example.com/robo?x=1'); salida.fetch = 'PERMITIDO'; } catch { salida.fetch = 'bloqueado'; }
    const s = document.createElement('script'); s.textContent = 'window.__inyectado = 1'; document.body.append(s);
    salida.inline = window.__inyectado === 1 ? 'EJECUTADO' : 'bloqueado';
    const img = new Image(); img.src = 'https://example.com/pixel.png';
    await new Promise((ok) => setTimeout(ok, 800));
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://example.com/x.css'; document.head.append(css);
    const ext = document.createElement('script'); ext.src = 'https://example.com/x.js'; document.body.append(ext);
    await new Promise((ok) => setTimeout(ok, 800));
    salida.violaciones = [...new Set(violaciones)].sort();
    return salida;
  });
  ok('fetch a un sitio externo: bloqueado por la CSP', r.fetch === 'bloqueado');
  ok('Script en línea inyectado: NO se ejecuta', r.inline === 'bloqueado');
  ok('eval() ejecutado por un script del propio sitio: bloqueado (sin unsafe-eval)', evalDesdeSitio === 'bloqueado', String(evalDesdeSitio));
  ok('Imagen, hoja de estilo y script externos: la CSP los bloquea', ['connect-src', 'img-src', 'style-src-elem', 'script-src-elem'].every((d) => r.violaciones.includes(d)), r.violaciones.join(', '));
  registrarErrores = true;
});

// ═════════ 4. ACTUALIZAR NO BORRA LA BÓVEDA ═════════
await seccion('4. Una versión nueva no borra la bóveda', async () => {
  await abrirAjustes();
  await page.getByLabel('Bloquear tras').selectOption('10');
  const v1 = (await page.getByTestId('version').innerText());
  await cerrarAjustes();
  ok('Versión instalada: compilación v1', v1.includes('compilación v1'), v1);
  const antes = JSON.stringify(await registro());
  const filasAntes = JSON.stringify(await filas());

  publicar('v2'); // «publicar» la versión nueva en el servidor
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.getByText('Hay una versión nueva').waitFor({ timeout: 20000 });
  ok('Se detecta la versión nueva y se ofrece «Actualizar»', await page.getByRole('button', { name: 'Actualizar' }).isVisible());
  ok('No se cambia solo: la bóveda sigue desbloqueada hasta que el usuario acepta', (await filas()).length === 3 && (await page.getByLabel('Buscar por nombre').isVisible()));
  ok('Mientras tanto la bóveda guardada no cambia', JSON.stringify(await registro()) === antes);

  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Actualizar' }).click()]);
  await page.getByText('Desbloquear').first().waitFor({ timeout: 20000 });
  ok('Tras actualizar la app pide la maestra (queda bloqueada)', true);
  ok('La bóveda guardada es EXACTAMENTE la misma (byte a byte) tras la actualización', JSON.stringify(await registro()) === antes);
  await desbloquear();
  ok('Con la misma maestra se abre y estan las mismas entradas', JSON.stringify(await filas()) === filasAntes, (await filas()).join(', '));
  await abrirAjustes();
  const v2 = await page.getByTestId('version').innerText();
  ok('Ahora corre la compilación v2', v2.includes('compilación v2'), v2);
  ok('Los ajustes (bloqueo a 10 min) se conservaron', (await page.getByLabel('Bloquear tras').inputValue()) === '10');
  await cerrarAjustes();
  const cache = await page.evaluate(async () => {
    const out = [];
    for (const n of await caches.keys()) out.push({ n, k: (await (await caches.open(n)).keys()).length });
    return out;
  });
  ok('Solo queda una caché de precarga', cache.filter((c) => c.n.includes('precache')).length === 1, JSON.stringify(cache));
  const decl2 = urlsDeclaradas(), enCache2 = await urlsEnCache();
  const faltan2 = decl2.filter((u) => !enCache2.some((c) => c.startsWith(u)));
  ok(`Tras actualizar, la caché tiene TODOS los archivos de la v2 (${decl2.length})`, faltan2.length === 0, faltan2.length ? 'faltan: ' + faltan2.join(', ') : `${enCache2.length} entradas`);
  ok('…y ningún archivo sobrante de la v1', enCache2.every((c) => decl2.some((u) => c.startsWith(u))), enCache2.filter((c) => !decl2.some((u) => c.startsWith(u))).join(', '));

  registrarErrores = false;
  await ctx.setOffline(true);
  await page.reload();
  await desbloquear();
  await abrirAjustes();
  ok('SIN CONEXIÓN tras actualizar: abre la v2 con los datos', (await page.getByTestId('version').innerText()).includes('v2') && true);
  await cerrarAjustes();
  await ctx.setOffline(false);
  registrarErrores = true;
});

// ═════════ 5. NADA EXTERNO EN TODA LA SESIÓN ═════════
await seccion('5. Resumen de red de toda la sesión', async () => {
  const ajenas = externas.filter((u) => !u.startsWith('https://example.com')); // example.com son nuestros intentos de violar la CSP
  ok('Todas las peticiones fueron a nuestro propio servidor (ningún recurso externo)', ajenas.length === 0, ajenas.join(', ') || `orígenes: ${[...origenes].join(', ')}`);
  ok('Las peticiones externas que se intentaron a propósito (example.com) no salieron de la CSP', !srv.peticiones.some((p) => p.includes('example')));
  ok('Sin errores de consola/página', errores.length === 0, errores.slice(0, 3).join(' | '));
});

await browser.close();
await srv.cerrar();
fs.rmSync(tmp, { recursive: true, force: true });
const f = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - f}/${resultados.length} pruebas pasan`);
process.exit(f ? 1 : 0);
