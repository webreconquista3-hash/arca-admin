let state = { clientes: [], proveedores: [], productos: [], facturas: [], compras: [], caja: [], metricas: {}, reportes: {}, config: {} };
let ultimaId = null;
const $ = (s) => document.querySelector(s);
const money = (n) => '$ ' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2 });
const fechaHoy = () => new Date().toISOString().slice(0, 10);

async function api(url, options = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Error');
  return j;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3000);
}

async function load() {
  state = await api('/api/estado');
  render();
}

function render() {
  const m = state.metricas || {};
  const badge = $('#modoBadge');
  badge.textContent = state.config.demo ? 'MODO DEMO' : 'ARCA CONECTADO';
  badge.classList.toggle('real', !state.config.demo);

  $('#cards').innerHTML = [
    ['Ventas', money(m.ventas), '↗', `${state.facturas.length} facturas`],
    ['Compras', money(m.compras), '↙', `${state.compras.length} compras`],
    ['Saldo en caja', money(m.caja), '$', 'Movimientos'],
    ['Ganancia bruta', money(m.gananciaBruta), '△', `Costo: ${money(m.costoVentas)}`],
    ['Ganancia neta', money(m.gananciaNeta), '◇', `Gastos: ${money(m.gastos)}`],
    ['Balance', money(m.balance), '⚖', 'Ventas − compras − gastos'],
  ].map(([l, v, i, d]) => `<div class="card"><span class="icon">${i}</span><div class="label">${l}</div><div class="value">${v}</div><div class="delta">${d}</div></div>`).join('');

  const mensual = (state.reportes?.mensual || []).slice(-6);
  const max = Math.max(1, ...mensual.flatMap((x) => [x.ventas, x.compras]));
  $('#chartMensual').innerHTML = mensual.length ? mensual.map((x) => `
    <div class="bar-group">
      <div class="bars">
        <div class="bar ventas" style="height:${Math.round(x.ventas / max * 150)}px" title="Ventas ${money(x.ventas)}"></div>
        <div class="bar compras" style="height:${Math.round(x.compras / max * 150)}px" title="Compras ${money(x.compras)}"></div>
      </div>
      <small>${x.mes}</small>
    </div>`).join('') : '<p class="muted">Sin datos</p>';

  const filas = (arr, corto) => arr.map((f) => `<tr>
    <td><b>${String(f.numero).padStart(5, '0')}</b></td>
    ${corto ? '' : `<td>${f.fecha}</td>`}
    <td>${f.tipo}</td><td>${f.cliente}</td>
    <td class="cae-cell">${f.cae || '—'}</td>
    <td class="right"><b>${money(f.total)}</b></td>
    <td class="right"><a class="btn-mini" href="/api/factura/${f.id}.html" target="_blank">Ver</a></td>
  </tr>`).join('');
  $('#ultimasTabla').innerHTML = filas(state.facturas.slice(0, 5), true);
  $('#facturasTabla').innerHTML = filas(state.facturas, false);

  $('#clientesTabla').innerHTML = state.clientes.map((c) => `<tr><td><b>${c.nombre}</b></td><td>${c.cuit}</td><td>${c.iva || '—'}</td></tr>`).join('');
  $('#proveedoresTabla').innerHTML = state.proveedores.map((p) => `<tr><td><b>${p.nombre}</b></td><td>${p.cuit || '—'}</td></tr>`).join('');
  $('#productosTabla').innerHTML = state.productos.map((p) => `<tr><td><b>${p.nombre}</b></td><td class="right">${money(p.costo)}</td><td class="right">${money(p.precio)}</td><td class="right">${money(p.precio - p.costo)}</td><td>IVA ${({5:'21%',4:'10,5%',6:'27%'})[p.iva] || '—'}</td></tr>`).join('');

  $('#comprasTabla').innerHTML = state.compras.map((c) => `<tr><td>${c.fecha}</td><td><b>${c.proveedor}</b></td><td class="right">${money(c.total)}</td></tr>`).join('');
  $('#cajaTabla').innerHTML = state.caja.map((c) => `<tr><td>${c.fecha}</td><td><b>${c.concepto}</b></td><td>${c.origen || '—'}</td><td class="right">${c.tipo === 'ingreso' ? money(c.monto) : '—'}</td><td class="right">${c.tipo === 'egreso' ? money(c.monto) : '—'}</td></tr>`).join('');

  const r = state.reportes || {};
  const tabla3 = (arr, c1, c2, c3) => arr.map((x) => `<tr><td><b>${x.nombre}</b></td><td class="right">${x.cantidad}</td><td class="right">${money(x.total)}</td></tr>`).join('');
  $('#rCliente').innerHTML = tabla3(r.ventasPorCliente || []);
  $('#rProducto').innerHTML = tabla3(r.ventasPorProducto || []);
  $('#rProveedor').innerHTML = tabla3(r.comprasPorProveedor || []);
  $('#rCompraProducto').innerHTML = tabla3(r.comprasPorProducto || []);

  $('#ajustes').innerHTML = `
    <div class="ajuste"><span>Modo</span><b>${state.config.demo ? 'Demostración (sin certificados)' : 'ARCA homologación'}</b></div>
    <div class="ajuste"><span>CUIT emisor</span><b>${state.config.cuit}</b></div>
    <div class="ajuste"><span>Punto de venta</span><b>${state.config.puntoVenta}</b></div>
    <div class="ajuste"><span>Backend</span><b>Node.js · @arcasdk/core</b></div>`;

  const opciones = (arr) => arr.map((x) => `<option value="${x.id}" data-nombre="${x.nombre}" data-costo="${x.costo || 0}" data-iva="${x.iva || 5}">${x.nombre}</option>`).join('');
  $('#fCliente').innerHTML = state.clientes.map((c) => `<option value="${c.id}">${c.nombre}</option>`).join('');
  $('#cProveedor').innerHTML = state.proveedores.map((p) => `<option value="${p.nombre}">${p.nombre}</option>`).join('');
  window._prodOps = opciones(state.productos);
}

