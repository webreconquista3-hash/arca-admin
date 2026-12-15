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

app.get('/api/estado', (req, res) => ok(res, {
  ...store.get(),
  config: { demo: config.demo, cuit: config.cuit, puntoVenta: config.puntoVenta },
}));

app.post('/api/clientes', (req, res) => {
  try {
    const c = req.body;
    if (!c.nombre || !c.cuit) throw new Error('Nombre y CUIT son obligatorios');
    c.id = Date.now();
    store.get().clientes.push(c);
    store.save();
    ok(res, { cliente: c });
  } catch (e) { fail(res, e); }
});

app.post('/api/productos', (req, res) => {
  try {
    const p = req.body;
    if (!p.nombre || !p.precio) throw new Error('Nombre y precio son obligatorios');
    p.id = Date.now();
    p.precio = Number(p.precio);
    p.iva = Number(p.iva || 5);
    store.get().productos.push(p);
    store.save();
    ok(res, { producto: p });
  } catch (e) { fail(res, e); }
});

app.post('/api/facturas', async (req, res) => {
  try {
    const f = await emitir(req.body, store);
    store.get().facturas.unshift({
      id: Date.now(),
      numero: f.numero,
      tipo: f.tipo,
      cliente: f.cliente.nombre,
      total: f.total,
      cae: f.cae,
      vencimiento: f.vencimiento,
      fecha: f.fecha,
      demo: f.demo,
      detalle: f.detalle,
      neto: f.neto,
      iva: f.iva,
    });
    store.save();
    ok(res, { factura: f });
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

const port = config.port;
app.listen(port, '0.0.0.0', () => {
  console.log(`ARCA Admin corriendo en http://localhost:${port}  [${config.demo ? 'DEMO' : 'ARCA REAL'}]`);
});
