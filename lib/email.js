// Envío de la factura al cliente por mail (SMTP: el correo de Hostinger, Gmail, etc.).
const nodemailer = require('nodemailer');
const comprobante = require('./comprobante');
// Dirección que envía: el remitente solo si es un mail válido; si no, el usuario SMTP.
const desde = (e) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.remitente || '') ? e.remitente : e.usuario);

function transporte(e) {
  if (!e.host || !e.usuario || !e.clave) throw new Error('Configurá el correo en Configuración → Envío por mail');
  const port = Number(e.port) || 465;
  return nodemailer.createTransport({ host: e.host, port, secure: port === 465, auth: { user: e.usuario, pass: e.clave } });
}

const rellenar = (t, v, n) => String(t || '')
  .replace(/\{tipo\}/g, comprobante.titulo(v)).replace(/\{numero\}/g, comprobante.nro(v)).replace(/\{negocio\}/g, n.nombre)
  .replace(/\{cliente\}/g, v.cliente?.nombre || '').replace(/\{total\}/g, `$ ${Number(v.total).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`);

// Traduce los errores típicos de SMTP a algo entendible.
function amigable(er) {
  const m = String(er?.message || er);
  if (er?.code === 'EAUTH' || /auth|535|credentials/i.test(m)) return new Error('El servidor de correo rechazó el usuario o la contraseña del email');
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ESOCKET|ECONNECTION|getaddrinfo|timeout/i.test(m)) return new Error(`No se pudo conectar al servidor de correo (${e_host(m)}). Revisá servidor y puerto`);
  return er instanceof Error ? er : new Error(m);
}
const e_host = (m) => (m.match(/(\d+\.\d+\.\d+\.\d+:\d+|[\w.-]+\.\w+)/) || [''])[0] || 'revisá los datos';

async function enviar(e, datos) {
  try { await transporte(e).sendMail(datos); } catch (er) { throw amigable(er); }
}

async function enviarFactura(v, n, e, para) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(para || ''))) throw new Error('El cliente no tiene un email válido');
  const adjunto = await comprobante.pdf(v, n);
  const presu = v.tipo === 'Presupuesto';
  const asunto = presu ? 'Presupuesto N° {numero} de {negocio}' : e.asunto;
  const texto = rellenar(presu ? `Hola {cliente}, te enviamos el presupuesto que nos pediste (válido hasta el ${v.validoHasta}). Cualquier consulta, respondé este mail.` : e.mensaje, v, n);
  const nombre = `${comprobante.titulo(v)} ${comprobante.nro(v)}`;
  await enviar(e, {
    from: `"${n.nombre.replace(/"/g, '')}" <${desde(e)}>`,
    to: para,
    subject: rellenar(asunto, v, n),
    text: `${texto}\n\n${nombre} · Total ${rellenar('{total}', v, n)}${v.cae ? `\nCAE ${v.cae}` : ''}`,
    html: `<p>${texto.replace(/[<>&]/g, '').replace(/\n/g, '<br>')}</p><p><b>${nombre}</b><br>Total: <b>${rellenar('{total}', v, n)}</b>${v.cae ? `<br>CAE ${v.cae}` : ''}</p><p style="color:#888;font-size:12px">${n.nombre}${n.telefono ? ` · ${n.telefono}` : ''}</p>`,
    attachments: [{ filename: comprobante.archivo(v), content: adjunto }],
  });
}

async function probar(e, para) {
  await enviar(e, { from: desde(e), to: para, subject: 'Prueba de envío', text: 'Si te llegó este mail, el envío de facturas está funcionando.' });
}

// Aviso simple de texto (pedidos de la tienda).
async function aviso(e, para, asunto, texto, nombre) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(para || ''))) return;
  const de = desde(e);
  await enviar(e, { from: nombre ? `"${String(nombre).replace(/"/g, '')}" <${de}>` : de, to: para, subject: asunto, text: texto });
}

module.exports = { enviarFactura, probar, aviso };
