const path = require('path');
const fs = require('fs');

// Carga .env simple, sin dependencias extra.
const envPath = path.resolve(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w-]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const env = process.env;
const dataDir = path.resolve(env.DATA_DIR || path.resolve(__dirname, '..', 'data'));
const arcaDir = path.join(dataDir, 'arca');

// CERT y KEY aceptan: la ruta a un archivo (ej. certs/cert.crt),
// o el contenido PEM en una sola línea con \n (útil en variables de Hostinger).
function pem(valor) {
  const v = String(valor || '').trim();
  if (!v) return '';
  if (!v.includes('-----BEGIN')) {
    const ruta = path.resolve(__dirname, '..', v);
    if (fs.existsSync(ruta)) return fs.readFileSync(ruta, 'utf8');
    throw new Error(`No encuentro el archivo de certificado/clave: ${v}`);
  }
  return v.replace(/\\n/g, '\n');
}
const leer = (f) => (fs.existsSync(path.join(arcaDir, f)) ? fs.readFileSync(path.join(arcaDir, f), 'utf8') : '');

// Dos formas de configurar ARCA:
//  1) Variables de entorno / .env (CERT, KEY, CUIT...): tienen prioridad.
//  2) Desde la app (Configuración → ARCA): se guarda en DATA_DIR/arca y en el estado.
const porEnv = () => Boolean(env.CERT || env.KEY);
const arcaApp = () => require('./store').get().arca || {};

module.exports = {
  dataDir,
  arcaDir,
  porEnv,
  get demo() {
    if (env.DEMO !== undefined && env.DEMO !== '') return env.DEMO.toLowerCase() !== 'false';
    return !(arcaApp().activo && this.cert && this.key);
  },
  get cuit() { return String(env.CUIT || arcaApp().cuit || '20111111112').replace(/\D/g, ''); },
  get puntoVenta() { return Number(env.PUNTO_VENTA || arcaApp().puntoVenta || 1); },
  get cert() { return porEnv() ? pem(env.CERT) : leer('certificado.crt'); },
  get key() { return porEnv() ? pem(env.KEY) : leer('clave.key'); },
  get production() {
    if (env.PRODUCTION !== undefined && env.PRODUCTION !== '') return env.PRODUCTION.toLowerCase() === 'true';
    return arcaApp().produccion !== false;
  },
  port: Number(env.PORT || 3000),
};
