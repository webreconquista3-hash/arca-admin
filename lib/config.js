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

module.exports = {
  demo: (process.env.DEMO ?? 'true').toLowerCase() !== 'false',
  cuit: process.env.CUIT || '20111111112',
  puntoVenta: Number(process.env.PUNTO_VENTA || 1),
  cert: process.env.CERT || '',
  key: process.env.KEY || '',
  production: (process.env.PRODUCTION ?? 'false').toLowerCase() === 'true',
  port: Number(process.env.PORT || 3000),
};
