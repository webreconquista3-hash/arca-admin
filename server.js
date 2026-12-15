const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const config = require('./lib/config');
const store = require('./lib/store');
const arca = require('./lib/arca');
const ejemplo = require('./lib/ejemplo');
const certificado = require('./lib/certificado');
const comprobante = require('./lib/comprobante');
const email = require('./lib/email');
const importar = require('./lib/importar');
const tienda = require('./lib/tienda');

const app = express();
// Detrás del proxy de Hostinger, la IP real del visitante viene en X-Forwarded-For.
app.set('trust proxy', 'loopback, linklocal, uniquelocal');
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

const S = () => store.get();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const hoy = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const ok = (res, data = {}) => res.json({ ok: true, ...data });
const fail = (res, e, code = 400) => res.status(code).json({ ok: false, error: e.message || String(e) });
const err = (msg) => { throw new Error(msg); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ruta = (fn) => async (req, res) => { try { await fn(req, res); } catch (e) { fail(res, e); } };

// ---------- Sesiones y usuarios ----------
const sesiones = new Map();
const intentos = new Map();
const DURACION = 12 * 3600 * 1000;

const hash = (clave, salt) => crypto.scryptSync(String(clave), salt, 64).toString('hex');
function crearUsuario({ nombre, usuario, clave, rol }) {
  usuario = String(usuario || '').trim().toLowerCase();
  if (!usuario || !/^[a-z0-9._-]{3,30}$/.test(usuario)) err('Usuario inválido: usá de 3 a 30 letras o números, sin espacios');
  if (String(clave || '').length < 6) err('La contraseña debe tener al menos 6 caracteres');
  if (S().usuarios.some((u) => u.usuario === usuario)) err('Ese usuario ya existe');
  const salt = crypto.randomBytes(16).toString('hex');
  const u = { id: store.id(), nombre: String(nombre || usuario).trim(), usuario, rol: rol === 'empleado' ? 'empleado' : 'admin', salt, hash: hash(clave, salt) };
  S().usuarios.push(u);
  return u;
}
const publico = (u) => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol });

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((c) => c[0]));
}
function usuarioDe(req) {
  const s = sesiones.get(cookies(req).sid);
  if (!s || s.exp < Date.now()) return null;
  s.exp = Date.now() + DURACION;
  return S().usuarios.find((u) => u.id === s.uid) || null;
}
function abrirSesion(res, u) {
  const sid = crypto.randomBytes(32).toString('hex');
  sesiones.set(sid, { uid: u.id, exp: Date.now() + DURACION });
  // Secure solo si la conexión es HTTPS (Hostinger pasa x-forwarded-proto); en http local la cookie no se guardaría.
  const https = res.req.secure || String(res.req.headers['x-forwarded-proto'] || '').startsWith('https');
  res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DURACION / 1000}${https ? '; Secure' : ''}`);
}

app.get('/api/sesion', (req, res) => {
  const u = usuarioDe(req);
  ok(res, { configurado: S().negocio.configurado && S().usuarios.length > 0, usuario: u && publico(u), demo: config.demo, rubros: Object.fromEntries(Object.entries(store.RUBROS).map(([k, v]) => [k, v.nombre])) });
});

app.post('/api/setup', ruta((req, res) => {
  if (S().usuarios.length) err('La app ya está configurada');
  const { negocio = {}, usuario = {}, cargarEjemplo } = req.body;
  if (!String(negocio.nombre || '').trim()) err('Poné el nombre de tu negocio');
  const rubro = store.RUBROS[negocio.rubro] ? negocio.rubro : 'otro';
  const preset = store.RUBROS[rubro];
  const s = S();
  s.negocio = { ...s.negocio, nombre: String(negocio.nombre).trim(), rubro, condicion: negocio.condicion === 'ri' ? 'ri' : 'monotributo', direccion: negocio.direccion || '', telefono: negocio.telefono || '', email: negocio.email || '', inicioActividades: negocio.inicioActividades || '', configurado: true };
  s.categoriasGasto = preset.gastos.map(([nombre, tipo]) => ({ id: store.id(), nombre, tipo }));
  s.unidades = [...preset.unidades];
  const u = crearUsuario({ ...usuario, rol: 'admin' });
  if (cargarEjemplo && config.demo) ejemplo.cargar(store, rubro);
  store.save();
  abrirSesion(res, u);
  ok(res, { usuario: publico(u) });
}));

app.post('/api/login', ruta((req, res) => {
  const ip = req.ip;
  const it = intentos.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - it.t > 15 * 60000) { it.n = 0; it.t = Date.now(); }
  if (it.n >= 10) err('Demasiados intentos. Esperá 15 minutos.');
  const u = S().usuarios.find((x) => x.usuario === String(req.body.usuario || '').trim().toLowerCase());
  const valido = u && crypto.timingSafeEqual(Buffer.from(hash(req.body.clave || '', u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
  if (!valido) { it.n += 1; intentos.set(ip, it); err('Usuario o contraseña incorrectos'); }
  intentos.delete(ip);
  abrirSesion(res, u);
  ok(res, { usuario: publico(u) });
}));

app.post('/api/logout', (req, res) => {
  sesiones.delete(cookies(req).sid);
  res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
  ok(res);
});

// ---------- Tienda online (público, sin sesión) ----------
app.get('/api/tienda', (req, res) => {
  const t = S().tienda;
  const u = usuarioDe(req);
  // Con la tienda apagada, solo el dueño la puede ver (vista previa).
  if (!t.activa && !(u && u.rol === 'admin')) return ok(res, { activa: false, nombre: t.titulo || S().negocio.nombre });
  const productos = tienda.catalogo();
  ok(res, { ...tienda.info(), vistaPrevia: !t.activa, productos, categorias: [...new Set(productos.map((p) => p.categoria).filter(Boolean))].sort() });
});
app.post('/api/tienda/pedido', ruta((req, res) => {
  if (req.body.web) return ok(res, { numero: 0, total: 0 }); // campo trampa para robots
  const p = tienda.crearPedido(req.body, req.ip);
  ok(res, { numero: p.numero, total: p.total, resumen: tienda.resumen(p) });
}));
app.get('/fotos/:archivo', (req, res) => {
  const f = String(req.params.archivo);
  if (!/^[\w.-]+\.(jpg|png|webp)$/.test(f)) return res.status(404).end();
  const archivo = path.join(tienda.fotosDir, f);
  if (!fs.existsSync(archivo)) return res.status(404).end();
  res.setHeader('Cache-Control', 'public, max-age=604800');
  res.sendFile(archivo);
});

// Todo lo que sigue requiere sesión.
app.use('/api', (req, res, next) => {
  const u = usuarioDe(req);
  if (!u) return fail(res, new Error('Iniciá sesión'), 401);
  req.usuario = u;
  next();
});
const soloAdmin = (req, res, next) => (req.usuario.rol === 'admin' ? next() : fail(res, new Error('Solo el administrador puede hacer esto'), 403));

// ---------- Estado ----------
app.get('/api/estado', (req, res) => {
  const s = S();
  const { clave, ...correo } = s.email;
  ok(res, {
    ...s,
    usuarios: s.usuarios.map(publico),
    email: { ...correo, tieneClave: Boolean(clave) },
    yo: publico(req.usuario),
    config: { demo: config.demo, cuit: config.cuit, puntoVenta: config.puntoVenta, produccion: config.production, porEnv: config.porEnv(), tieneCert: Boolean(config.cert), envDemo: process.env.DEMO !== undefined && process.env.DEMO !== '' },
    rubros: Object.fromEntries(Object.entries(store.RUBROS).map(([k, v]) => [k, v.nombre])),
    hoy: hoy(),
  });
});

app.get('/api/arca/estado', ruta(async (req, res) => ok(res, await arca.estado())));

// ---------- Conectar ARCA desde la app ----------
const archivoArca = (f) => path.join(config.arcaDir, f);
const noPorEnv = (req, res, next) => (config.porEnv() ? fail(res, new Error('ARCA está configurado por variables de entorno (.env / Hostinger). Cambialo ahí.')) : next());

app.post('/api/arca/pedido', soloAdmin, noPorEnv, ruta((req, res) => {
  const a = S().arca;
  const cuit = String(req.body.cuit || '').replace(/\D/g, '');
  const { keyPem, csrPem } = certificado.generarCSR({ cuit, empresa: S().negocio.nombre, alias: req.body.alias });
  fs.mkdirSync(config.arcaDir, { recursive: true });
  // La clave nueva queda "pendiente" hasta que suban el certificado: no pisa la que ya funciona.
  fs.writeFileSync(archivoArca('clave-pendiente.key'), keyPem, { mode: 0o600 });
  fs.writeFileSync(archivoArca('pedido.csr'), csrPem);
  Object.assign(a, { cuit, alias: String(req.body.alias).trim().toLowerCase(), puntoVenta: Math.max(1, Number(req.body.puntoVenta) || 1), produccion: req.body.produccion !== false, pedidoGenerado: hoy() });
  store.save();
  ok(res, { csr: csrPem });
}));

app.get('/api/arca/pedido.csr', soloAdmin, (req, res) => {
  if (!fs.existsSync(archivoArca('pedido.csr'))) return res.status(404).send('Primero generá el pedido');
  res.setHeader('Content-Disposition', `attachment; filename="pedido-${S().arca.alias || 'arca'}.csr"`);
  res.type('text/plain').send(fs.readFileSync(archivoArca('pedido.csr')));
});

async function activarArca() {
  const a = S().arca;
  a.activo = true;
  try {
    const r = await arca.estado();
    if (!r.ok) throw new Error(r.mensaje);
    store.save();
    return r.mensaje;
  } catch (e) {
    a.activo = false;
    store.save();
    const m = String(e.message || e);
    let ayuda = '';
    if (/no autorizado|not authorized|coe\.notAuthorized|computador no autorizado/i.test(m)) ayuda = ' Falta autorizar el certificado para "Facturación Electrónica" en el Administrador de Relaciones de ARCA.';
    else if (/punto de venta/i.test(m)) ayuda = ' Creá el punto de venta para "Web Services" en ARCA (Puntos de venta → ABM) y poné ese número.';
    else if (/certificado|cert/i.test(m)) ayuda = ' Revisá que el certificado sea del ambiente correcto (producción o pruebas).';
    throw new Error(`ARCA respondió: ${m}.${ayuda}`);
  }
}

app.post('/api/arca/certificado', soloAdmin, noPorEnv, ruta(async (req, res) => {
  const a = S().arca;
  const certPem = String(req.body.cert || '');
  // Probamos con la clave pendiente (pedido nuevo) y, si no, con la actual (re-subida del mismo certificado).
  let usada = null; let info = null; let ultimoError = null;
  for (const f of ['clave-pendiente.key', 'clave.key']) {
    if (!fs.existsSync(archivoArca(f))) continue;
    try { info = certificado.validarCertificado(certPem, fs.readFileSync(archivoArca(f), 'utf8'), a.cuit); usada = f; break; } catch (e) { ultimoError = e; }
  }
  if (!usada) throw ultimoError || new Error('Primero generá el pedido de certificado (CSR) en esta pantalla');
  fs.writeFileSync(archivoArca('certificado.crt'), certPem.trim() + '\n');
  if (usada === 'clave-pendiente.key') fs.renameSync(archivoArca('clave-pendiente.key'), archivoArca('clave.key'));
  fs.rmSync(path.join(config.dataDir, 'tickets'), { recursive: true, force: true }); // ticket viejo de ARCA
  Object.assign(a, { vence: info.vence, alias: a.alias || info.alias.toLowerCase(), produccion: !/homo|test/i.test(info.emisor) });
  store.save();
  const mensaje = await activarArca();
  ok(res, { mensaje, vence: info.vence });
}));

app.put('/api/arca', soloAdmin, noPorEnv, ruta(async (req, res) => {
  const a = S().arca;
  if (req.body.puntoVenta) a.puntoVenta = Math.max(1, Number(req.body.puntoVenta) || 1);
  if (req.body.activo === false) { a.activo = false; store.save(); return ok(res, { mensaje: 'Volviste a modo demostración' }); }
  if (!config.cert || !config.key) throw new Error('Todavía no subiste el certificado');
  ok(res, { mensaje: await activarArca() });
}));

// ---------- Envío por mail ----------
app.put('/api/email', soloAdmin, ruta((req, res) => {
  const e = S().email;
  const b = req.body;
  Object.assign(e, { activo: Boolean(b.activo), auto: Boolean(b.auto), host: txt(b.host), port: Number(b.port) || 465, usuario: txt(b.usuario), remitente: txt(b.remitente), asunto: txt(b.asunto) || e.asunto, mensaje: txt(b.mensaje) || e.mensaje });
  if (b.clave) e.clave = String(b.clave);
  store.save();
  ok(res);
}));
app.post('/api/email/probar', soloAdmin, ruta(async (req, res) => {
  await email.probar(S().email, txt(req.body.para) || S().email.usuario);
  ok(res);
}));
async function mandarFactura(v, para) {
  try {
    await email.enviarFactura(v, S().negocio, S().email, para);
    v.email = { enviado: new Date().toISOString(), para };
  } catch (e) {
    v.email = { error: String(e.message || e), para };
  }
  store.save();
  return v.email;
}
app.post('/api/:col(ventas|presupuestos)/:id/email', ruta(async (req, res) => {
  const v = S()[req.params.col].find((x) => x.id === Number(req.params.id)) || err('Comprobante no encontrado');
  if (!S().email.activo) err('Activá el envío por mail en Configuración');
  const r = await mandarFactura(v, txt(req.body.para) || v.cliente?.email);
  if (r.error) err(r.error);
  ok(res, { email: r });
}));

// ---------- ABM genérico ----------
const txt = (v) => String(v ?? '').trim();
const num = (v) => r2(v);
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : hoy());
const ESQUEMAS = {
  clientes: (b) => ({ nombre: txt(b.nombre) || err('El nombre es obligatorio'), cuit: txt(b.cuit), condicionIva: txt(b.condicionIva) || 'Consumidor Final', telefono: txt(b.telefono), email: txt(b.email), direccion: txt(b.direccion), notas: txt(b.notas), limiteCredito: num(b.limiteCredito) }),
  proveedores: (b) => ({ nombre: txt(b.nombre) || err('El nombre es obligatorio'), cuit: txt(b.cuit), telefono: txt(b.telefono), email: txt(b.email), direccion: txt(b.direccion), rubro: txt(b.rubro), notas: txt(b.notas) }),
  productos: (b) => ({ nombre: txt(b.nombre) || err('El nombre es obligatorio'), codigo: txt(b.codigo), tipo: b.tipo === 'servicio' ? 'servicio' : 'producto', categoria: txt(b.categoria), unidad: txt(b.unidad) || 'unidad', costo: num(b.costo), precio: num(b.precio), iva: [3, 4, 5, 6].includes(Number(b.iva)) ? Number(b.iva) : 5, stockMin: num(b.stockMin), activo: b.activo !== false, publicar: b.publicar === true || b.publicar === 'si', descripcionWeb: txt(b.descripcionWeb).slice(0, 500) }),
  categoriasGasto: (b) => ({ nombre: txt(b.nombre) || err('El nombre es obligatorio'), tipo: b.tipo === 'fijo' ? 'fijo' : 'variable' }),
  gastos: (b) => {
    const cat = S().categoriasGasto.find((c) => c.id === Number(b.categoriaId)) || err('Elegí una categoría');
    const monto = num(b.monto); if (monto <= 0) err('El monto debe ser mayor a cero');
    const medioPago = medio(b.medioPago);
    const proveedorId = Number(b.proveedorId) || null;
    if (medioPago === 'Cuenta corriente' && !proveedorId) err('Para dejarlo en cuenta corriente elegí el proveedor');
    return { fecha: fecha(b.fecha), categoriaId: cat.id, categoria: cat.nombre, descripcion: txt(b.descripcion), monto, medioPago, proveedorId, comprobante: txt(b.comprobante) };
  },
  gastosFijos: (b) => {
    const cat = S().categoriasGasto.find((c) => c.id === Number(b.categoriaId)) || err('Elegí una categoría');
    const monto = num(b.monto); if (monto <= 0) err('El monto debe ser mayor a cero');
    return { categoriaId: cat.id, categoria: cat.nombre, descripcion: txt(b.descripcion), monto, medioPago: medio(b.medioPago), dia: Math.min(28, Math.max(1, Number(b.dia) || 1)) };
  },
  cobros: (b) => {
    const c = S().clientes.find((x) => x.id === Number(b.clienteId)) || err('Elegí el cliente');
    const monto = num(b.monto); if (monto <= 0) err('El monto debe ser mayor a cero');
    const m = medio(b.medioPago); if (m === 'Cuenta corriente') err('Elegí cómo te pagó');
    return { fecha: fecha(b.fecha), clienteId: c.id, cliente: c.nombre, monto, medioPago: m, nota: txt(b.nota) };
  },
  pagos: (b) => {
    const p = S().proveedores.find((x) => x.id === Number(b.proveedorId)) || err('Elegí el proveedor');
    const monto = num(b.monto); if (monto <= 0) err('El monto debe ser mayor a cero');
    const m = medio(b.medioPago); if (m === 'Cuenta corriente') err('Elegí cómo pagaste');
    return { fecha: fecha(b.fecha), proveedorId: p.id, proveedor: p.nombre, monto, medioPago: m, nota: txt(b.nota) };
  },
  movimientos: (b) => {
    const monto = num(b.monto); if (monto <= 0) err('El monto debe ser mayor a cero');
    const m = medio(b.medioPago); if (m === 'Cuenta corriente') err('Elegí efectivo, banco u otro medio');
    return { fecha: fecha(b.fecha), tipo: b.tipo === 'egreso' ? 'egreso' : 'ingreso', concepto: txt(b.concepto) || err('Poné un concepto'), monto, medioPago: m };
  },
};
const SOLO_ADMIN = new Set(['categoriasGasto', 'gastosFijos']);
function medio(m) {
  return S().mediosPago.includes(m) ? m : 'Efectivo';
}

for (const col of Object.keys(ESQUEMAS)) {
  const guard = SOLO_ADMIN.has(col) ? soloAdmin : (req, res, next) => next();
  app.post(`/api/${col}`, guard, ruta((req, res) => {
    const x = { id: store.id(), ...ESQUEMAS[col](req.body), creado: new Date().toISOString(), usuario: req.usuario.nombre };
    if (col === 'productos') x.stock = num(req.body.stock);
    S()[col].unshift(x);
    store.save();
    ok(res, { item: x });
  }));
  app.put(`/api/${col}/:id`, guard, ruta((req, res) => {
    const lista = S()[col];
    const i = lista.findIndex((x) => x.id === Number(req.params.id));
    if (i < 0) err('No encontrado');
    lista[i] = { ...lista[i], ...ESQUEMAS[col]({ ...lista[i], ...req.body }) };
    store.save();
    ok(res, { item: lista[i] });
  }));
  app.delete(`/api/${col}/:id`, guard, ruta((req, res) => {
    const id = Number(req.params.id);
    if (col === 'clientes' && S().ventas.some((v) => v.clienteId === id)) err('Ese cliente tiene ventas: no se puede borrar');
    if (col === 'proveedores' && S().compras.some((c) => c.proveedorId === id)) err('Ese proveedor tiene compras: no se puede borrar');
    if (col === 'categoriasGasto' && S().gastos.some((g) => g.categoriaId === id)) err('La categoría tiene gastos cargados: no se puede borrar');
    if (col === 'productos' && S().ventas.some((v) => (v.items || []).some((it) => it.productoId === id))) {
      const p = S().productos.find((x) => x.id === id);
      if (p) p.activo = false;
      store.save();
      return ok(res, { desactivado: true });
    }
    S()[col] = S()[col].filter((x) => x.id !== id);
    store.save();
    ok(res);
  }));
}

// Ítems de una venta o presupuesto (con datos del producto si existe).
function itemsDe(lista, s) {
  return (lista || []).map((it) => {
    const p = s.productos.find((x) => x.id === Number(it.productoId));
    return {
      productoId: p?.id || null,
      nombre: txt(it.nombre) || p?.nombre || err('Hay un ítem sin descripción'),
      tipo: p?.tipo || (it.tipo === 'producto' ? 'producto' : 'servicio'),
      unidad: p?.unidad || txt(it.unidad) || 'unidad',
      cantidad: Number(it.cantidad) || err('Revisá las cantidades'),
      precio: num(it.precio),
      costo: num(p ? p.costo : it.costo),
      iva: Number(it.iva || p?.iva || 5),
    };
  });
}
const SIN_FACTURA = 'Sin factura';

// ---------- Ventas (factura electrónica) ----------
let emitiendo = Promise.resolve();
app.post('/api/ventas', ruta(async (req, res) => {
  const b = req.body;
  const s = S();
  const cli = b.clienteId ? s.clientes.find((c) => c.id === Number(b.clienteId)) : null;
  const cliente = cli ? { nombre: cli.nombre, cuit: cli.cuit, condicionIva: cli.condicionIva, direccion: cli.direccion, email: cli.email } : { nombre: 'Consumidor Final', cuit: '', condicionIva: 'Consumidor Final', email: txt(b.email) };
  const medioPago = medio(b.medioPago);
  if (medioPago === 'Cuenta corriente' && !cli) err('Para vender en cuenta corriente elegí un cliente');
  const items = itemsDe(b.items, s);
  const tipo = b.tipo || (s.negocio.condicion === 'monotributo' ? 'Factura C' : 'Factura B');
  if (s.negocio.condicion === 'monotributo' && !['Factura C', SIN_FACTURA].includes(tipo)) err('Como monotributista solo podés emitir Factura C');
  const presupuesto = b.presupuestoId ? s.presupuestos.find((p) => p.id === Number(b.presupuestoId)) : null;
  const pedidoWeb = b.pedidoId ? s.pedidos.find((p) => p.id === Number(b.pedidoId)) : null;
  let f;
  if (tipo === SIN_FACTURA) {
    // Venta sin factura: no va a ARCA, pero cuenta como ingreso, descuenta stock y entra a caja.
    f = arca.calcular({ tipo, cliente, items });
    if (!items.length) err('Agregá al menos un producto o servicio');
    if (f.total <= 0) err('El total debe ser mayor a cero');
    s.ultimos.interno = (s.ultimos.interno || 0) + 1;
    Object.assign(f, { numero: s.ultimos.interno, ptoVta: 0, fecha: arca.fechaHoy().fecha, cae: '', vencimiento: '', demo: false, receptor: arca.documentoReceptor(cliente) });
  } else {
    // Una factura a la vez, para que la numeración de ARCA no choque.
    const turno = emitiendo.then(() => arca.emitir({ tipo, cliente, items }, store));
    emitiendo = turno.catch(() => {});
    f = await turno;
  }
  const venta = {
    id: store.id(), fecha: f.fecha, tipo: f.tipo, numero: f.numero, ptoVta: f.ptoVta, cae: f.cae, vencimiento: f.vencimiento, demo: f.demo,
    clienteId: cli?.id || null, cliente, receptor: f.receptor, items: f.detalle, neto: f.neto, iva: f.iva, total: f.total, costo: f.costo,
    medioPago, nota: txt(b.nota), usuario: req.usuario.nombre, creado: new Date().toISOString(),
  };
  for (const it of venta.items) {
    const p = s.productos.find((x) => x.id === it.productoId);
    if (p && p.tipo === 'producto') p.stock = r2((p.stock || 0) - it.cantidad);
  }
  if (presupuesto) { presupuesto.estado = 'vendido'; presupuesto.ventaId = venta.id; venta.presupuestoId = presupuesto.id; }
  if (pedidoWeb) { pedidoWeb.estado = 'vendido'; pedidoWeb.ventaId = venta.id; venta.pedidoId = pedidoWeb.id; }
  s.ventas.unshift(venta);
  store.save();
  // Envío automático por mail (opcional): no frena la venta si el correo falla.
  const para = txt(b.email) || cliente.email;
  if (s.email.activo && s.email.auto && para) await mandarFactura(venta, para);
  ok(res, { venta });
}));

// ---------- Presupuestos (no son venta: no tocan stock ni caja hasta convertirlos) ----------
app.post('/api/presupuestos', ruta(async (req, res) => {
  const b = req.body;
  const s = S();
  const cli = b.clienteId ? s.clientes.find((c) => c.id === Number(b.clienteId)) : null;
  const cliente = cli ? { nombre: cli.nombre, cuit: cli.cuit, condicionIva: cli.condicionIva, direccion: cli.direccion, email: cli.email } : { nombre: txt(b.clienteNombre) || 'Consumidor Final', cuit: '', condicionIva: 'Consumidor Final', email: txt(b.email) };
  const items = itemsDe(b.items, s);
  if (!items.length) err('Agregá al menos un producto o servicio');
  // Si se va a facturar A o B, el presupuesto ya muestra el IVA.
  const f = arca.calcular({ tipo: ['Factura A', 'Factura B'].includes(b.tipo) ? b.tipo : 'Presupuesto', cliente, items });
  if (f.total <= 0) err('El total debe ser mayor a cero');
  s.ultimos.presupuesto = (s.ultimos.presupuesto || 0) + 1;
  const dias = Math.max(1, Number(b.validez) || 15);
  const fechaP = arca.fechaHoy().fecha;
  const p = {
    id: store.id(), tipo: 'Presupuesto', numero: s.ultimos.presupuesto, ptoVta: 0, fecha: fechaP,
    validoHasta: new Date(Date.parse(fechaP) + dias * 86400000).toISOString().slice(0, 10), tipoFactura: b.tipo || '',
    clienteId: cli?.id || null, cliente, receptor: arca.documentoReceptor(cliente), items: f.detalle, neto: f.neto, iva: f.iva, total: f.total, costo: f.costo,
    medioPago: medio(b.medioPago), nota: txt(b.nota), estado: 'pendiente', usuario: req.usuario.nombre, creado: new Date().toISOString(),
  };
  s.presupuestos.unshift(p);
  store.save();
  const para = txt(b.email) || cliente.email;
  if (b.enviar && s.email.activo && para) await mandarFactura(p, para);
  ok(res, { presupuesto: p });
}));
app.delete('/api/presupuestos/:id', ruta((req, res) => {
  S().presupuestos = S().presupuestos.filter((p) => p.id !== Number(req.params.id));
  store.save();
  ok(res);
}));

// ---------- Transferencia entre cajas / billeteras (ej. de Mercado Pago a Efectivo) ----------
app.post('/api/transferencias', ruta((req, res) => {
  const b = req.body;
  const desde = medio(b.desde); const hacia = medio(b.hacia);
  if (desde === hacia) err('Elegí dos cuentas distintas');
  if ([desde, hacia].includes('Cuenta corriente')) err('La cuenta corriente no es una caja');
  const monto = num(b.monto); if (monto <= 0) err('El monto debe ser mayor a cero');
  const base = { fecha: fecha(b.fecha), monto, transferencia: true, usuario: req.usuario.nombre, creado: new Date().toISOString() };
  const nota = txt(b.nota) ? ` · ${txt(b.nota)}` : '';
  S().movimientos.unshift(
    { id: store.id(), ...base, tipo: 'egreso', medioPago: desde, concepto: `Transferencia a ${hacia}${nota}` },
    { id: store.id(), ...base, tipo: 'ingreso', medioPago: hacia, concepto: `Transferencia desde ${desde}${nota}` },
  );
  store.save();
  ok(res);
}));

// ---------- Medios de pago y billeteras ----------
app.put('/api/medios-pago', soloAdmin, ruta((req, res) => {
  const lista = (Array.isArray(req.body.mediosPago) ? req.body.mediosPago : []).map(txt).filter(Boolean).map((m) => m.slice(0, 40));
  S().mediosPago = [...new Set(['Efectivo', ...lista.filter((m) => m !== 'Cuenta corriente'), 'Cuenta corriente'])];
  store.save();
  ok(res, { mediosPago: S().mediosPago });
}));

// ---------- Compras (suman stock y actualizan costo) ----------
app.post('/api/compras', ruta((req, res) => {
  const b = req.body;
  const s = S();
  const prov = s.proveedores.find((p) => p.id === Number(b.proveedorId)) || err('Elegí el proveedor');
  const items = (b.items || []).map((it) => {
    const p = s.productos.find((x) => x.id === Number(it.productoId)) || err('Elegí el producto en cada fila');
    const cantidad = Number(it.cantidad); if (!(cantidad > 0)) err('Revisá las cantidades');
    return { productoId: p.id, nombre: p.nombre, cantidad, costo: num(it.costo), subtotal: r2(cantidad * num(it.costo)) };
  });
  if (!items.length) err('Agregá al menos un producto');
  const compra = { id: store.id(), fecha: fecha(b.fecha), proveedorId: prov.id, proveedor: prov.nombre, comprobante: txt(b.comprobante), items, total: r2(items.reduce((a, i) => a + i.subtotal, 0)), medioPago: medio(b.medioPago), usuario: req.usuario.nombre };
  for (const it of items) {
    const p = s.productos.find((x) => x.id === it.productoId);
    if (p.tipo === 'producto') p.stock = r2((p.stock || 0) + it.cantidad);
    if (it.costo > 0 && b.actualizarCosto !== false) p.costo = it.costo;
  }
  s.compras.unshift(compra);
  store.save();
  ok(res, { compra });
}));

app.delete('/api/compras/:id', soloAdmin, ruta((req, res) => {
  const s = S();
  const c = s.compras.find((x) => x.id === Number(req.params.id)) || err('No encontrada');
  for (const it of c.items) {
    const p = s.productos.find((x) => x.id === it.productoId);
    if (p && p.tipo === 'producto') p.stock = r2((p.stock || 0) - it.cantidad);
  }
  s.compras = s.compras.filter((x) => x !== c);
  store.save();
  ok(res);
}));

// ---------- Stock ----------
app.post('/api/ajustes-stock', ruta((req, res) => {
  const s = S();
  const p = s.productos.find((x) => x.id === Number(req.body.productoId)) || err('Elegí el producto');
  const cantidad = Number(req.body.cantidad);
  if (!cantidad) err('Indicá la cantidad (positiva para sumar, negativa para restar)');
  p.stock = r2((p.stock || 0) + cantidad);
  const a = { id: store.id(), fecha: hoy(), productoId: p.id, producto: p.nombre, cantidad, motivo: txt(req.body.motivo) || 'Ajuste', usuario: req.usuario.nombre };
  s.ajustesStock.unshift(a);
  store.save();
  ok(res, { ajuste: a, stock: p.stock });
}));

// ---------- Gastos fijos del mes ----------
app.post('/api/gastos-fijos/cargar', ruta((req, res) => {
  const s = S();
  const mes = /^\d{4}-\d{2}$/.test(req.body.mes) ? req.body.mes : hoy().slice(0, 7);
  let creados = 0;
  for (const g of s.gastosFijos) {
    if (s.gastos.some((x) => x.fijoId === g.id && x.fecha.startsWith(mes))) continue;
    s.gastos.unshift({ id: store.id(), fecha: `${mes}-${String(g.dia || 1).padStart(2, '0')}`, categoriaId: g.categoriaId, categoria: g.categoria, descripcion: g.descripcion || `${g.categoria} (fijo)`, monto: g.monto, medioPago: g.medioPago, fijoId: g.id, usuario: req.usuario.nombre });
    creados += 1;
  }
  store.save();
  ok(res, { creados });
}));

// ---------- Configuración ----------
app.put('/api/negocio', soloAdmin, ruta((req, res) => {
  const b = req.body;
  const n = S().negocio;
  Object.assign(n, { nombre: txt(b.nombre) || n.nombre, condicion: b.condicion === 'ri' ? 'ri' : 'monotributo', direccion: txt(b.direccion), telefono: txt(b.telefono), email: txt(b.email), inicioActividades: txt(b.inicioActividades) });
  if (Array.isArray(b.unidades)) S().unidades = b.unidades.map(txt).filter(Boolean);
  if (Array.isArray(b.mediosPago)) S().mediosPago = [...new Set([...b.mediosPago.map(txt).filter(Boolean), 'Efectivo', 'Cuenta corriente'])];
  store.save();
  ok(res, { negocio: n });
}));

app.post('/api/usuarios', soloAdmin, ruta((req, res) => {
  const u = crearUsuario(req.body);
  store.save();
  ok(res, { usuario: publico(u) });
}));
app.delete('/api/usuarios/:id', soloAdmin, ruta((req, res) => {
  const id = Number(req.params.id);
  if (id === req.usuario.id) err('No podés borrarte a vos mismo');
  S().usuarios = S().usuarios.filter((u) => u.id !== id);
  for (const [sid, ses] of sesiones) if (ses.uid === id) sesiones.delete(sid);
  store.save();
  ok(res);
}));
app.put('/api/mi-clave', ruta((req, res) => {
  const u = req.usuario;
  if (hash(req.body.actual || '', u.salt) !== u.hash) err('La contraseña actual no es correcta');
  if (String(req.body.nueva || '').length < 6) err('La nueva contraseña debe tener al menos 6 caracteres');
  u.salt = crypto.randomBytes(16).toString('hex');
  u.hash = hash(req.body.nueva, u.salt);
  store.save();
  ok(res);
}));

app.get('/api/backup', soloAdmin, (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="respaldo-${hoy()}.json"`);
  // Incluye el certificado y la clave de ARCA cargados desde la app (guardá este archivo en un lugar seguro).
  const leer = (f) => (fs.existsSync(archivoArca(f)) ? fs.readFileSync(archivoArca(f), 'utf8') : '');
  res.json({ ...S(), _arcaArchivos: { certificado: leer('certificado.crt'), clave: leer('clave.key') } });
});
app.post('/api/restaurar', soloAdmin, ruta((req, res) => {
  const d = req.body;
  if (!d || !Array.isArray(d.usuarios) || !d.negocio) err('El archivo no es un respaldo válido');
  if (!d.usuarios.some((u) => u.rol === 'admin')) err('El respaldo no tiene ningún administrador');
  const { _arcaArchivos: arc, ...datos } = d;
  if (arc?.certificado && arc?.clave && /BEGIN CERTIFICATE/.test(arc.certificado) && /PRIVATE KEY/.test(arc.clave)) {
    fs.mkdirSync(config.arcaDir, { recursive: true });
    fs.writeFileSync(archivoArca('certificado.crt'), arc.certificado);
    fs.writeFileSync(archivoArca('clave.key'), arc.clave, { mode: 0o600 });
  }
  store.replace(datos);
  ok(res);
}));

