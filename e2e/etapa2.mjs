// Prueba automatizada de la etapa 2 (entradas, búsqueda, categorías). Uso: node e2e/etapa2.mjs [url]
import { chromium } from 'playwright-core';

const url = process.argv[2] ?? 'http://localhost:5173/';
const MAESTRA = 'maestra de prueba 2026';
const resultados = [];
const ok = (n, c, d = '') => { resultados.push(!!c); console.log(`${c ? 'PASA ' : 'FALLA'}  ${n}${d ? '  -> ' + d : ''}`); };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext()).newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => m.type() === 'error' && errores.push(m.text() + ' ' + (m.location().url ?? '')));
const texto = () => page.locator('body').innerText();
const esperar = (t) => page.getByText(t, { exact: false }).first().waitFor({ timeout: 15000 });
const filas = () => page.locator('.fila .nombre').allInnerTexts();

async function agregar({ nombre, usuario, contrasena, url: u = '', notas = '', categoria }) {
  await page.getByRole('button', { name: /Nueva/ }).click();
  await page.getByLabel('Nombre de la app o sitio').fill(nombre);
  await page.getByLabel('Usuario o correo').fill(usuario);
  await page.getByLabel('Contraseña', { exact: true }).fill(contrasena);
  await page.getByLabel('URL').fill(u);
  await page.getByLabel('Categoría').selectOption(categoria);
  await page.getByLabel('Notas').fill(notas);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByLabel('Buscar por nombre').waitFor(); // al guardar vuelve a la lista
}
async function desbloquear() {
  await esperar('Desbloquear');
  await page.locator('input[type=password]').fill(MAESTRA);
  await page.getByRole('button', { name: 'Desbloquear' }).click();
  await esperar('Mis contraseñas');
}

await page.goto(url);
await page.evaluate(() => { localStorage.clear(); return indexedDB.deleteDatabase('gestor-contrasenas'); });
await page.reload();

// Crear bóveda
await esperar('Crea tu contraseña maestra');
await page.locator('input[type=password]').nth(0).fill(MAESTRA);
await page.locator('input[type=password]').nth(1).fill(MAESTRA);
await page.getByRole('checkbox').check();
await page.getByLabel('Tu pregunta personal').fill('Nombre completo de mi segunda nieta');
await page.getByLabel('Respuesta', { exact: true }).fill('María José Pérez');
await page.getByLabel('Repite la respuesta').fill('María José Pérez');
await page.getByRole('button', { name: 'Crear bóveda' }).click();
await esperar('Mis contraseñas');
ok('Bóveda nueva muestra mensaje de lista vacía', (await texto()).includes('Aún no tienes entradas'));

// Validación nombre vacío
await page.getByRole('button', { name: /Nueva/ }).click();
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
ok('No deja guardar sin nombre', (await texto()).includes('Escribe el nombre'));
await page.getByRole('button', { name: 'Cancelar', exact: true }).click();

// Agregar 4 entradas
await agregar({ nombre: 'Instagram', usuario: 'ana_ig', contrasena: 'Clave-IG-111', url: 'https://instagram.com', categoria: 'Redes' });
ok('Al guardar una cuenta nueva vuelve a la lista, lista para agregar otra', (await page.getByRole('button', { name: /Nueva/ }).isVisible()) && (await page.getByLabel('Buscar por nombre').inputValue()) === '' && (await page.getByLabel('Nombre de la app o sitio').count()) === 0 && (await page.getByTestId('contrasena').count()) === 0 && (await filas()).includes('Instagram'));
await page.getByRole('button', { name: /Instagram/ }).click();
ok('Abrir la entrada muestra su detalle', (await texto()).includes('Instagram') && (await texto()).includes('ana_ig'));
ok('La contraseña está oculta por defecto', (await page.getByTestId('contrasena').innerText()) === '••••••••' && !(await texto()).includes('Clave-IG-111'));
await page.getByRole('button', { name: 'Ver', exact: true }).click();
ok('«Ver» muestra la contraseña', (await page.getByTestId('contrasena').innerText()) === 'Clave-IG-111');
await page.getByRole('button', { name: 'Ocultar', exact: true }).click();
ok('«Ocultar» la vuelve a esconder', (await page.getByTestId('contrasena').innerText()) === '••••••••');
ok('URL http(s) es enlace seguro', await page.locator('a[href="https://instagram.com/"][rel~=noopener]').count() === 1);
await page.getByRole('button', { name: '← Volver' }).click();

