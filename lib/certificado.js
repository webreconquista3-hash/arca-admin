// Clave privada, pedido de certificado (CSR) y validación del certificado de ARCA.
// Usa node-forge: no necesita openssl, funciona igual en Windows, Mac, Linux y Hostinger.
const forge = require('node-forge');

function generarCSR({ cuit, empresa, alias }) {
  cuit = String(cuit || '').replace(/\D/g, '');
  if (cuit.length !== 11) throw new Error('El CUIT debe tener 11 dígitos');
  alias = String(alias || '').trim().toLowerCase();
  if (!/^[a-z0-9]{3,20}$/.test(alias)) throw new Error('El alias debe tener de 3 a 20 letras o números, sin espacios');
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = keys.publicKey;
  csr.setSubject([
    { shortName: 'C', value: 'AR' },
    // Sin tildes ni ñ: ARCA rechaza el pedido si el nombre tiene caracteres especiales.
    { shortName: 'O', value: (String(empresa || '').normalize('NFD').replace(/[^A-Za-z0-9 .,-]/g, '').replace(/\s+/g, ' ').trim() || 'Mi negocio').slice(0, 60) },
    { shortName: 'CN', value: alias },
    { type: '2.5.4.5', value: `CUIT ${cuit}` }, // serialNumber
  ]);
  csr.sign(keys.privateKey, forge.md.sha256.create());
  return { keyPem: forge.pki.privateKeyToPem(keys.privateKey), csrPem: forge.pki.certificationRequestToPem(csr) };
}

function validarCertificado(certPem, keyPem, cuit) {
  let cert;
  try {
    cert = forge.pki.certificateFromPem(String(certPem).trim());
  } catch {
    throw new Error('El archivo no es un certificado válido. Subí el .crt que descargaste de ARCA.');
  }
  const key = forge.pki.privateKeyFromPem(keyPem);
  if (!key.n.equals(cert.publicKey.n)) {
    throw new Error('Ese certificado no corresponde al último pedido (CSR) generado en esta app. Generá el pedido acá, subilo a ARCA y descargá el certificado nuevo.');
  }
  const serial = cert.subject.attributes.find((a) => a.type === '2.5.4.5')?.value || '';
  const cuitCert = serial.replace(/\D/g, '');
  if (cuit && cuitCert && cuitCert !== String(cuit).replace(/\D/g, '')) throw new Error(`El certificado es del CUIT ${cuitCert}, no del ${cuit}`);
  if (cert.validity.notAfter < new Date()) throw new Error('El certificado está vencido');
  return {
    alias: cert.subject.getField('CN')?.value || '',
    vence: cert.validity.notAfter.toISOString().slice(0, 10),
    emisor: cert.issuer.getField('CN')?.value || '',
  };
}

module.exports = { generarCSR, validarCertificado };