// ---------- Importar desde Excel / CSV ----------
// Primero se llama sin "aplicar" para ver la vista previa; después con aplicar: true para guardar.
app.post('/api/importar/:tipo(productos|clientes)', soloAdmin, ruta(async (req, res) => {
  const s = S();
  const { tipo } = req.params;
  const b = req.body;
  const buffer = Buffer.from(String(b.archivo || ''), 'base64');
  if (!buffer.length) err('Elegí un archivo');
  const r = tipo === 'productos'
    ? await importar.analizarProductos(buffer, b.nombre, s.productos.filter((p) => p.activo !== false), b.opciones || {})
    : await importar.analizarClientes(buffer, b.nombre, s.clientes);
  if (!b.aplicar) return ok(res, { ...r, crear: r.crear.length, actualizar: r.actualizar.length, muestraCrear: r.crear.slice(0, 8), muestraActualizar: r.actualizar.slice(0, 8) });
  const ahora = new Date().toISOString();
  for (const x of r.crear) {
    const item = { id: store.id(), ...x, ...(tipo === 'productos' ? { activo: true } : {}), creado: ahora, usuario: req.usuario.nombre };
    s[tipo].push(item);
    if (tipo === 'productos' && item.unidad && !s.unidades.includes(item.unidad)) s.unidades.push(item.unidad);
  }
  for (const a of r.actualizar) {
    const item = s[tipo].find((x) => x.id === a.id);
    if (!item) continue;
    // El cambio de stock queda registrado como ajuste.
    if (tipo === 'productos' && a.cambios.stock !== undefined && item.tipo === 'producto') {
      const dif = r2(a.cambios.stock - (item.stock || 0));
      if (dif) s.ajustesStock.unshift({ id: store.id(), fecha: hoy(), productoId: item.id, producto: item.nombre, cantidad: dif, motivo: 'Importación de Excel', usuario: req.usuario.nombre });
    }
    Object.assign(item, a.cambios);
  }
  store.save();
  ok(res, { creados: r.crear.length, actualizados: r.actualizar.length, errores: r.errores });
}));

