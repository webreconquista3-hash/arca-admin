// Comprobantes: factura (con QR de ARCA), venta sin factura y presupuesto.
// Formatos: HTML A4 (ver/imprimir), ticket angosto (impresora térmica 58/80 mm) y PDF (para mandar por mail).
const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');
const config = require('./config');
const { TIPOS } = require('./arca');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (x) => `$ ${Number(x || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nro = (v) => `${String(v.ptoVta ?? config.puntoVenta).padStart(5, '0')}-${String(v.numero).padStart(8, '0')}`;
const condicion = (n) => (n.condicion === 'ri' ? 'IVA Responsable Inscripto' : 'Responsable Monotributo');
const fiscal = (v) => Boolean(TIPOS[v.tipo]);
const titulo = (v) => (v.tipo === 'Presupuesto' ? 'Presupuesto' : fiscal(v) ? v.tipo : 'Comprobante de venta');
const letra = (v) => (fiscal(v) ? v.tipo.slice(-1) : 'X');
const leyenda = (v) => (v.tipo === 'Presupuesto' ? `Válido hasta el ${v.validoHasta || '-'}. No válido como factura.` : 'Documento no válido como factura');
const archivo = (v) => `${titulo(v).replace(/\s+/g, '-')}-${nro(v)}.pdf`;
const discrimina = (v) => ['Factura A', 'Factura B'].includes(v.tipo) || (v.tipo === 'Presupuesto' && v.iva > 0);
const fechaAR = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(f || '') ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : f || '');

function qrUrl(v) {
  const d = { ver: 1, fecha: v.fecha, cuit: Number(config.cuit), ptoVta: Number(v.ptoVta ?? config.puntoVenta), tipoCmp: TIPOS[v.tipo], nroCmp: Number(v.numero), importe: v.total, moneda: 'PES', ctz: 1, tipoDocRec: v.receptor?.DocTipo ?? 99, nroDocRec: v.receptor?.DocNro ?? 0, tipoCodAut: 'E', codAut: Number(v.cae) };
  return `https://www.arca.gob.ar/fe/qr/?p=${Buffer.from(JSON.stringify(d)).toString('base64')}`;
}
const botones = (v, otro) => `<div class="btns"><button onclick="print()">🖨 Imprimir</button>${otro}<a href="/api/${v.tipo === 'Presupuesto' ? 'presupuestos' : 'ventas'}/${v.id}/pdf" download>⇩ PDF</a></div>`;

async function html(v, n) {
  const ok = fiscal(v);
  const qr = ok ? await QRCode.toDataURL(qrUrl(v), { margin: 1, width: 150 }) : '';
  const iva = discrimina(v);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo(v))} ${nro(v)}</title><style>
