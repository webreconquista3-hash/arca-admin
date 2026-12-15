// Tienda online: catálogo público, carrito → pedido, fotos de productos.
// Los pedidos NO descuentan stock ni entran a caja hasta que se convierten en venta desde el sistema.
const fs = require('fs');
const path = require('path');
const config = require('./config');
const store = require('./store');
const email = require('./email');

const S = () => store.get();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const txt = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const IVA = { 3: 0, 4: 0.105, 5: 0.21, 6: 0.27 };
const fotosDir = path.join(config.dataDir, 'fotos');
fs.mkdirSync(fotosDir, { recursive: true });

// Precio que ve el cliente: final (con IVA si el negocio es Responsable Inscripto).
const precioFinal = (p) => (S().negocio.condicion === 'ri' ? r2(p.precio * (1 + (IVA[p.iva] ?? 0.21))) : r2(p.precio));
const publicado = (p) => p.activo !== false && p.publicar && Number(p.precio) > 0;
const sinStock = (p) => p.tipo === 'producto' && Number(p.stock) <= 0;

function catalogo() {
  const t = S().tienda;
  return S().productos.filter(publicado).filter((p) => t.mostrarSinStock || !sinStock(p)).map((p) => ({
    id: p.id, nombre: p.nombre, precio: precioFinal(p), categoria: p.categoria || '', unidad: p.unidad || 'unidad',
    foto: p.foto ? `/fotos/${p.foto}` : '', descripcion: p.descripcionWeb || '', sinStock: sinStock(p),
    ...(t.mostrarStock && p.tipo === 'producto' ? { stock: p.stock } : {}),
  }));
}

function info() {
  const n = S().negocio; const t = S().tienda;
  return {
    activa: t.activa, nombre: t.titulo || n.nombre, descripcion: t.descripcion, whatsapp: String(t.whatsapp || '').replace(/\D/g, ''),
    direccion: n.direccion, telefono: n.telefono, email: n.email, horarios: t.horarios, color: t.color,
    retiro: t.retiro, envio: t.envio, costoEnvio: t.costoEnvio, envioGratisDesde: t.envioGratisDesde, zonaEnvio: t.zonaEnvio,
    pagos: t.pagos, datosTransferencia: t.datosTransferencia,
  };
}

// Límite simple de pedidos por IP (anti-spam).
const pedidosIp = new Map();
function limite(ip) {
  const ahora = Date.now();
  const l = (pedidosIp.get(ip) || []).filter((t) => ahora - t < 10 * 60000);
  if (l.length >= 6) throw new Error('Hiciste muchos pedidos seguidos. Esperá unos minutos o escribinos por WhatsApp.');
  l.push(ahora);
  pedidosIp.set(ip, l);
}