// Planilla modelo (con ejemplos) o con los datos actuales, para editar en Excel y volver a subir.
app.get('/api/planilla/:tipo(productos|clientes).xlsx', soloAdmin, ruta(async (req, res) => {
  const s = S();
  const conDatos = req.query.datos === '1';
  const registros = conDatos ? (req.params.tipo === 'productos' ? s.productos.filter((p) => p.activo !== false) : s.clientes) : [];
  const buf = await importar.planilla(req.params.tipo, registros, !conDatos);
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.tipo}-${conDatos ? hoy() : 'modelo'}.xlsx"`);
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buf);
}));

// Aumento (o baja) masivo de precios por porcentaje.
app.post('/api/productos/aumento', soloAdmin, ruta((req, res) => {
  const b = req.body;
  const pct = Number(String(b.porcentaje).replace(',', '.'));
  if (!pct || pct <= -100 || pct > 1000) err('Poné un porcentaje válido (ej. 10 para subir 10%, -5 para bajar 5%)');
  const campos = b.campo === 'costo' ? ['costo'] : b.campo === 'ambos' ? ['precio', 'costo'] : ['precio'];
  const redondeo = [1, 10, 50, 100].includes(Number(b.redondeo)) ? Number(b.redondeo) : 0;
  const lista = S().productos.filter((p) => p.activo !== false && (!b.categoria || p.categoria === b.categoria));
  for (const p of lista) {
    for (const c of campos) {
      let v = (Number(p[c]) || 0) * (1 + pct / 100);
      v = redondeo && c === 'precio' ? Math.round(v / redondeo) * redondeo : r2(v);
      p[c] = v;
    }
  }
  store.save();
  ok(res, { actualizados: lista.length });
}));

