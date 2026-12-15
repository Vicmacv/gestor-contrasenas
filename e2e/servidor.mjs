// Servidor estático que imita GitHub Pages: sirve bajo una subcarpeta, con caché de 10 min, sin cabeceras de seguridad.
// Lee del disco en cada petición (para poder «publicar» una versión nueva en caliente).
// CLI: node e2e/servidor.mjs <carpeta> [base=/gestor-contrasenas/] [puerto=4180]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};

export function servir({ dir, base = '/gestor-contrasenas/', puerto = 4180 }) {
  const peticiones = [];
  const servidor = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    peticiones.push(pathname);
    if (pathname === base.slice(0, -1)) { res.writeHead(301, { location: base }); return res.end(); }
    if (!pathname.startsWith(base)) { res.writeHead(404); return res.end('no encontrado'); }
    let rel = decodeURIComponent(pathname.slice(base.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const archivo = path.resolve(dir, rel);
    if (!archivo.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      return res.end('<h1>404</h1>');
    }
    res.writeHead(200, {
      'content-type': TIPOS[path.extname(archivo)] ?? 'application/octet-stream',
      'cache-control': 'max-age=600',
    });
    res.end(fs.readFileSync(archivo));
  });
  return new Promise((ok) =>
    servidor.listen(puerto, '127.0.0.1', () =>
      ok({ url: `http://localhost:${puerto}${base}`, origen: `http://localhost:${puerto}`, peticiones, cerrar: () => new Promise((r) => servidor.close(r)) }),
    ),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, base = '/gestor-contrasenas/', puerto = '4180'] = process.argv.slice(2);
  const s = await servir({ dir, base, puerto: Number(puerto) });
  console.log('sirviendo', s.url);
}