const titulos = {
  resumen: ['Resumen', 'Todo lo de tu negocio en un solo lugar'],
  clientes: ['Clientes', 'Administrá tu cartera de clientes'],
  proveedores: ['Proveedores', 'Administrá tus proveedores'],
  productos: ['Productos', 'Conceptos, costos y precios'],
  facturas: ['Facturas', 'Comprobantes emitidos con CAE'],
  compras: ['Compras', 'Comprobantes recibidos de proveedores'],
  caja: ['Caja', 'Ingresos y egresos'],
  reportes: ['Reportes', 'Ventas, compras y rentabilidad'],
  ajustes: ['Ajustes', 'Configuración general'],
};

document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => {
  const v = b.dataset.vista;
  document.querySelectorAll('.vista').forEach((x) => x.classList.remove('active'));
  $('#vista-' + v).classList.add('active');
  document.querySelectorAll('.nav').forEach((x) => x.classList.toggle('active', x.dataset.vista === v));
  $('#titulo').textContent = titulos[v][0];
  $('#subtitulo').textContent = titulos[v][1];
}));

function toggle(id) { $('#' + id).classList.toggle('hidden'); }

['Cliente', 'Proveedor', 'Producto', 'Compra', 'Caja'].forEach((n) => {
  const b = $('#add' + n);
  if (b) b.onclick = () => toggle('form' + n);
});

async function submitForm(id, url, mensaje, transform) {
  const f = $('#' + id);
  f.onsubmit = async (e) => {
    e.preventDefault();
    let d = Object.fromEntries(new FormData(f));
    if (transform) d = transform(d);
    try {
      await api(url, { method: 'POST', body: JSON.stringify(d) });
      f.reset();
      await load();
      toast(mensaje);
    } catch (err) { toast(err.message); }
  };
}

submitForm('formCliente', '/api/clientes', 'Cliente guardado');
submitForm('formProveedor', '/api/proveedores', 'Proveedor guardado');
submitForm('formProducto', '/api/productos', 'Producto guardado');
submitForm('formCaja', '/api/caja', 'Movimiento guardado', (d) => ({ ...d, fecha: d.fecha || fechaHoy() }));

function opcionesProductos() { return window._prodOps || ''; }

function itemRowFactura() {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `<select class="prod"><option value="">Producto…</option>${opcionesProductos()}</select>
    <input class="cant" type="number" value="1" min="1">
    <input class="precio" type="number" value="0">
    <input class="costo" type="number" value="0" title="Costo">
    <select class="iva"><option value="5">21%</option><option value="4">10,5%</option><option value="6">27%</option></select>
    <button type="button" class="del">✕</button>`;
  row.querySelector('.prod').onchange = (e) => {
    const o = e.target.selectedOptions[0];
    if (!o || !o.value) return;
    const p = state.productos.find((x) => String(x.id) === o.value);
    if (p) {
      row.querySelector('.precio').value = p.precio;
      row.querySelector('.costo').value = p.costo;
      row.querySelector('.iva').value = p.iva;
    }
    calcularFactura();
  };
  row.querySelector('.del').onclick = () => { row.remove(); calcularFactura(); };
  row.querySelectorAll('input,select').forEach((i) => i.addEventListener('input', calcularFactura));
  $('#items').appendChild(row);
}

function calcularFactura() {
  let neto = 0, iva = 0;
  document.querySelectorAll('#items .item-row').forEach((r) => {
    const base = Number(r.querySelector('.cant').value || 0) * Number(r.querySelector('.precio').value || 0);
    const tasa = { 5: .21, 4: .105, 6: .27 }[r.querySelector('.iva').value] || 0;
    neto += base; iva += base * tasa;
  });
  const esC = $('#fTipo').value === 'Factura C';
  const ivaFinal = esC ? 0 : iva;
  $('#totales').innerHTML = `Neto: <b>${money(neto)}</b><br>IVA: <b>${money(ivaFinal)}</b><br><span class="grand">TOTAL: ${money(esC ? neto : neto + iva)}</span>`;
}