// ---------- Tienda online (administración) ----------
app.put('/api/tienda', soloAdmin, ruta((req, res) => {
  const t = S().tienda; const b = req.body;
  const si = (v) => v === true || v === 'si' || v === 'on';
  Object.assign(t, {
    activa: si(b.activa), titulo: txt(b.titulo).slice(0, 80), descripcion: txt(b.descripcion).slice(0, 300), whatsapp: txt(b.whatsapp).replace(/[^\d+]/g, ''),
    horarios: txt(b.horarios).slice(0, 200), color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : t.color,
    retiro: si(b.retiro), envio: si(b.envio), costoEnvio: Math.max(0, num(b.costoEnvio)), envioGratisDesde: Math.max(0, num(b.envioGratisDesde)), zonaEnvio: txt(b.zonaEnvio).slice(0, 200),
    pagos: (Array.isArray(b.pagos) ? b.pagos : []).map(txt).filter(Boolean).slice(0, 12), datosTransferencia: txt(b.datosTransferencia).slice(0, 400),
    mostrarSinStock: si(b.mostrarSinStock), mostrarStock: si(b.mostrarStock), controlarStock: si(b.controlarStock),
  });
  if (!t.retiro && !t.envio) t.retiro = true;
  if (!t.pagos.length) t.pagos = ['Efectivo'];
  store.save();
  ok(res, { tienda: t });
}));
app.post('/api/productos/:id/foto', ruta((req, res) => {
  const p = S().productos.find((x) => x.id === Number(req.params.id)) || err('Producto no encontrado');
  tienda.guardarFoto(p, req.body.imagen);
  store.save();
  ok(res, { foto: p.foto });
}));
app.delete('/api/productos/:id/foto', ruta((req, res) => {
  const p = S().productos.find((x) => x.id === Number(req.params.id)) || err('Producto no encontrado');
  tienda.borrarFoto(p);
  store.save();
  ok(res);
}));
app.post('/api/productos/publicar', soloAdmin, ruta((req, res) => {
  const ids = new Set((req.body.ids || []).map(Number));
  let n = 0;
  for (const p of S().productos) if (ids.has(p.id)) { p.publicar = Boolean(req.body.publicar); n += 1; }
  store.save();
  ok(res, { actualizados: n });
}));
app.get('/api/pedidos/nuevos', (req, res) => ok(res, { nuevos: S().pedidos.filter((p) => p.estado === 'nuevo').length, ultimo: S().pedidos[0]?.numero || 0 }));
app.put('/api/pedidos/:id', ruta((req, res) => {
  const p = S().pedidos.find((x) => x.id === Number(req.params.id)) || err('Pedido no encontrado');
  if (!['nuevo', 'confirmado', 'entregado', 'cancelado'].includes(req.body.estado)) err('Estado inválido');
  if (p.estado === 'vendido') err('Ese pedido ya se convirtió en venta');
  p.estado = req.body.estado;
  store.save();
  ok(res, { pedido: p });
}));
app.delete('/api/pedidos/:id', soloAdmin, ruta((req, res) => {
  S().pedidos = S().pedidos.filter((p) => p.id !== Number(req.params.id));
  store.save();
  ok(res);
}));

