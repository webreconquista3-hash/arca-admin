const path = require('path');
const fs = require('fs');

// Carga .env simple, sin dependencias extra.
const envPath = path.resolve(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w-]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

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

module.exports = {
  demo: (process.env.DEMO ?? 'true').toLowerCase() !== 'false',
  cuit: String(process.env.CUIT || '20111111112').replace(/\D/g, ''),
  puntoVenta: Number(process.env.PUNTO_VENTA || 1),
  cert: pem(process.env.CERT),
  key: pem(process.env.KEY),
  production: (process.env.PRODUCTION ?? 'false').toLowerCase() === 'true',
  port: Number(process.env.PORT || 3000),
};
