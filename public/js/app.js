let state = { clientes: [], productos: [], facturas: [], config: {} };
let ultimaId = null;
const $ = (s) => document.querySelector(s);
const money = (n) => '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2 });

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
  const facturas = state.facturas;
  const total = facturas.reduce((s, f) => s + f.total, 0);
  const badge = $('#modoBadge');
  badge.textContent = state.config.demo ? 'MODO DEMO' : 'ARCA CONECTADO';
  badge.classList.toggle('real', !state.config.demo);

  $('#cards').innerHTML = [
    ['Facturas emitidas', facturas.length, '▤', '+ este mes'],
    ['Ingresos', money(total), '$', 'Facturado total'],
    ['Clientes', state.clientes.length, '◉', 'Activos'],
    ['Último CAE', facturas[0]?.cae?.slice(-6) || '—', '✓', 'Autorizado'],
  ].map(([l, v, i, d]) => `<div class="card"><span class="icon">${i}</span><div class="label">${l}</div><div class="value">${v}</div><div class="delta">${d}</div></div>`).join('');

  const filas = (arr, corto) => arr.map((f) => `<tr>
    <td><b>${String(f.numero).padStart(5, '0')}</b></td>
    ${corto ? '' : `<td>${f.fecha}</td>`}
    <td>${f.tipo}</td><td>${f.cliente}</td>
    <td class="cae-cell">${f.cae || '—'}</td>
    <td class="right"><b>${money(f.total)}</b></td>
    <td class="right"><a class="btn-mini" href="/api/factura/${f.id}.html" target="_blank">Ver</a></td>
  </tr>`).join('');

  $('#ultimasTabla').innerHTML = filas(facturas.slice(0, 5), true);
  $('#facturasTabla').innerHTML = filas(facturas, false);
  $('#clientesTabla').innerHTML = state.clientes.map((c) => `<tr><td><b>${c.nombre}</b></td><td>${c.cuit}</td><td>${c.iva || '—'}</td></tr>`).join('');
  $('#productosTabla').innerHTML = state.productos.map((p) => `<tr><td><b>${p.nombre}</b></td><td class="right">${money(p.precio)}</td><td>IVA ${({5:'21%',4:'10,5%',6:'27%'})[p.iva] || '—'}</td></tr>`).join('');

  $('#ajustes').innerHTML = `
    <div class="ajuste"><span>Modo</span><b>${state.config.demo ? 'Demostración (sin certificados)' : 'ARCA homologación'}</b></div>
    <div class="ajuste"><span>CUIT emisor</span><b>${state.config.cuit}</b></div>
    <div class="ajuste"><span>Punto de venta</span><b>${state.config.puntoVenta}</b></div>
    <div class="ajuste"><span>Backend</span><b>Node.js · @arcasdk/core</b></div>`;

  $('#fCliente').innerHTML = state.clientes.map((c) => `<option value="${c.id}">${c.nombre}</option>`).join('');
}

document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => {
  const v = b.dataset.vista;
  document.querySelectorAll('.vista').forEach((x) => x.classList.remove('active'));
  $('#vista-' + v).classList.add('active');
  document.querySelectorAll('.nav').forEach((x) => x.classList.toggle('active', x.dataset.vista === v));
  const titulos = { resumen: ['Resumen', 'Todo lo de tu negocio en un solo lugar'], clientes: ['Clientes', 'Administrá tu cartera de clientes'], productos: ['Productos', 'Conceptos y precios'], facturas: ['Facturas', 'Comprobantes emitidos con CAE'], ajustes: ['Ajustes', 'Configuración general'] };
  $('#titulo').textContent = titulos[v][0];
  $('#subtitulo').textContent = titulos[v][1];
  if (v === 'ajustes') render();
}));

$('#addCliente').onclick = () => $('#formCliente').classList.toggle('hidden');
$('#addProducto').onclick = () => $('#formProducto').classList.toggle('hidden');

$('#formCliente').onsubmit = async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  await api('/api/clientes', { method: 'POST', body: JSON.stringify(d) });
  e.target.reset();
  await load();
  toast('Cliente agregado');
};

$('#formProducto').onsubmit = async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  await api('/api/productos', { method: 'POST', body: JSON.stringify(d) });
  e.target.reset();
  await load();
  toast('Producto agregado');
};

function itemRow() {
  const row = document.createElement('div');
  row.className = 'item-row';
  row.innerHTML = `<select class="prod"><option value="">Producto…</option>${state.productos.map((p) => `<option value="${p.id}">${p.nombre}</option>`).join('')}</select>
    <input class="cant" type="number" value="1" min="1">
    <input class="precio" type="number" value="0">
    <select class="iva"><option value="5">21%</option><option value="4">10,5%</option><option value="6">27%</option></select>
    <button type="button" class="del">✕</button>`;
  row.querySelector('.prod').onchange = (e) => {
    const p = state.productos.find((x) => String(x.id) === e.target.value);
    if (!p) return;
    row.querySelector('.precio').value = p.precio;
    row.querySelector('.iva').value = p.iva;
    calcular();
  };
  row.querySelector('.del').onclick = () => { row.remove(); calcular(); };
  row.querySelectorAll('input,select').forEach((i) => i.addEventListener('input', calcular));
  $('#items').appendChild(row);
}

function calcular() {
  let neto = 0, iva = 0;
  document.querySelectorAll('.item-row').forEach((r) => {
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
  $('#exito').classList.add('hidden');
  $('#formFactura').classList.remove('hidden');
  $('#items').innerHTML = '';
  itemRow();
  calcular();
}
$('#nuevaFactura').onclick = abrirModal;
$('#nuevaFactura2').onclick = abrirModal;
$('#fTipo').onchange = calcular;
$('#addItem').onclick = () => { itemRow(); calcular(); };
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
    const items = [...document.querySelectorAll('.item-row')].map((r) => ({
      nombre: r.querySelector('.prod').selectedOptions[0]?.textContent || 'Ítem',
      cantidad: Number(r.querySelector('.cant').value),
      precio: Number(r.querySelector('.precio').value),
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

load().catch((e) => toast('No se pudo conectar con el servidor'));