// ---------- Exportar CSV (se abre con Excel) ----------
app.get('/api/exportar/:tipo.csv', (req, res) => {
  const { desde = '0000', hasta = '9999' } = req.query;
  const enRango = (f) => f >= desde && f <= hasta;
  const s = S();
  const tablas = {
    ventas: [['Fecha', 'Comprobante', 'Número', 'Cliente', 'CUIT', 'Neto', 'IVA', 'Total', 'Costo', 'Medio de pago', 'CAE'], s.ventas.filter((v) => enRango(v.fecha)).map((v) => [v.fecha, v.tipo, `${String(v.ptoVta ?? 1).padStart(5, '0')}-${String(v.numero).padStart(8, '0')}`, v.cliente?.nombre, v.cliente?.cuit, v.neto, v.iva, v.total, v.costo, v.medioPago, v.cae])],
    gastos: [['Fecha', 'Categoría', 'Descripción', 'Monto', 'Medio de pago', 'Comprobante'], s.gastos.filter((g) => enRango(g.fecha)).map((g) => [g.fecha, g.categoria, g.descripcion, g.monto, g.medioPago, g.comprobante])],
    compras: [['Fecha', 'Proveedor', 'Comprobante', 'Total', 'Medio de pago'], s.compras.filter((c) => enRango(c.fecha)).map((c) => [c.fecha, c.proveedor, c.comprobante, c.total, c.medioPago])],
    productos: [['Código', 'Nombre', 'Tipo', 'Categoría', 'Unidad', 'Costo', 'Precio', 'Stock', 'Stock mínimo'], s.productos.map((p) => [p.codigo, p.nombre, p.tipo, p.categoria, p.unidad, p.costo, p.precio, p.stock, p.stockMin])],
  };
  const t = tablas[req.params.tipo];
  if (!t) return res.status(404).send('No existe');
  const celda = (v) => (typeof v === 'number' ? String(v).replace('.', ',') : `"${String(v ?? '').replace(/"/g, '""')}"`);
  const csv = [t[0], ...t[1]].map((fila) => fila.map(celda).join(';')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.tipo}-${hoy()}.csv"`);
  res.send(`﻿${csv}`);
});