function crearPedido(b, ip) {
  const s = S(); const t = s.tienda;
  if (!t.activa) throw new Error('La tienda no está recibiendo pedidos en este momento');
  limite(ip);
  const nombre = txt(b.nombre, 80); const telefono = txt(b.telefono, 40); const mail = txt(b.email, 120);
  if (nombre.length < 2) throw new Error('Poné tu nombre');
  if (telefono.replace(/\D/g, '').length < 6) throw new Error('Poné un teléfono o WhatsApp para coordinar');
  if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error('El email no es válido');
  const entrega = b.entrega === 'envio' && t.envio ? 'envio' : t.retiro ? 'retiro' : 'envio';
  const direccion = txt(b.direccion, 200);
  if (entrega === 'envio' && direccion.length < 5) throw new Error('Poné la dirección de entrega');
  const pago = (t.pagos || []).includes(b.pago) ? b.pago : (t.pagos || [])[0] || 'A coordinar';
  const pedidos = new Map();
  for (const it of Array.isArray(b.items) ? b.items.slice(0, 100) : []) {
    const p = s.productos.find((x) => x.id === Number(it.id));
    if (!p || !publicado(p)) throw new Error('Un producto del carrito ya no está disponible. Actualizá la página.');
    const cantidad = Math.min(999, Math.max(0, Number(it.cantidad) || 0));
    if (!cantidad) continue;
    pedidos.set(p.id, { p, cantidad: (pedidos.get(p.id)?.cantidad || 0) + cantidad });
  }
  if (!pedidos.size) throw new Error('El carrito está vacío');
  const items = [];
  for (const { p, cantidad } of pedidos.values()) {
    if (t.controlarStock && p.tipo === 'producto' && cantidad > Number(p.stock)) throw new Error(Number(p.stock) > 0 ? `De "${p.nombre}" solo quedan ${p.stock}` : `"${p.nombre}" no tiene stock`);
    const pf = precioFinal(p);
    items.push({ productoId: p.id, nombre: p.nombre, cantidad, precio: p.precio, iva: p.iva, precioFinal: pf, subtotal: r2(pf * cantidad), unidad: p.unidad });
  }
  const subtotal = r2(items.reduce((a, i) => a + i.subtotal, 0));
  const envio = entrega === 'envio' && !(t.envioGratisDesde > 0 && subtotal >= t.envioGratisDesde) ? r2(t.costoEnvio) : 0;
  s.ultimos.pedido = (s.ultimos.pedido || 0) + 1;
  const ahora = new Date(Date.now() - 3 * 3600000).toISOString();
  const pedido = {
    id: store.id(), numero: s.ultimos.pedido, fecha: ahora.slice(0, 10), hora: ahora.slice(11, 16), estado: 'nuevo',
    cliente: { nombre, telefono, email: mail }, entrega, direccion, pago, nota: txt(b.nota, 500), items, subtotal, envio, total: r2(subtotal + envio),
  };
  s.pedidos.unshift(pedido);
  store.save();
  avisar(pedido);
  return pedido;
}

const $ = (x) => `$ ${Number(x || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function resumen(p) {
  return [
    `Pedido N° ${p.numero} — ${p.cliente.nombre}`,
    ...p.items.map((i) => `• ${i.cantidad} x ${i.nombre}: ${$(i.subtotal)}`),
    p.envio ? `Envío: ${$(p.envio)}` : '',
    `Total: ${$(p.total)}`,
    `${p.entrega === 'envio' ? `Envío a: ${p.direccion}` : 'Retira en el local'} · Pago: ${p.pago}`,
    p.nota ? `Nota: ${p.nota}` : '',
  ].filter(Boolean).join('\n');
}

// Aviso por mail al negocio y confirmación al cliente (si el mail está configurado). No frena el pedido si falla.
function avisar(p) {
  const e = S().email; const n = S().negocio;
  if (!e.activo) return;
  const dueño = n.email || e.usuario;
  email.aviso(e, dueño, `🛒 Nuevo pedido web N° ${p.numero} — ${$(p.total)}`, `${resumen(p)}\n\nTel: ${p.cliente.telefono}${p.cliente.email ? ` · ${p.cliente.email}` : ''}\n\nMirá el pedido en tu sistema → Pedidos web.`).catch(() => {});
  if (p.cliente.email) {
    const t = S().tienda;
    email.aviso(e, p.cliente.email, `Recibimos tu pedido N° ${p.numero} — ${n.nombre}`, `Hola ${p.cliente.nombre}, ¡gracias por tu compra! Te vamos a contactar para coordinar.\n\n${resumen(p)}${p.pago === 'Transferencia' && t.datosTransferencia ? `\n\nDatos para transferir:\n${t.datosTransferencia}` : ''}\n\n${n.nombre}${n.telefono ? ` · ${n.telefono}` : ''}`, n.nombre).catch(() => {});
  }
}

// Foto: data URL (jpg/png/webp) ya achicada en el navegador.
function guardarFoto(p, dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('La imagen tiene que ser JPG, PNG o WEBP');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) throw new Error('La imagen es muy pesada (máximo 3 MB)');
  borrarFoto(p);
  const nombre = `p${p.id}-${Date.now().toString(36)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(fotosDir, nombre), buf);
  p.foto = nombre;
}
function borrarFoto(p) {
  if (p.foto && /^[\w.-]+$/.test(p.foto)) fs.rmSync(path.join(fotosDir, p.foto), { force: true });
  delete p.foto;
}

module.exports = { catalogo, info, crearPedido, guardarFoto, borrarFoto, fotosDir, resumen, precioFinal };
