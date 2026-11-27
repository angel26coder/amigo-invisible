/*
 * Servidor para probar la app en tu compu (no se usa en Vercel).
 *
 *   npm start   →   http://localhost:3000
 *
 * Sirve los archivos de la carpeta public/ y manda /api/amigo a la misma
 * función que usa Vercel. Sin base de datos configurada, guarda todo en
 * memoria: al cerrar el servidor se borra.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const handler = require('./api/amigo');
const db = require('./api/_lib/db');

const PUERTO = Number(process.env.PORT) || 3000;
const CARPETA = path.join(__dirname, 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const servidor = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (pathname === '/api/amigo') return handler(req, res);

  const archivo = path.normalize(path.join(CARPETA, pathname === '/' ? 'index.html' : pathname));
  if (!archivo.startsWith(CARPETA)) {
    res.statusCode = 403;
    return res.end('Prohibido');
  }
  fs.readFile(archivo, (err, contenido) => {
    if (err) {
      res.statusCode = 404;
      return res.end('No encontrado');
    }
    res.setHeader('Content-Type', TIPOS[path.extname(archivo)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.end(contenido);
  });
});

servidor.listen(PUERTO, () => {
  console.log(`Amigo Invisible corriendo en http://localhost:${PUERTO}`);
  if (db.usaMemoria()) console.log('Base de datos: en memoria (se borra al cerrar).');
});