function abrirModal() {
  $('#modalFactura').classList.remove('hidden');
  $('#overlay').classList.remove('hidden');
  $('#exito').classList.add('hidden');
  $('#formFactura').classList.remove('hidden');
  $('#items').innerHTML = '';
  itemRowFactura();
  calcularFactura();
}
$('#nuevaFactura').onclick = abrirModal;
$('#nuevaFactura2').onclick = abrirModal;
$('#fTipo').onchange = calcularFactura;
$('#addItem').onclick = () => { itemRowFactura(); calcularFactura(); };
$('#cerrarModal').onclick = () => $('#overlay').classList.add('hidden');
$('#cancelar').onclick = () => $('#overlay').classList.add('hidden');
$('#cerrarExito').onclick = () => $('#overlay').classList.add('hidden');
$('#verFactura').onclick = () => window.open(`/api/factura/${ultimaId}.html`, '_blank');

$('#formFactura').onsubmit = async (e) => {
  e.preventDefault();
  const btn = $('#emitirBtn');
  btn.innerHTML = '<span class="spin"></span> Emitiendo…';
  btn.disabled = true;
  try {
    const items = [...document.querySelectorAll('#items .item-row')].map((r) => ({
      nombre: r.querySelector('.prod').selectedOptions[0]?.textContent || 'Ítem',
      cantidad: Number(r.querySelector('.cant').value),
      precio: Number(r.querySelector('.precio').value),
      costo: Number(r.querySelector('.costo').value),
      iva: Number(r.querySelector('.iva').value),
    }));
    const cliente = state.clientes.find((c) => String(c.id) === $('#fCliente').value);
    const { factura } = await api('/api/facturas', {
      method: 'POST',
      body: JSON.stringify({ cliente, tipo: $('#fTipo').value, items }),
    });
    ultimaId = factura.id;
    $('#caeBox').innerHTML = `CAE: <b>${factura.cae}</b>Vencimiento: ${factura.vencimiento}<br>Comprobante N° ${String(factura.numero).padStart(5, '0')} · ${money(factura.total)}${factura.demo ? '<br><small>Modo demostración</small>' : ''}`;
    $('#formFactura').classList.add('hidden');
    $('#exito').classList.remove('hidden');
    await load();
  } catch (err) {
    toast(err.message);
  } finally {
    btn.innerHTML = '⚡ Emitir en ARCA';
    btn.disabled = false;
  }
};

function itemRowCompra() {
  const row = document.createElement('div');
  row.className = 'item-row compra-row';
  row.innerHTML = `<select class="prod"><option value="">Producto…</option>${opcionesProductos()}</select>
    <input class="cant" type="number" value="1" min="1">
    <input class="costo" type="number" value="0">
    <button type="button" class="del">✕</button>`;
  row.querySelector('.prod').onchange = (e) => {
    const p = state.productos.find((x) => String(x.id) === e.target.value);
    if (p) row.querySelector('.costo').value = p.costo;
    calcularCompra();
  };
  row.querySelector('.del').onclick = () => { row.remove(); calcularCompra(); };
  row.querySelectorAll('input').forEach((i) => i.addEventListener('input', calcularCompra));
  $('#itemsCompra').appendChild(row);
}

function calcularCompra() {
  const total = [...document.querySelectorAll('#itemsCompra .item-row')].reduce((s, r) =>
    s + Number(r.querySelector('.cant').value || 0) * Number(r.querySelector('.costo').value || 0), 0);
  $('#totalCompra').innerHTML = `TOTAL COMPRA: <span class="grand">${money(total)}</span>`;
}

$('#addItemCompra').onclick = () => { itemRowCompra(); calcularCompra(); };

$('#formCompra').onsubmit = async (e) => {
  e.preventDefault();
  const detalle = [...document.querySelectorAll('#itemsCompra .item-row')].map((r) => ({
    nombre: r.querySelector('.prod').selectedOptions[0]?.textContent || 'Ítem',
    cantidad: Number(r.querySelector('.cant').value),
    costo: Number(r.querySelector('.costo').value),
  }));
  const d = {
    proveedor: $('#cProveedor').value,
    fecha: e.target.fecha.value || fechaHoy(),
    detalle,
  };
  try {
    await api('/api/compras', { method: 'POST', body: JSON.stringify(d) });
    e.target.reset();
    $('#itemsCompra').innerHTML = '';
    await load();
    toast('Compra registrada');
  } catch (err) { toast(err.message); }
};

e_fecha();
function e_fecha() { document.querySelectorAll('input[type=date]').forEach((i) => { if (!i.value) i.value = fechaHoy(); }); }

load().catch((e) => toast('No se pudo conectar con el servidor'));
