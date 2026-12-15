const express = require('express');
const path = require('path');
const config = require('./lib/config');
const store = require('./lib/store');
const { emitir } = require('./lib/arca');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ok = (res, data) => res.json({ ok: true, ...data });
const fail = (res, e) => res.status(400).json({ ok: false, error: e.message || String(e) });
const sum = (arr, key) => arr.reduce((s, x) => s + (Number(x[key]) || 0), 0);

function grupo(arr, key, campos) {
  const out = {};
  for (const x of arr) {
    const k = x[key] || '—';
    out[k] = out[k] || { nombre: k, total: 0, cantidad: 0 };
    out[k].total += Number(x[campos.total]) || 0;
    out[k].cantidad += 1;
  }
  return Object.values(out).sort((a, b) => b.total - a.total);
}

function metricas(s) {
  const ventas = sum(s.facturas, 'total');
  const compras = sum(s.compras, 'total');
  const costoVentas = s.facturas.reduce((a, f) => a + (f.detalle || []).reduce((b, d) => b + (Number(d.costo) || 0) * d.cantidad, 0), 0);
  const gastos = sum(s.caja.filter((c) => c.origen === 'gasto'), 'monto');
  const caja = s.caja.reduce((a, c) => a + (c.tipo === 'ingreso' ? c.monto : -c.monto), 0);
  return {
    ventas: Math.round(ventas * 100) / 100,
    compras: Math.round(compras * 100) / 100,
    gastos: Math.round(gastos * 100) / 100,
    costoVentas: Math.round(costoVentas * 100) / 100,
    caja: Math.round(caja * 100) / 100,
    balance: Math.round((ventas - compras - gastos) * 100) / 100,
    gananciaBruta: Math.round((ventas - costoVentas) * 100) / 100,
    gananciaNeta: Math.round((ventas - costoVentas - gastos) * 100) / 100,
  };
}

function reportes(s) {
  const detalleVentas = s.facturas.flatMap((f) => (f.detalle || []).map((d) => ({ ...d, fecha: f.fecha })));
  const detalleCompras = s.compras.flatMap((c) => (c.detalle || []).map((d) => ({ ...d, fecha: c.fecha })));
  const mensual = {};
  for (const f of s.facturas) {
    const m = f.fecha.slice(0, 7);
    mensual[m] = mensual[m] || { mes: m, ventas: 0, compras: 0 };
    mensual[m].ventas += Number(f.total) || 0;
  }
  for (const c of s.compras) {
    const m = c.fecha.slice(0, 7);
    mensual[m] = mensual[m] || { mes: m, ventas: 0, compras: 0 };
    mensual[m].compras += Number(c.total) || 0;
  }
  return {
    ventasPorCliente: grupo(s.facturas, 'cliente', { total: 'total' }),
    ventasPorProducto: Object.values(detalleVentas.reduce((o, d) => {
      o[d.nombre] = o[d.nombre] || { nombre: d.nombre, total: 0, cantidad: 0 };
      o[d.nombre].total += d.precio * d.cantidad;
      o[d.nombre].cantidad += d.cantidad;
      return o;
    }, {})).sort((a, b) => b.total - a.total),
    comprasPorProveedor: grupo(s.compras, 'proveedor', { total: 'total' }),
    comprasPorProducto: Object.values(detalleCompras.reduce((o, d) => {
      o[d.nombre] = o[d.nombre] || { nombre: d.nombre, total: 0, cantidad: 0 };
      o[d.nombre].total += d.base;
      o[d.nombre].cantidad += d.cantidad;
      return o;
    }, {})).sort((a, b) => b.total - a.total),
    mensual: Object.values(mensual).sort((a, b) => a.mes.localeCompare(b.mes)),
  };
}

app.get('/api/estado', (req, res) => {
  const s = store.get();
  ok(res, {
    clientes: s.clientes, proveedores: s.proveedores, productos: s.productos,
    facturas: s.facturas, compras: s.compras, caja: s.caja,
    metricas: metricas(s), reportes: reportes(s),
    config: { demo: config.demo, cuit: config.cuit, puntoVenta: config.puntoVenta },
  });
});

const alta = (lista, campo) => (req, res) => {
  try {
    const x = { ...req.body, id: Date.now() };
    if (!x.nombre) throw new Error('El nombre es obligatorio');
    store.get()[lista].push(x);
    store.save();
    ok(res, { [campo]: x });
  } catch (e) { fail(res, e); }
};

app.post('/api/clientes', alta('clientes', 'cliente'));
app.post('/api/proveedores', alta('proveedores', 'proveedor'));

app.post('/api/productos', (req, res) => {
  try {
    const p = { ...req.body, id: Date.now(), precio: Number(req.body.precio), costo: Number(req.body.costo || 0), iva: Number(req.body.iva || 5) };
    if (!p.nombre) throw new Error('El nombre es obligatorio');
    store.get().productos.push(p);
    store.save();
    ok(res, { producto: p });
  } catch (e) { fail(res, e); }
});

