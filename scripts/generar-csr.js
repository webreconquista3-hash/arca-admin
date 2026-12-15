// Genera la clave privada y el CSR para pedir el certificado en ARCA.
// Uso: npm run csr -- <CUIT> "<Razón social>" [alias]
// El alias (CN) debe coincidir con el alias del certificado en ARCA.
// Alternativa más simple: Configuración → Facturación ARCA, dentro de la app.
const fs = require('fs');
const path = require('path');
const { generarCSR } = require('../lib/certificado');

const [cuit, empresa = 'Mi Empresa', alias = 'facturacion'] = process.argv.slice(2);
const dir = path.resolve(__dirname, '..', 'certs');
const keyFile = path.join(dir, 'clave.key');
if (fs.existsSync(keyFile)) {
  console.error(`Ya existe ${keyFile}. Si querés generar otra, movela primero (perderías la anterior).`);
  process.exit(1);
}
try {
  console.log('Generando clave RSA 2048 (puede tardar unos segundos)...');
  const { keyPem, csrPem } = generarCSR({ cuit, empresa, alias });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyFile, keyPem);
  fs.writeFileSync(path.join(dir, 'pedido.csr'), csrPem);
  console.log('\nListo. Clave privada: certs/clave.key  (NO la compartas ni la subas a GitHub)');
  console.log('CSR guardado en certs/pedido.csr. Subilo a ARCA:\n');
  console.log(csrPem);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