await agregar({ nombre: 'Banco Azul', usuario: 'ana@correo.com', contrasena: 'Clave-Banco-222', categoria: 'Bancos', notas: 'Token en el cajón' });
await agregar({ nombre: 'Café Central', usuario: 'ana', contrasena: 'Clave-Cafe-333', categoria: 'Compras' });
await agregar({ nombre: 'Sitio raro', usuario: 'x', contrasena: 'p', url: 'javascript:alert(1)', categoria: 'Otros' });
await page.getByRole('button', { name: /Sitio raro/ }).click();
ok('URL javascript: NO se vuelve enlace', await page.locator('a[href^="javascript"]').count() === 0 && await page.locator('dd a').count() === 0);
await page.getByRole('button', { name: '← Volver' }).click();

const todas = await filas();
ok('Lista ordenada alfabéticamente', JSON.stringify(todas) === JSON.stringify(['Banco Azul', 'Café Central', 'Instagram', 'Sitio raro']), todas.join(', '));
ok('La lista nunca muestra contraseñas', !(await texto()).includes('Clave-'));

// Búsqueda
await page.getByLabel('Buscar por nombre').fill('cafe');
ok('Búsqueda ignora acentos y mayúsculas («cafe» → Café Central)', JSON.stringify(await filas()) === '["Café Central"]');
await page.getByLabel('Buscar por nombre').fill('zzz');
ok('Búsqueda sin resultados avisa', (await texto()).includes('Nada coincide'));
await page.getByLabel('Buscar por nombre').fill('');

// Categorías
await page.getByRole('button', { name: 'Bancos', exact: true }).click();
ok('Filtro por categoría (Bancos)', JSON.stringify(await filas()) === '["Banco Azul"]');
await page.getByLabel('Buscar por nombre').fill('insta');
ok('Búsqueda + categoría se combinan (sin resultados)', (await texto()).includes('Nada coincide'));
await page.getByLabel('Buscar por nombre').fill('');
await page.getByRole('button', { name: 'Todas', exact: true }).click();
ok('«Todas» quita el filtro', (await filas()).length === 4);

// Editar
await page.getByRole('button', { name: /Instagram/ }).click();
await page.getByRole('button', { name: 'Editar' }).click();
ok('Editar precarga los datos', (await page.getByLabel('Nombre de la app o sitio').inputValue()) === 'Instagram' && (await page.getByLabel('Usuario o correo').inputValue()) === 'ana_ig');
await page.getByLabel('Nombre de la app o sitio').fill('Instagram Pro');
await page.getByLabel('Contraseña', { exact: true }).fill('Nueva-IG-999');
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
await page.getByRole('button', { name: '← Volver' }).waitFor();
await page.getByRole('button', { name: 'Ver', exact: true }).click();
ok('Editar guarda los cambios', (await texto()).includes('Instagram Pro') && (await page.getByTestId('contrasena').innerText()) === 'Nueva-IG-999');
await page.getByRole('button', { name: '← Volver' }).click();

// Persistencia: bloquear, desbloquear, recargar
await page.getByRole('button', { name: /Bloquear/ }).click();
ok('Al bloquear no queda ninguna entrada en pantalla', !(await texto()).includes('Instagram'));
await desbloquear();
ok('Tras bloquear y desbloquear, las 4 entradas siguen ahí', (await filas()).length === 4);
await page.reload();
await desbloquear();
ok('Tras recargar y desbloquear, siguen las entradas editadas', (await filas()).includes('Instagram Pro') && (await filas()).length === 4);

// Eliminar con confirmación
await page.getByRole('button', { name: /Sitio raro/ }).click();
await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
ok('Eliminar pide confirmación', await page.getByRole('alertdialog').isVisible());
await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
ok('Cancelar NO elimina', await page.getByRole('button', { name: 'Editar' }).isVisible());
await page.getByRole('button', { name: 'Eliminar', exact: true }).click();
await page.getByRole('button', { name: 'Sí, eliminar' }).click();
await page.getByLabel('Buscar por nombre').waitFor();
ok('Confirmar elimina la entrada', JSON.stringify((await filas())) === '["Banco Azul","Café Central","Instagram Pro"]', (await filas()).join(', '));
await page.reload();
await desbloquear();
ok('La eliminación persiste tras recargar', (await filas()).length === 3);

// Lo guardado está cifrado y con IV nuevo
const reg = await page.evaluate(async () => {
  const db = await new Promise((res) => { const r = indexedDB.open('gestor-contrasenas'); r.onsuccess = () => res(r.result); });
  return new Promise((res) => { const r = db.transaction('kv').objectStore('kv').get('boveda'); r.onsuccess = () => res(r.result); });
});
const volcado = JSON.stringify(reg);
ok('Nada en claro en IndexedDB (ni nombres, usuarios, contraseñas ni notas)',
  !['Instagram', 'Banco', 'Clave-', 'Nueva-IG', 'ana@correo', 'cajón', MAESTRA].some((s) => volcado.includes(s)));
ok('Sin errores de consola/página', errores.length === 0, errores.join(' | '));

await browser.close();
const f = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - f}/${resultados.length} pruebas pasan`);
process.exit(f ? 1 : 0);