body{font-family:Arial,sans-serif;max-width:800px;margin:24px auto;color:#111;font-size:13px}
.box{border:1px solid #333}.head{display:grid;grid-template-columns:1fr 70px 1fr}.head>div{padding:14px}
.letra{border-left:1px solid #333;border-right:1px solid #333;text-align:center;font-size:40px;font-weight:bold;padding:6px 0!important}
.letra small{display:block;font-size:10px;font-weight:normal}h2{margin:0 0 6px;font-size:20px}
.cli{border-top:1px solid #333;padding:12px 14px}table{width:100%;border-collapse:collapse;margin-top:10px}
th{background:#eee;text-align:left;padding:7px;border-bottom:1px solid #333}td{padding:7px;border-bottom:1px solid #ddd}
.r{text-align:right}.tot{margin-top:12px;text-align:right;font-size:15px}.tot b{font-size:20px}
.pie{display:flex;gap:16px;align-items:center;border-top:1px solid #333;padding:12px 14px;margin-top:14px}
.aviso{background:#fff3cd;padding:8px;text-align:center;margin-bottom:10px}
.btns{display:flex;gap:8px;margin:16px 0}.btns>*{padding:10px 16px;font-size:14px;cursor:pointer;border:1px solid #bbb;border-radius:8px;background:#fff;color:#111;text-decoration:none}
@media print{.btns{display:none}}
</style></head><body>
${botones(v, `<a href="?formato=ticket">🧾 Formato ticket</a>`)}
${v.demo ? '<div class="aviso">COMPROBANTE DE DEMOSTRACIÓN — SIN VALOR FISCAL</div>' : ''}
<div class="box">
<div class="head">
<div><h2>${esc(n.nombre)}</h2>${esc(n.direccion)}<br>${esc(n.telefono)} ${esc(n.email)}${ok ? `<br><b>${condicion(n)}</b>` : ''}</div>
<div class="letra">${letra(v)}<small>${ok ? `COD. ${String(TIPOS[v.tipo]).padStart(3, '0')}` : 'NO FISCAL'}</small></div>
<div><h2>${esc(titulo(v).toUpperCase())}</h2>N° <b>${nro(v)}</b><br>Fecha: ${fechaAR(v.fecha)}${ok ? `<br>CUIT: ${esc(config.cuit)}${n.inicioActividades ? `<br>Inicio de actividades: ${fechaAR(n.inicioActividades)}` : ''}` : `<br><small>${esc(leyenda(v))}</small>`}</div>
</div>
<div class="cli"><b>Cliente:</b> ${esc(v.cliente?.nombre)}${v.cliente?.cuit ? ` &nbsp; <b>${v.receptor?.DocTipo === 96 ? 'DNI' : 'CUIT'}:</b> ${esc(v.cliente.cuit)}` : ''}<br>${ok ? `<b>Condición IVA:</b> ${esc(v.cliente?.condicionIva)} &nbsp; ` : ''}<b>${v.tipo === 'Presupuesto' ? 'Forma de pago' : 'Condición de venta'}:</b> ${esc(v.medioPago)}${v.cliente?.direccion ? `<br><b>Domicilio:</b> ${esc(v.cliente.direccion)}` : ''}</div>
<div style="padding:0 14px 14px">
<table><thead><tr><th>Descripción</th><th class="r">Cant.</th><th class="r">Precio unit.</th>${iva ? '<th class="r">IVA</th>' : ''}<th class="r">Subtotal</th></tr></thead><tbody>
${v.items.map((d) => `<tr><td>${esc(d.nombre)}</td><td class="r">${d.cantidad} ${esc(d.unidad || '')}</td><td class="r">${$(d.precio)}</td>${iva ? `<td class="r">${$(d.imp)}</td>` : ''}<td class="r">${$(d.base)}</td></tr>`).join('')}
</tbody></table>
<div class="tot">${iva ? `Neto gravado: ${$(v.neto)}<br>IVA: ${$(v.iva)}<br>` : ''}TOTAL: <b>${$(v.total)}</b></div>
${v.tipo === 'Presupuesto' && v.nota ? `<p><b>Observaciones:</b> ${esc(v.nota)}</p>` : ''}
</div>
${ok ? `<div class="pie"><img src="${qr}" width="110" height="110" alt="QR ARCA"><div><b>CAE N°:</b> ${esc(v.cae)}<br><b>Vencimiento CAE:</b> ${fechaAR(v.vencimiento)}<br><small>Comprobante autorizado por ARCA</small></div></div>` : `<div class="pie"><small>${esc(leyenda(v))}</small></div>`}
</div></body></html>`;
}

// Ticket para impresora térmica: ancho 80 mm (por defecto) o 58 mm.
async function ticket(v, n, ancho) {
  const mm = String(ancho) === '58' ? 58 : 80;
  const ok = fiscal(v);
  const qr = ok ? await QRCode.toDataURL(qrUrl(v), { margin: 0, width: 160 }) : '';
  const iva = discrimina(v);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket ${nro(v)}</title><style>
@page{size:${mm}mm auto;margin:0}
body{width:${mm - 6}mm;margin:0 auto;padding:3mm 0;font-family:"Courier New",monospace;font-size:${mm === 58 ? 10 : 11.5}px;color:#000;line-height:1.3}
.c{text-align:center}.r{text-align:right}h1{font-size:1.35em;margin:0}hr{border:0;border-top:1px dashed #000;margin:5px 0}
table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1px 0}.tot{font-size:1.4em;font-weight:bold}
img{width:${mm === 58 ? 30 : 36}mm;height:auto}
.btns{display:flex;gap:6px;justify-content:center;margin:8px 0;font-family:Arial}.btns>*{padding:6px 10px;font-size:12px;border:1px solid #bbb;border-radius:6px;background:#fff;color:#111;text-decoration:none;cursor:pointer}
@media print{.btns{display:none}}
</style></head><body>
${botones(v, `<a href="?formato=ticket&ancho=${mm === 80 ? 58 : 80}">${mm === 80 ? '58 mm' : '80 mm'}</a><a href="?">A4</a>`)}
<div class="c"><h1>${esc(n.nombre)}</h1>${n.direccion ? `${esc(n.direccion)}<br>` : ''}${n.telefono ? `Tel. ${esc(n.telefono)}<br>` : ''}${ok ? `CUIT ${esc(config.cuit)}<br>${condicion(n)}` : ''}</div>
<hr>
<div class="c"><b>${esc(titulo(v).toUpperCase())} ${ok ? `"${letra(v)}" (${String(TIPOS[v.tipo]).padStart(3, '0')})` : ''}</b><br>N° ${nro(v)}<br>${fechaAR(v.fecha)}</div>
${v.demo ? '<div class="c"><b>** DEMO - SIN VALOR FISCAL **</b></div>' : ''}
<hr>
${v.cliente?.nombre && v.cliente.nombre !== 'Consumidor Final' ? `Cliente: ${esc(v.cliente.nombre)}<br>${v.cliente.cuit ? `${v.receptor?.DocTipo === 96 ? 'DNI' : 'CUIT'}: ${esc(v.cliente.cuit)}<br>` : ''}${ok ? `${esc(v.cliente.condicionIva)}<br>` : ''}<hr>` : ok ? 'A Consumidor Final<hr>' : ''}
<table>${v.items.map((d) => `<tr><td colspan="2">${esc(d.nombre)}</td></tr><tr><td>${d.cantidad} x ${$(d.precio)}</td><td class="r">${$(d.base)}</td></tr>`).join('')}</table>
<hr>
${iva ? `<table><tr><td>Neto</td><td class="r">${$(v.neto)}</td></tr><tr><td>IVA</td><td class="r">${$(v.iva)}</td></tr></table>` : ''}
<table><tr><td class="tot">TOTAL</td><td class="r tot">${$(v.total)}</td></tr><tr><td>${v.tipo === 'Presupuesto' ? 'Forma de pago' : 'Pago'}</td><td class="r">${esc(v.medioPago)}</td></tr></table>
<hr>
${ok ? `<div class="c"><img src="${qr}" alt="QR"><br>CAE ${esc(v.cae)}<br>Vto. CAE ${fechaAR(v.vencimiento)}</div>` : `<div class="c">${esc(leyenda(v))}</div>`}
<div class="c" style="margin-top:6px">¡Gracias por su compra!</div>
</body></html>`;
}

async function pdf(v, n) {
  const ok = fiscal(v);
  const qr = ok ? await QRCode.toBuffer(qrUrl(v), { margin: 1, width: 220 }) : null;
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const partes = [];
  doc.on('data', (c) => partes.push(c));
  const fin = new Promise((res) => doc.on('end', () => res(Buffer.concat(partes))));
  const W = doc.page.width - 80; const X = 40;
  const iva = discrimina(v);
  let y = 40;

  if (v.demo) {
    doc.rect(X, y, W, 20).fill('#fff3cd').fillColor('#7a5b00').fontSize(9).text('COMPROBANTE DE DEMOSTRACIÓN — SIN VALOR FISCAL', X, y + 6, { width: W, align: 'center' });
    y += 28;
  }
  // Encabezado
  doc.lineWidth(1).strokeColor('#333').rect(X, y, W, 110).stroke();
  const mid = X + W / 2;
  doc.rect(mid - 28, y, 56, 56).stroke();
  doc.fillColor('#111').font('Helvetica-Bold').fontSize(30).text(letra(v), mid - 28, y + 8, { width: 56, align: 'center' });
  doc.font('Helvetica').fontSize(7).text(ok ? `COD. ${String(TIPOS[v.tipo]).padStart(3, '0')}` : 'NO FISCAL', mid - 28, y + 43, { width: 56, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(14).text(n.nombre || '', X + 10, y + 12, { width: W / 2 - 50 });
  doc.font('Helvetica').fontSize(9).text([n.direccion, [n.telefono, n.email].filter(Boolean).join('  '), ok ? condicion(n) : ''].filter(Boolean).join('\n'), X + 10, doc.y + 4, { width: W / 2 - 50 });
  doc.font('Helvetica-Bold').fontSize(14).text(titulo(v).toUpperCase(), mid + 40, y + 12, { width: W / 2 - 50 });
  doc.font('Helvetica').fontSize(9).text(`N° ${nro(v)}\nFecha: ${fechaAR(v.fecha)}${ok ? `\nCUIT: ${config.cuit}${n.inicioActividades ? `\nInicio de actividades: ${fechaAR(n.inicioActividades)}` : ''}` : `\n${leyenda(v)}`}`, mid + 40, doc.y + 4, { width: W / 2 - 50 });
  y += 110;
  // Cliente
  doc.rect(X, y, W, 48).stroke();
  doc.fontSize(9).font('Helvetica-Bold').text('Cliente: ', X + 10, y + 9, { continued: true }).font('Helvetica').text(`${v.cliente?.nombre || ''}${v.cliente?.cuit ? `    ${v.receptor?.DocTipo === 96 ? 'DNI' : 'CUIT'}: ${v.cliente.cuit}` : ''}`);
  doc.font('Helvetica-Bold').text(ok ? 'Condición IVA: ' : 'Forma de pago: ', X + 10, y + 22, { continued: true }).font('Helvetica').text(ok ? `${v.cliente?.condicionIva || ''}    Condición de venta: ${v.medioPago}` : v.medioPago);
  if (v.cliente?.direccion) doc.font('Helvetica-Bold').text('Domicilio: ', X + 10, y + 35, { continued: true }).font('Helvetica').text(v.cliente.direccion);
  y += 60;
  // Tabla
  const cols = iva ? [['Descripción', 0.42, 'left'], ['Cant.', 0.12, 'right'], ['Precio unit.', 0.16, 'right'], ['IVA', 0.13, 'right'], ['Subtotal', 0.17, 'right']] : [['Descripción', 0.5, 'left'], ['Cant.', 0.14, 'right'], ['Precio unit.', 0.18, 'right'], ['Subtotal', 0.18, 'right']];
  const fila = (vals, bold) => {
    let cx = X;
    const alto = Math.max(16, doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).heightOfString(vals[0], { width: W * cols[0][1] - 10 }) + 6);
    vals.forEach((t, i) => { doc.text(t, cx + 5, y + 4, { width: W * cols[i][1] - 10, align: cols[i][2] }); cx += W * cols[i][1]; });
    y += alto;
    doc.moveTo(X, y).lineTo(X + W, y).strokeColor(bold ? '#333' : '#ddd').stroke();
  };
  doc.rect(X, y, W, 18).fill('#eeeeee').fillColor('#111');
  fila(cols.map((c) => c[0]), true);
  for (const d of v.items) {
    if (y > 700) { doc.addPage(); y = 40; }
    fila(iva ? [d.nombre, `${d.cantidad} ${d.unidad || ''}`, $(d.precio), $(d.imp), $(d.base)] : [d.nombre, `${d.cantidad} ${d.unidad || ''}`, $(d.precio), $(d.base)]);
  }
  y += 10;
  doc.font('Helvetica').fontSize(10);
  if (iva) { doc.text(`Neto gravado: ${$(v.neto)}`, X, y, { width: W, align: 'right' }); doc.text(`IVA: ${$(v.iva)}`, X, doc.y, { width: W, align: 'right' }); }
  doc.font('Helvetica-Bold').fontSize(15).text(`TOTAL: ${$(v.total)}`, X, iva ? doc.y + 4 : y, { width: W, align: 'right' });
  if (v.tipo === 'Presupuesto' && v.nota) doc.font('Helvetica').fontSize(9).text(`Observaciones: ${v.nota}`, X, doc.y + 10, { width: W });
  // Pie
  y = Math.max(doc.y + 20, 640);
  if (y > 740) { doc.addPage(); y = 40; }
  doc.moveTo(X, y).lineTo(X + W, y).strokeColor('#333').stroke();
  if (ok) {
    doc.image(qr, X, y + 10, { width: 90 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111').text(`CAE N°: ${v.cae}`, X + 105, y + 30);
    doc.text(`Vencimiento CAE: ${fechaAR(v.vencimiento)}`, X + 105, doc.y + 3);
    doc.font('Helvetica').fontSize(8).text('Comprobante autorizado por ARCA', X + 105, doc.y + 3);
  } else {
    doc.font('Helvetica').fontSize(9).fillColor('#111').text(leyenda(v), X, y + 12, { width: W, align: 'center' });
  }
  doc.end();
  return fin;
}

module.exports = { html, ticket, pdf, nro, titulo, archivo, fiscal };