// ---------- Comprobante imprimible (HTML) y PDF, con QR de ARCA ----------
// ?formato=ticket da la versión angosta para impresora térmica (58 u 80 mm).
const ventaDe = (req) => S()[req.params.col].find((x) => x.id === Number(req.params.id));
app.get('/api/:col(ventas|presupuestos)/:id/comprobante', ruta(async (req, res) => {
  const v = ventaDe(req);
  if (!v) return res.status(404).send('No encontrada');
  const ticket = req.query.formato === 'ticket';
  res.type('html').send(await (ticket ? comprobante.ticket(v, S().negocio, req.query.ancho) : comprobante.html(v, S().negocio)));
}));
app.get('/api/:col(ventas|presupuestos)/:id/pdf', ruta(async (req, res) => {
  const v = ventaDe(req);
  if (!v) return res.status(404).send('No encontrada');
  res.setHeader('Content-Disposition', `attachment; filename="${comprobante.archivo(v)}"`);
  res.type('application/pdf').send(await comprobante.pdf(v, S().negocio));
}));

// ---------- Inicio ----------
// ---------- Páginas ----------
// Raíz del dominio: la tienda si está activada; si no, el sistema. El sistema siempre está en /admin.
const paginaAdmin = path.join(__dirname, 'public', 'index.html');
function paginaTienda(res) {
  const t = S().tienda; const n = S().negocio;
  const html = fs.readFileSync(path.join(__dirname, 'public', 'tienda.html'), 'utf8')
    .replace(/\{\{TITULO\}\}/g, esc(t.titulo || n.nombre || 'Tienda'))
    .replace(/\{\{DESCRIPCION\}\}/g, esc(t.descripcion || `Comprá online en ${n.nombre}`))
    .replace(/\{\{COLOR\}\}/g, /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#0f766e');
  res.type('html').send(html);
}
app.get('/', (req, res) => (S().tienda.activa ? paginaTienda(res) : res.sendFile(paginaAdmin)));
app.get('/tienda', (req, res) => paginaTienda(res));
app.get(['/admin', '/admin/*'], (req, res) => res.sendFile(paginaAdmin));
app.get('*', (req, res) => (S().tienda.activa ? res.redirect('/') : res.sendFile(paginaAdmin)));

function iniciar(port, intentosPuerto = 10) {
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Gestión ARCA corriendo en http://localhost:${port}  [${config.demo ? 'DEMO' : config.production ? 'ARCA PRODUCCIÓN' : 'ARCA HOMOLOGACIÓN'}]`);
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE' && !process.env.PORT && intentosPuerto > 0) {
      console.log(`El puerto ${port} está ocupado, probando ${port + 1}...`);
      iniciar(port + 1, intentosPuerto - 1);
    } else {
      throw e;
    }
  });
}
iniciar(config.port);
