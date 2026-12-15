// Genera la clave privada y el CSR para pedir el certificado en ARCA (WSASS).
// Uso: npm run csr -- <CUIT> "<Razón social>" [alias]
// El alias (CN) debe coincidir con el alias del certificado en ARCA.
// No necesita openssl: funciona igual en Windows, Mac y Linux.
const fs = require('fs');
const path = require('path');
const forge = require('node-forge');

const cuit = String(process.argv[2] || '').replace(/\D/g, '');
const empresa = process.argv[3] || 'Mi Empresa';
const alias = process.argv[4] || 'arcaadmin';
if (cuit.length !== 11) {
  console.error('Indicá un CUIT válido de 11 dígitos. Ej: npm run csr -- 20123456789 "Mi Empresa"');
  process.exit(1);
}

const dir = path.resolve(__dirname, '..', 'certs');
fs.mkdirSync(dir, { recursive: true });
const keyFile = path.join(dir, 'clave.key');
const csrFile = path.join(dir, 'pedido.csr');

if (fs.existsSync(keyFile)) {
  console.error(`Ya existe ${keyFile}. Si querés generar otra, borrala primero (perderías la anterior).`);
  process.exit(1);
}

console.log('Generando clave RSA 2048 (puede tardar unos segundos)...');
const keys = forge.pki.rsa.generateKeyPair(2048);
const csr = forge.pki.createCertificationRequest();
csr.publicKey = keys.publicKey;
csr.setSubject([
  { shortName: 'C', value: 'AR' },
  { shortName: 'O', value: empresa },
  { shortName: 'CN', value: alias },
  { type: '2.5.4.5', value: `CUIT ${cuit}` }, // serialNumber
]);
csr.sign(keys.privateKey, forge.md.sha256.create());

fs.writeFileSync(keyFile, forge.pki.privateKeyToPem(keys.privateKey));
const csrPem = forge.pki.certificationRequestToPem(csr);
fs.writeFileSync(csrFile, csrPem);

console.log(`\nListo. Clave privada: certs/clave.key  (NO la compartas ni la subas a GitHub)`);
console.log('CSR guardado en certs/pedido.csr. Copiá esto y pegalo en WSASS:\n');
console.log(csrPem);