app.post('/api/facturas', async (req, res) => {
  try {
    const f = await emitir(req.body, store);
    f.id = Date.now();
    store.get().facturas.unshift({
      id: f.id, numero: f.numero, tipo: f.tipo, cliente: f.cliente.nombre,
      fecha: f.fecha, neto: f.neto, iva: f.iva, total: f.total, costo: f.costo,
      cae: f.cae, vencimiento: f.vencimiento, demo: f.demo, detalle: f.detalle,
    });
    store.get().caja.unshift({
      id: Date.now(), fecha: f.fecha, tipo: 'ingreso',
      concepto: `${f.tipo} N° ${f.numero} · ${f.cliente.nombre}`, monto: f.total, origen: 'venta',
    });
    store.save();
    ok(res, { factura: f });
  } catch (e) { fail(res, e); }
});

app.post('/api/compras', (req, res) => {
  try {
    const c = req.body;
    const detalle = c.detalle.map((d) => ({ ...d, base: Number(d.cantidad) * Number(d.costo) }));
    const total = Math.round(detalle.reduce((s, d) => s + d.base, 0) * 100) / 100;
    const compra = { id: Date.now(), proveedor: c.proveedor, fecha: c.fecha || new Date().toISOString().slice(0, 10), total, detalle };
    store.get().compras.unshift(compra);
    store.get().caja.unshift({
      id: Date.now() + 1, fecha: compra.fecha, tipo: 'egreso',
      concepto: `Compra a ${compra.proveedor}`, monto: total, origen: 'compra',
    });
    store.save();
    ok(res, { compra });
  } catch (e) { fail(res, e); }
});

app.post('/api/caja', (req, res) => {
  try {
    const m = { ...req.body, id: Date.now(), monto: Number(req.body.monto), origen: req.body.origen || 'gasto' };
    if (!m.concepto || !m.monto) throw new Error('Concepto y monto son obligatorios');
    store.get().caja.unshift(m);
    store.save();
    ok(res, { movimiento: m });
  } catch (e) { fail(res, e); }
});

app.get('/api/factura/:id.html', (req, res) => {
  const f = store.get().facturas.find((x) => String(x.id) === req.params.id);
  if (!f) return res.status(404).send('No encontrada');
  res.type('html').send(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Factura ${f.numero}</title><style>
body{font-family:Arial,sans-serif;max-width:760px;margin:40px auto;color:#111}
h1{border-bottom:3px solid #4f46e5;padding-bottom:10px}
table{width:100%;border-collapse:collapse;margin-top:24px}
td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}
.right{text-align:right}.total{font-size:20px;font-weight:bold;margin-top:16px}
.cae{background:#eef2ff;padding:14px;border-radius:8px;margin-top:20px}
</style></head><body>
<h1>${f.tipo} · N° ${String(f.numero).padStart(6, '0')}</h1>
<p><b>Fecha:</b> ${f.fecha}<br><b>Cliente:</b> ${f.cliente}<br><b>CUIT:</b> ${config.cuit}</p>
<table><thead><tr><th>Concepto</th><th class="right">Cant.</th><th class="right">Precio</th><th class="right">Subtotal</th></tr></thead><tbody>
${(f.detalle || []).map((d) => `<tr><td>${d.nombre}</td><td class="right">${d.cantidad}</td><td class="right">$ ${d.precio}</td><td class="right">$ ${d.base}</td></tr>`).join('')}
</tbody></table>
<p class="right">Neto: $ ${f.neto || 0}<br>IVA: $ ${f.iva || 0}</p>
<div class="total right">TOTAL: $ ${f.total}</div>
<div class="cae"><b>CAE:</b> ${f.cae}<br><b>Vencimiento CAE:</b> ${f.vencimiento}${f.demo ? '<br><small>(modo demostración)</small>' : ''}</div>
</body></html>`);
});

app.post('/api/reset', (req, res) => { store.reset(); ok(res, {}); });

// Si el puerto está ocupado en la PC del alumno, prueba el siguiente.
// En Hostinger (PORT definido) usa siempre el puerto asignado.
function iniciar(port, intentos = 10) {
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`ARCA Admin corriendo en http://localhost:${port}  [${config.demo ? 'DEMO' : 'ARCA REAL'}${config.demo ? '' : config.production ? ' · PRODUCCIÓN' : ' · HOMOLOGACIÓN'}]`);
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE' && !process.env.PORT && intentos > 0) {
      console.log(`El puerto ${port} está ocupado, probando ${port + 1}...`);
      iniciar(port + 1, intentos - 1);
    } else {
      throw e;
    }
  });
}
iniciar(config.port);
