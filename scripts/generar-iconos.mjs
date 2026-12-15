// Genera los PNG de la PWA a partir del mismo candado del favicon, usando Chrome. Uso: node scripts/generar-iconos.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const candado = (r, escala) => `
  <g transform="translate(32 32) scale(${escala}) translate(-32 -32)">
    <rect x="16" y="29" width="32" height="22" rx="4" fill="#fff"/>
    <path d="M22 29v-6a10 10 0 0 1 20 0v6" fill="none" stroke="#fff" stroke-width="5"/>
    <circle cx="32" cy="40" r="3.5" fill="#2457d6"/>
  </g>`;
// "any": esquinas redondeadas. "maskable": todo el cuadrado azul y el candado dentro de la zona segura (80 %).
const svg = (tipo) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
  ${tipo === 'redondeado' ? '<rect width="64" height="64" rx="14" fill="#2457d6"/>' : '<rect width="64" height="64" fill="#2457d6"/>'}
  ${candado(0, tipo === 'redondeado' ? 1 : 0.78)}
</svg>`;

const iconos = [
  ['public/pwa-192x192.png', 192, 'redondeado'],
  ['public/pwa-512x512.png', 512, 'redondeado'],
  ['public/pwa-maskable-512x512.png', 512, 'completo'],
  ['public/apple-touch-icon.png', 180, 'completo'], // iOS aplica su propia máscara
];
const b = await chromium.launch({ channel: 'chrome', headless: true });
for (const [ruta, tam, tipo] of iconos) {
  const p = await b.newPage({ viewport: { width: tam, height: tam } });
  await p.setContent(`<body style="margin:0;background:transparent">${svg(tipo)}</body>`);
  fs.writeFileSync(ruta, await p.screenshot({ omitBackground: true, type: 'png' }));
  await p.close();
  console.log('generado', ruta);
}
await b.close();
