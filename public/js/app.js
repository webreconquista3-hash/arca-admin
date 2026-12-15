'use strict';
// ================= Utilidades =================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `$ ${Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money0 = (n) => `$ ${Math.round(Number(n || 0)).toLocaleString('es-AR')}`;
const num = (n) => Number(n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const sum = (arr, f) => arr.reduce((a, x) => a + (Number(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
const r2 = (n) => Math.round(n * 100) / 100;
const fechaCorta = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}` : '');
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const cbteCorto = (v) => (/^Factura/.test(v.tipo) ? `${v.tipo} ${nroCbte(v)}` : `Venta sin factura N° ${v.numero}`);
const nroCbte = (v) => `${String(v.ptoVta ?? 1).padStart(5, '0')}-${String(v.numero).padStart(8, '0')}`;
const CC = 'Cuenta corriente';
const CONDICIONES_IVA = ['Consumidor Final', 'Responsable Monotributo', 'IVA Responsable Inscripto', 'IVA Sujeto Exento', 'Monotributista Social'];
const IVAS = [[5, '21%'], [4, '10,5%'], [6, '27%'], [3, '0%']];

let S = null; // estado completo que manda el servidor
let vista = 'resumen';
let periodo = null;
let ultimaVenta = null;

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, body: opts.body && typeof opts.body !== 'string' ? JSON.stringify(opts.body) : opts.body });
  const data = await r.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor' }));
  if (r.status === 401 && !url.includes('/login')) { mostrarLogin(); throw new Error(data.error); }
  if (!data.ok) throw new Error(data.error || 'Error');
  return data;
}

function toast(msg, error = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast${error ? ' error' : ''}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), error ? 5000 : 2600);
}

// ================= Período =================
function rango(tipo, base) {
  const hoy = base || S?.hoy || new Date().toISOString().slice(0, 10);
  const y = Number(hoy.slice(0, 4));
  const m = Number(hoy.slice(5, 7));
  const fin = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  if (tipo === 'mes') return { tipo, desde: `${hoy.slice(0, 7)}-01`, hasta: fin(y, m) };
  if (tipo === 'mesAnt') { const yy = m === 1 ? y - 1 : y; const mm = m === 1 ? 12 : m - 1; return { tipo, desde: `${yy}-${String(mm).padStart(2, '0')}-01`, hasta: fin(yy, mm) }; }
  if (tipo === 'hoy') return { tipo, desde: hoy, hasta: hoy };
  if (tipo === 'anio') return { tipo, desde: `${y}-01-01`, hasta: `${y}-12-31` };
  return { tipo: 'todo', desde: '0000-00-00', hasta: '9999-12-31' };
}
const enP = (f) => f >= periodo.desde && f <= periodo.hasta;
function filtroPeriodo() {
  const op = [['hoy', 'Hoy'], ['mes', 'Este mes'], ['mesAnt', 'Mes anterior'], ['anio', 'Este año'], ['todo', 'Todo'], ['custom', 'Elegir fechas…']];
  return `<select id="selPeriodo">${op.map(([k, l]) => `<option value="${k}" ${periodo.tipo === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <span id="fechasCustom" class="${periodo.tipo === 'custom' ? '' : 'hidden'}"><input type="date" id="pDesde" value="${periodo.desde}"> a <input type="date" id="pHasta" value="${periodo.hasta}"></span>`;
}
function bindPeriodo() {
  const sel = $('#selPeriodo');
  if (!sel) return;
  sel.onchange = () => {
    periodo = sel.value === 'custom' ? { tipo: 'custom', desde: periodo.desde.startsWith('0000') ? S.hoy.slice(0, 8) + '01' : periodo.desde, hasta: periodo.hasta.startsWith('9999') ? S.hoy : periodo.hasta } : rango(sel.value);
    render();
  };
  const cambio = () => { periodo = { tipo: 'custom', desde: $('#pDesde').value, hasta: $('#pHasta').value }; render(); };
  if ($('#pDesde')) { $('#pDesde').onchange = cambio; $('#pHasta').onchange = cambio; }
}

// ================= Cálculos =================
function resultados(desde = periodo.desde, hasta = periodo.hasta) {
  const en = (f) => f >= desde && f <= hasta;
  const v = S.ventas.filter((x) => en(x.fecha));
  const g = S.gastos.filter((x) => en(x.fecha));
  const c = S.compras.filter((x) => en(x.fecha));
  const ingresos = sum(v, 'neto');
  const costo = sum(v, 'costo');
  const gastos = sum(g, 'monto');
  return { v, g, c, ingresos, total: sum(v, 'total'), iva: sum(v, 'iva'), costo, bruta: ingresos - costo, gastos, compras: sum(c, 'total'), neto: ingresos - costo - gastos };
}
function movimientosCaja() {
  const m = [];
  for (const v of S.ventas) if (v.medioPago !== CC) m.push({ fecha: v.fecha, concepto: `${cbteCorto(v)} · ${v.cliente?.nombre || ''}`, medio: v.medioPago, monto: v.total, origen: 'Venta' });
  for (const c of S.cobros) m.push({ fecha: c.fecha, concepto: `Cobro a ${c.cliente}${c.nota ? ` · ${c.nota}` : ''}`, medio: c.medioPago, monto: c.monto, origen: 'Cobro', id: c.id, col: 'cobros' });
  for (const x of S.movimientos) m.push({ fecha: x.fecha, concepto: x.concepto, medio: x.medioPago, monto: x.tipo === 'ingreso' ? x.monto : -x.monto, origen: x.transferencia ? 'Transferencia' : x.tipo === 'ingreso' ? 'Ingreso manual' : 'Retiro / egreso', id: x.id, col: 'movimientos' });
  for (const c of S.compras) if (c.medioPago !== CC) m.push({ fecha: c.fecha, concepto: `Compra a ${c.proveedor}`, medio: c.medioPago, monto: -c.total, origen: 'Compra' });
  for (const g of S.gastos) if (g.medioPago !== CC) m.push({ fecha: g.fecha, concepto: `${g.categoria}${g.descripcion ? ` · ${g.descripcion}` : ''}`, medio: g.medioPago, monto: -g.monto, origen: 'Gasto' });
  for (const p of S.pagos) m.push({ fecha: p.fecha, concepto: `Pago a ${p.proveedor}${p.nota ? ` · ${p.nota}` : ''}`, medio: p.medioPago, monto: -p.monto, origen: 'Pago', id: p.id, col: 'pagos' });
  return m.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
function saldosPorMedio() {
  const s = {};
  for (const m of S.mediosPago) if (m !== CC) s[m] = 0;
  for (const m of movimientosCaja()) s[m.medio] = (s[m.medio] || 0) + m.monto;
  return s;
}
const deudaCliente = (id) => sum(S.ventas.filter((v) => v.clienteId === id && v.medioPago === CC), 'total') - sum(S.cobros.filter((c) => c.clienteId === id), 'monto');
const deudaProveedor = (id) => sum(S.compras.filter((c) => c.proveedorId === id && c.medioPago === CC), 'total') + sum(S.gastos.filter((g) => g.proveedorId === id && g.medioPago === CC), 'monto') - sum(S.pagos.filter((p) => p.proveedorId === id), 'monto');
const stockBajo = () => S.productos.filter((p) => p.activo !== false && p.tipo === 'producto' && Number(p.stock) <= Number(p.stockMin || 0));
const fijosPendientes = () => S.gastosFijos.filter((g) => !S.gastos.some((x) => x.fijoId === g.id && x.fecha.startsWith(S.hoy.slice(0, 7))));
const esAdmin = () => S.yo.rol === 'admin';
const opciones = (lista, sel, vacio) => `${vacio ? `<option value="">${h(vacio)}</option>` : ''}${lista.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${h(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${h(l)}</option>`; }).join('')}`;
const mediosSinCC = () => S.mediosPago.filter((m) => m !== CC);

// ================= Navegación =================
const VISTAS = {
  resumen: { t: 'Resumen', s: 'Cómo viene tu negocio', i: '◧', g: '' },
  vender: { t: 'Nueva venta', s: 'Con factura de ARCA, sin factura o como presupuesto', i: '＋', g: 'Ventas' },
  ventas: { t: 'Ventas', s: 'Todo lo que vendiste, con y sin factura', i: '▤', g: 'Ventas' },
  presupuestos: { t: 'Presupuestos', s: 'Cotizaciones que se convierten en venta', i: '✎', g: 'Ventas' },
  pedidos: { t: 'Pedidos web', s: 'Lo que te compran en la tienda online', i: '🛒', g: 'Ventas' },
  clientes: { t: 'Clientes', s: 'Datos y cuentas corrientes', i: '☺', g: 'Ventas' },
  productos: { t: 'Productos y stock', s: 'Precios, costos e inventario', i: '▣', g: 'Inventario' },
  compras: { t: 'Compras', s: 'Mercadería e insumos que compraste', i: '⇣', g: 'Inventario' },
  proveedores: { t: 'Proveedores', s: 'Datos y deudas con proveedores', i: '⚑', g: 'Inventario' },
  gastos: { t: 'Gastos', s: 'Luz, nafta, transporte, limpieza, impresión y más', i: '◔', g: 'Dinero' },
  caja: { t: 'Caja y bancos', s: 'Cuánta plata tenés y dónde', i: '◫', g: 'Dinero' },
  reportes: { t: 'Reportes', s: 'Ganancias, gastos y ventas por período', i: '◈', g: 'Dinero', admin: true },
  config: { t: 'Configuración', s: 'Negocio, ARCA, categorías, usuarios y respaldo', i: '⚙', g: 'Ajustes', admin: true },
};
function dibujarNav() {
  let grupo = null;
  let html = '';
  const bajos = stockBajo().length;
  for (const [k, v] of Object.entries(VISTAS)) {
    if (k === 'vender' || (v.admin && !esAdmin())) continue;
    if (v.g !== grupo) { grupo = v.g; if (grupo) html += `<div class="grupo">${grupo}</div>`; }
    const nuevos = cantPedidosNuevos();
    const cnt = k === 'pedidos' && nuevos ? `<span class="cnt azul" title="Pedidos nuevos">${nuevos}</span>` : k === 'productos' && bajos ? `<span class="cnt" title="Productos con stock bajo">${bajos}</span>` : '';
    html += `<button class="nav ${vista === k ? 'active' : ''}" data-ir="${k}"><i>${v.i}</i><span>${v.t}</span>${cnt}</button>`;
  }
  $('#nav').innerHTML = html;
}
function ir(v) {
  if (!VISTAS[v] || (VISTAS[v].admin && !esAdmin())) v = 'resumen';
  vista = v;
  history.replaceState(null, '', `#${v}`);
  $('#sidebar').classList.remove('abierto');
  $('#overlay').classList.remove('on');
  window.scrollTo(0, 0);
  render();
}

// ================= Render principal =================
function render() {
  const v = VISTAS[vista];
  $('#titulo').textContent = v.t;
  $('#subtitulo').textContent = v.s;
  $('#topActions').innerHTML = '';
  dibujarNav();
  const fn = { resumen: vResumen, vender: vVender, ventas: vVentas, presupuestos: vPresupuestos, pedidos: vPedidos, clientes: vClientes, productos: vProductos, compras: vCompras, proveedores: vProveedores, gastos: vGastos, caja: vCaja, reportes: vReportes, config: vConfig }[vista];
  $('#vista').innerHTML = fn();
  bindPeriodo();
  (BIND[vista] || (() => {}))();
}
async function recargar() {
  S = await api('/api/estado');
  pedidosNuevos = null;
  $('#nombreNegocio').textContent = S.negocio.nombre;
  $('#logoLetra').textContent = (S.negocio.nombre || 'G').trim()[0].toUpperCase();
  $('#rubroNegocio').textContent = S.negocio.condicion === 'ri' ? 'Responsable Inscripto' : 'Monotributo';
  $('#usuarioActual').innerHTML = `<b>${h(S.yo.nombre)}</b> · ${S.yo.rol === 'admin' ? 'Administrador' : 'Empleado'}<br>`;
  const b = $('#modoBadge');
  b.textContent = S.config.demo ? 'MODO DEMO' : S.config.produccion ? 'ARCA · PRODUCCIÓN' : 'ARCA · PRUEBAS';
  b.className = `badge ${S.config.demo ? 'demo' : 'real'}`;
  b.title = S.config.demo ? 'Las facturas no se envían a ARCA' : `CUIT ${S.config.cuit} · Punto de venta ${S.config.puntoVenta}`;
  if (!periodo) periodo = rango('mes');
  render();
}

// ================= Resumen =================
function vResumen() {
  const r = resultados();
  const saldos = saldosPorMedio();
  const disponible = sum(Object.values(saldos), (x) => x);
  const porCobrar = sum(S.clientes, (c) => Math.max(0, deudaCliente(c.id)));
  const porPagar = sum(S.proveedores, (p) => Math.max(0, deudaProveedor(p.id)));
  const alertas = [];
  if (S.config.demo) alertas.push(`<div class="alerta amarillo"><span>⚠ Estás en <b>modo demostración</b>: las facturas no se envían a ARCA.</span>${esAdmin() && !S.config.porEnv && !S.config.envDemo ? '<button class="btn sm" data-ir="config">Conectar ARCA</button>' : ''}</div>`);
  const pn = cantPedidosNuevos();
  if (pn) alertas.push(`<div class="alerta azul"><span>🛒 Tenés <b>${pn} pedido${pn > 1 ? 's' : ''} nuevo${pn > 1 ? 's' : ''}</b> de la tienda online.</span><button class="btn sm" data-ir="pedidos">Ver pedidos</button></div>`);
  const bajos = stockBajo();
  if (bajos.length) alertas.push(`<div class="alerta rojo"><span>▣ <b>${bajos.length} producto${bajos.length > 1 ? 's' : ''} con stock bajo:</b> ${bajos.slice(0, 4).map((p) => h(p.nombre)).join(', ')}${bajos.length > 4 ? '…' : ''}</span><button class="btn sm" data-ir="productos">Ver</button></div>`);
  const fp = fijosPendientes();
  if (fp.length) alertas.push(`<div class="alerta azul"><span>◔ Tenés <b>${fp.length} gasto${fp.length > 1 ? 's' : ''} fijo${fp.length > 1 ? 's' : ''}</b> sin cargar este mes (${money0(sum(fp, 'monto'))}).</span><button class="btn sm" data-a="cargarFijos">Cargar ahora</button></div>`);
  if (!S.productos.length && !S.ventas.length) alertas.push(`<div class="alerta verde"><span>👋 Para empezar: cargá tus <b>productos o servicios</b> y después hacé tu primera venta.</span><button class="btn sm" data-ir="productos">Cargar productos</button></div>`);

  // Últimos 6 meses
  const meses = [];
  const y = Number(S.hoy.slice(0, 4)); const m = Number(S.hoy.slice(5, 7));
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const k = d.toISOString().slice(0, 7);
    meses.push({ k, l: MESES[d.getUTCMonth()], v: sum(S.ventas.filter((x) => x.fecha.startsWith(k)), 'neto'), g: sum(S.gastos.filter((x) => x.fecha.startsWith(k)), 'monto') + sum(S.ventas.filter((x) => x.fecha.startsWith(k)), 'costo') });
  }
  const max = Math.max(1, ...meses.map((x) => Math.max(x.v, x.g)));
  const porCat = agrupar(r.g, 'categoria', 'monto');

  return `
  <div class="filtros">${filtroPeriodo()}</div>
  ${alertas.join('')}
  <div class="kpis">
    <div class="kpi azul" data-ir="ventas"><span>Ventas</span><b>${money0(r.ingresos)}</b><small>${r.v.length} venta${r.v.length === 1 ? '' : 's'}${S.negocio.condicion === 'ri' ? ' · sin IVA' : ''}</small></div>
    <div class="kpi" data-ir="gastos"><span>Gastos</span><b>${money0(r.gastos)}</b><small>${r.g.length} gasto${r.g.length === 1 ? '' : 's'}</small></div>
    <div class="kpi ${r.neto >= 0 ? 'verde' : 'rojo'}" ${esAdmin() ? 'data-ir="reportes"' : ''}><span>Ganancia</span><b>${money0(r.neto)}</b><small>ventas − costo − gastos</small></div>
    <div class="kpi" data-ir="caja"><span>Dinero disponible</span><b>${money0(disponible)}</b><small>caja y bancos</small></div>
    <div class="kpi" data-ir="clientes"><span>Te deben</span><b>${money0(porCobrar)}</b><small>clientes en cuenta corriente</small></div>
    <div class="kpi" data-ir="proveedores"><span>Debés</span><b>${money0(porPagar)}</b><small>a proveedores</small></div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Ventas vs costos y gastos <small>últimos 6 meses</small></h3>
      <div class="cols">${meses.map((x) => `<div class="col" title="${x.l}: ventas ${money0(x.v)} · costos y gastos ${money0(x.g)}"><div class="par"><div class="v" style="height:${(x.v / max) * 100}%"></div><div class="g" style="height:${(x.g / max) * 100}%"></div></div><small>${x.l}</small></div>`).join('')}</div>
      <div class="leyenda"><span><i style="background:var(--pri2)"></i>Ventas</span><span><i style="background:#f59e0b"></i>Costos + gastos</span></div>
    </div>
    <div class="card"><h3>Gastos por categoría <small>${h(nombrePeriodo())}</small></h3>${barras(porCat, true) || vacio('Sin gastos en el período', 'Cargá la luz, la nafta, la limpieza…')}</div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Últimas ventas <button class="btn sm" data-ir="ventas">Ver todas</button></h3>${tablaVentas(S.ventas.slice(0, 6), true)}</div>
    <div class="card"><h3>Dónde está tu plata <button class="btn sm" data-ir="caja">Caja</button></h3>
      <table><tbody>${Object.entries(saldos).map(([k, v]) => `<tr><td>${h(k)}</td><td class="r ${v < 0 ? 'neg' : ''}"><b>${money(v)}</b></td></tr>`).join('')}</tbody></table>
    </div>
  </div>`;
}
function nombrePeriodo() {
  return { hoy: 'hoy', mes: 'este mes', mesAnt: 'mes anterior', anio: 'este año', todo: 'todo', custom: `${fechaCorta(periodo.desde)} a ${fechaCorta(periodo.hasta)}` }[periodo.tipo];
}
function agrupar(lista, clave, valor) {
  const o = {};
  for (const x of lista) { const k = (typeof clave === 'function' ? clave(x) : x[clave]) || 'Sin datos'; o[k] = (o[k] || 0) + (Number(typeof valor === 'function' ? valor(x) : x[valor]) || 0); }
  return Object.entries(o).sort((a, b) => b[1] - a[1]);
}
function barras(pares, rojo) {
  if (!pares.length) return '';
  const max = Math.max(...pares.map((p) => p[1]), 1);
  const tot = sum(pares, (p) => p[1]);
  return `<div class="barras">${pares.map(([k, v]) => `<div class="barra"><span class="nom" title="${h(k)}">${h(k)}</span><div class="pista"><div class="lleno ${rojo ? 'rojo' : ''}" style="width:${(v / max) * 100}%"></div></div><span class="nowrap"><b>${money0(v)}</b> <small class="muted">${tot ? Math.round((v / tot) * 100) : 0}%</small></span></div>`).join('')}</div>`;
}
const vacio = (t, s = '') => `<div class="vacio"><b>${h(t)}</b>${h(s)}</div>`;

// ================= Vender =================
const SIN_FACTURA = 'Sin factura';
const esFiscal = (t) => /^Factura [ABC]$/.test(t);
const tituloCbte = (v) => (v.tipo === 'Presupuesto' ? 'Presupuesto' : esFiscal(v.tipo) ? v.tipo : 'Venta sin factura');
let desdePresupuesto = null; // presupuesto que se está convirtiendo en venta

function vVender() {
  if (ultimaVenta) {
    const v = ultimaVenta;
    const fiscal = esFiscal(v.tipo);
    return `<div class="card" style="max-width:580px;margin:auto"><div class="exito"><div class="ico">✓</div>
      <h2>${fiscal ? `${h(v.tipo)} ${nroCbte(v)} emitida` : `Venta N° ${v.numero} registrada`}</h2><p class="muted">${h(v.cliente.nombre)} · ${h(v.medioPago)}</p>
      ${fiscal ? `<div class="cae">CAE ${h(v.cae)}<br>Vence ${fechaCorta(v.vencimiento)}${v.demo ? '<br><b>Demostración: sin valor fiscal</b>' : ''}</div>` : `<div class="cae">Sin factura · comprobante interno<br>Ya entró a ${h(v.medioPago)}${v.medioPago === CC ? ' (queda debiendo)' : ''}</div>`}
      <h2 style="color:var(--pri)">${money(v.total)}</h2>
      ${S.email.activo ? (v.email?.enviado ? `<p class="ayuda">✉ Enviada por mail a <b>${h(v.email.para)}</b></p>` : v.email?.error ? `<p class="ayuda" style="color:var(--bad)">✉ No se pudo enviar a ${h(v.email.para)}: ${h(v.email.error)}</p>` : '') : ''}
      <div class="acciones" style="justify-content:center;flex-wrap:wrap"><button class="btn pri" data-a="verComprobante" data-id="${v.id}">🖨 Imprimir A4</button><button class="btn" data-a="verTicket" data-id="${v.id}">🧾 Ticket</button>${S.email.activo ? `<button class="btn" data-a="enviarMail" data-id="${v.id}">✉ ${v.email?.enviado ? 'Reenviar' : 'Enviar'} por mail</button>` : ''}<button class="btn" data-a="otraVenta">＋ Otra venta</button></div></div></div>`;
  }
  const mono = S.negocio.condicion === 'monotributo';
  const tipos = [...(mono ? [['Factura C', 'Factura C (ARCA)']] : [['Factura B', 'Factura B (ARCA)'], ['Factura A', 'Factura A (ARCA)']]), [SIN_FACTURA, 'Sin factura (comprobante interno)']];
  const p = desdePresupuesto;
  return `
  <datalist id="dlProductos">${S.productos.filter((x) => x.activo !== false).map((x) => `<option value="${h(x.nombre)}">${x.tipo === 'producto' ? `Stock: ${num(x.stock)}` : 'Servicio'} · ${money(x.precio)}</option>`).join('')}</datalist>
  ${p ? `<div class="alerta azul"><span>Convirtiendo en venta el <b>${p.origen === 'pedido' ? 'pedido web' : 'presupuesto'} N° ${p.numero}</b> de ${h(p.cliente?.nombre)}. Revisá los precios y elegí con o sin factura.</span><button class="btn sm" data-a="cancelarPresu">Cancelar</button></div>` : ''}
  <div class="venta-layout">
    <div class="card">
      <h3>Qué vendés</h3>
      <div class="items-head"><span>Producto o servicio</span><span>Cantidad</span><span id="hPrecio">Precio${mono ? '' : ' sin IVA'}</span><span class="sub r">Subtotal</span><span></span></div>
      <div class="items" id="items"></div>
      <button class="btn sm" id="masItem" style="margin-top:10px">＋ Agregar otro</button>
      <p class="ayuda" style="margin-top:10px">Escribí para buscar en tus productos. Si no existe, se vende igual como ítem suelto.</p>
    </div>
    <div class="card">
      <h3>Datos de la venta</h3>
      <div class="form" style="grid-template-columns:1fr">
        <label class="f">Cliente
          <select id="vCliente">${opciones(S.clientes.map((c) => [c.id, `${c.nombre}${c.cuit ? ` (${c.cuit})` : ''}`]), p?.clienteId || '', 'Consumidor final')}</select>
          <span class="ayuda"><button class="link" style="color:var(--pri)" data-a="nuevoClienteVenta">＋ Cliente nuevo</button></span>
        </label>
        ${S.email.activo ? `<label class="f" id="vEmailBox">Email del cliente (opcional)<input id="vEmail" type="email" placeholder="Para mandarle el comprobante" value="${h(p && !p.clienteId ? p.cliente?.email || '' : '')}"></label>` : ''}
        <label class="f">Comprobante<select id="vTipo">${opciones(tipos, p?.tipoFactura && tipos.some((t) => t[0] === p.tipoFactura) ? p.tipoFactura : '')}</select></label>
        <label class="f">Cobro en<select id="vMedio">${opciones(S.mediosPago, p?.medioPago || 'Efectivo')}</select><span class="ayuda">Caja, banco o billetera donde entra la plata</span></label>
        <label class="f">Nota (opcional)<input id="vNota" placeholder="Interna; en el presupuesto sale como observación"></label>
      </div>
      <div class="total-venta"><span>Total</span><b id="vTotal">$ 0,00</b></div>
      <div id="vDetalleIva" class="ayuda" style="margin-top:6px"></div>
      <button class="btn pri" id="emitir" style="width:100%;justify-content:center;margin-top:14px;padding:13px"></button>
      ${p ? '' : `<button class="btn" id="guardarPresu" style="width:100%;justify-content:center;margin-top:8px">📝 Guardar como presupuesto</button>`}
    </div>
  </div>`;
}
function textoEmitir() {
  const t = $('#vTipo').value;
  $('#emitir').textContent = esFiscal(t) ? `⚡ Emitir ${t}${S.config.demo ? ' (demo)' : ' en ARCA'}` : '✓ Registrar venta sin factura';
}
function filaItem() {
  const d = document.createElement('div');
  d.className = 'item';
  d.innerHTML = `<input class="iNom" list="dlProductos" placeholder="Buscar producto o escribir descripción">
    <input class="iCant" type="number" min="0" step="any" value="1">
    <input class="iPrecio" type="number" min="0" step="any" placeholder="0">
    <span class="sub">$ 0,00</span><button class="del" title="Quitar">✕</button>`;
  const nom = $('.iNom', d);
  nom.oninput = () => {
    const p = S.productos.find((x) => x.nombre.toLowerCase() === nom.value.trim().toLowerCase() && x.activo !== false);
    d.dataset.pid = p ? p.id : '';
    if (p) { $('.iPrecio', d).value = p.precio; nom.title = p.tipo === 'producto' ? `Stock: ${num(p.stock)} ${p.unidad}` : ''; }
    totalVenta();
  };
  $('.iCant', d).oninput = totalVenta;
  $('.iPrecio', d).oninput = totalVenta;
  $('.del', d).onclick = () => { if ($$('.item').length > 1) d.remove(); else { nom.value = ''; $('.iPrecio', d).value = ''; d.dataset.pid = ''; } totalVenta(); };
  $('#items').appendChild(d);
  return d;
}
function itemsVenta() {
  return $$('#items .item').map((d) => {
    const p = S.productos.find((x) => String(x.id) === d.dataset.pid);
    return { productoId: p?.id || null, nombre: $('.iNom', d).value.trim(), cantidad: Number($('.iCant', d).value), precio: Number($('.iPrecio', d).value), iva: p?.iva || 5 };
  }).filter((i) => i.nombre);
}
function totalVenta() {
  const tipo = $('#vTipo')?.value;
  let neto = 0; let iva = 0;
  const tasa = { 3: 0, 4: 0.105, 5: 0.21, 6: 0.27 };
  $$('#items .item').forEach((d) => {
    const st = (Number($('.iCant', d).value) || 0) * (Number($('.iPrecio', d).value) || 0);
    $('.sub', d).textContent = money(st);
    const p = S.productos.find((x) => String(x.id) === d.dataset.pid);
    neto += st;
    if (tipo === 'Factura A' || tipo === 'Factura B') iva += st * tasa[p?.iva || 5];
  });
  $('#vTotal').textContent = money(neto + iva);
  const discrimina = tipo === 'Factura A' || tipo === 'Factura B';
  $('#vDetalleIva').textContent = discrimina ? `Neto ${money(neto)} + IVA ${money(iva)}` : '';
  $('#hPrecio').textContent = discrimina ? 'Precio sin IVA' : 'Precio';
}

// ================= Ventas =================
function tablaVentas(lista, corta) {
  if (!lista.length) return vacio('Todavía no hay ventas', corta ? '' : 'Tocá “Nueva venta” para emitir tu primera factura.');
  return `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Comprobante</th><th>Cliente</th>${corta ? '' : '<th>Pago</th><th class="r">Ganancia</th>'}<th class="r">Total</th><th></th></tr></thead><tbody>
  ${lista.map((v) => `<tr><td class="nowrap">${fechaCorta(v.fecha)}</td><td class="nowrap">${esFiscal(v.tipo) ? `${h(v.tipo.replace('Factura ', 'FC '))} ${nroCbte(v)}` : `<span class="chip">sin factura</span> N° ${v.numero}`}${v.demo ? ' <span class="chip amarillo">demo</span>' : ''}</td><td>${h(v.cliente?.nombre)}</td>${corta ? '' : `<td><span class="chip ${v.medioPago === CC ? 'rojo' : ''}">${h(v.medioPago)}</span></td><td class="r ${v.neto - v.costo >= 0 ? '' : 'neg'}">${money0(v.neto - v.costo)}</td>`}<td class="r nowrap"><b>${money(v.total)}</b></td><td class="r nowrap">${S.email.activo ? `<button class="btn sm" data-a="enviarMail" data-id="${v.id}" title="${v.email?.enviado ? `Enviada a ${h(v.email.para)}` : v.email?.error ? h(`Error: ${v.email.error}`) : 'Enviar por mail'}">${v.email?.enviado ? '✉✓' : v.email?.error ? '✉!' : '✉'}</button> ` : ''}<button class="btn sm" data-a="verComprobante" data-id="${v.id}" title="Imprimir A4">🖨</button> <button class="btn sm" data-a="verTicket" data-id="${v.id}" title="Ticket térmico">🧾</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
function vVentas() {
  $('#topActions').innerHTML = `<button class="btn" data-a="exportar" data-tipo="ventas">⇩ Excel</button><button class="btn pri" data-ir="vender">＋ Nueva venta</button>`;
  const r = resultados();
  return `<div class="filtros">${filtroPeriodo()}<input type="search" id="buscar" placeholder="Buscar cliente o número…"><select id="fFiscal"><option value="">Con y sin factura</option><option value="si">Solo con factura</option><option value="no">Solo sin factura</option></select></div>
  <div class="kpis"><div class="kpi azul"><span>Total vendido</span><b>${money0(r.total)}</b><small>${r.v.length} ventas · ${money0(sum(r.v.filter((v) => !esFiscal(v.tipo)), 'total'))} sin factura</small></div>
  <div class="kpi"><span>Costo de lo vendido</span><b>${money0(r.costo)}</b><small>según costo de productos</small></div>
  <div class="kpi verde"><span>Ganancia bruta</span><b>${money0(r.bruta)}</b><small>${r.ingresos ? Math.round((r.bruta / r.ingresos) * 100) : 0}% de margen</small></div>
  <div class="kpi"><span>Ticket promedio</span><b>${money0(r.v.length ? r.total / r.v.length : 0)}</b><small>por venta</small></div></div>
  <div class="card" id="listaVentas">${tablaVentas(r.v)}</div>`;
}

// ================= Presupuestos =================
function vPresupuestos() {
  $('#topActions').innerHTML = `<button class="btn pri" data-a="nuevoPresu">＋ Nuevo presupuesto</button>`;
  const lista = S.presupuestos.map((p) => ({ ...p, est: p.estado === 'vendido' ? 'vendido' : p.validoHasta < S.hoy ? 'vencido' : 'pendiente' }));
  const pend = lista.filter((p) => p.est === 'pendiente');
  const vend = lista.filter((p) => p.est === 'vendido');
  return `<div class="filtros"><input type="search" id="buscar" placeholder="Buscar cliente o número…"><select id="fEstado">${opciones([['pendiente', 'Pendientes'], ['vendido', 'Vendidos'], ['vencido', 'Vencidos']], '', 'Todos')}</select></div>
  <div class="kpis"><div class="kpi azul"><span>Pendientes</span><b>${pend.length}</b><small>${money0(sum(pend, 'total'))}</small></div>
  <div class="kpi verde"><span>Convertidos en venta</span><b>${vend.length}</b><small>${lista.length ? Math.round((vend.length / lista.length) * 100) : 0}% de los presupuestos</small></div></div>
  <div class="card" id="lista"></div>`;
}
function listaPresupuestos() {
  const q = ($('#buscar')?.value || '').toLowerCase();
  const est = $('#fEstado')?.value;
  const lista = S.presupuestos.map((p) => ({ ...p, est: p.estado === 'vendido' ? 'vendido' : p.validoHasta < S.hoy ? 'vencido' : 'pendiente' }))
    .filter((p) => (!est || p.est === est) && (!q || `${p.cliente?.nombre} ${p.numero}`.toLowerCase().includes(q)));
  const chip = { pendiente: 'azul', vendido: 'verde', vencido: 'amarillo' };
  $('#lista').innerHTML = lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>N°</th><th>Cliente</th><th>Válido hasta</th><th>Estado</th><th class="r">Total</th><th></th></tr></thead><tbody>
  ${lista.map((p) => `<tr><td class="nowrap">${fechaCorta(p.fecha)}</td><td>${p.numero}</td><td>${h(p.cliente?.nombre)}</td><td class="nowrap">${fechaCorta(p.validoHasta)}</td><td><span class="chip ${chip[p.est]}">${p.est}</span></td><td class="r nowrap"><b>${money(p.total)}</b></td>
  <td class="r nowrap">${p.est !== 'vendido' ? `<button class="btn sm pri" data-a="convertirPresu" data-id="${p.id}" title="Convertir en venta">✓ Vender</button> ` : ''}<button class="btn sm" data-a="verComprobante" data-col="presupuestos" data-id="${p.id}" title="Imprimir A4">🖨</button> <button class="btn sm" data-a="verTicket" data-col="presupuestos" data-id="${p.id}" title="Ticket">🧾</button>${S.email.activo ? ` <button class="btn sm" data-a="enviarMail" data-col="presupuestos" data-id="${p.id}" title="Enviar por mail">✉</button>` : ''} <button class="btn sm rojo" data-a="borrar" data-col="presupuestos" data-id="${p.id}">✕</button></td></tr>`).join('')}
  </tbody></table></div>` : vacio('No hay presupuestos', 'Armalos desde “Nueva venta” → Guardar como presupuesto.');
}

// ================= Importar desde Excel =================
function importarExcel(tipo) {
  const prod = tipo === 'productos';
  let archivo = null;
  abrirModal(`Importar ${tipo} desde Excel`, `
    <div class="pasos-import">
      <p class="ayuda" style="margin-bottom:12px">Subí un Excel (.xlsx) o CSV. La primera fila tiene que tener los títulos (${prod ? 'Nombre, Precio, Costo, Stock, Código, Categoría…' : 'Nombre, CUIT o DNI, Teléfono, Email…'}). Si el ${prod ? 'producto' : 'cliente'} ya existe, se actualiza; si no, se crea.</p>
      <div class="top-actions" style="margin-bottom:14px"><a class="btn sm" href="/api/planilla/${tipo}.xlsx">⇩ Planilla modelo</a>${(prod ? S.productos : S.clientes).length ? `<a class="btn sm" href="/api/planilla/${tipo}.xlsx?datos=1">⇩ Mis ${tipo} para editar</a>` : ''}</div>
      <label class="btn pri" style="width:100%;justify-content:center;padding:14px">⇧ Elegir archivo<input type="file" id="archivoImport" accept=".xlsx,.csv,.txt" hidden></label>
      <div id="nombreImport" class="ayuda" style="margin-top:6px;text-align:center"></div>
      ${prod ? `<div class="form" style="margin-top:14px">
        <label class="check full"><input type="checkbox" id="impProveedor"> Es la lista de precios de un proveedor (el precio de la lista es mi <b>costo</b>)</label>
        <label class="f" id="impMargenBox">Margen de ganancia %<input id="impMargen" type="number" step="any" placeholder="Ej: 40"><span class="ayuda">Calcula el precio de venta si la planilla no lo trae</span></label>
        <label class="check full"><input type="checkbox" id="impSoloAct"> Solo actualizar los productos que ya tengo (no crear nuevos)</label>
      </div>` : ''}
      <div id="previaImport" style="margin-top:14px"></div>
    </div>`, true);
  const opciones = () => (prod ? { precioEsCosto: $('#impProveedor').checked, margen: $('#impMargen').value, soloActualizar: $('#impSoloAct').checked } : {});
  const previa = async () => {
    if (!archivo) return;
    const box = $('#previaImport');
    box.innerHTML = '<p class="ayuda">Leyendo el archivo…</p>';
    try {
      const r = await api(`/api/importar/${tipo}`, { method: 'POST', body: { ...archivo, opciones: opciones() } });
      const campos = prod ? [['codigo', 'Código'], ['nombre', 'Nombre'], ['categoria', 'Categoría'], ['costo', 'Costo'], ['precio', 'Precio'], ['stock', 'Stock']] : [['nombre', 'Nombre'], ['cuit', 'CUIT/DNI'], ['condicionIva', 'Condición'], ['telefono', 'Teléfono'], ['email', 'Email']];
      const val = (k, v) => (v === undefined || v === '' ? '' : ['costo', 'precio'].includes(k) ? money(v) : h(v));
      const cambio = (a) => Object.entries(a.cambios).map(([k, v]) => `${k}: ${['costo', 'precio'].includes(k) ? `${money(a.antes[k] || 0)} → <b>${money(v)}</b>` : `${h(a.antes[k] ?? '—')} → <b>${h(v)}</b>`}`).join(' · ');
      box.innerHTML = `
        <div class="ayuda" style="margin-bottom:8px">Columnas reconocidas: ${Object.entries(r.columnas).map(([k, t]) => `<span class="chip">${h(t)} → ${k}</span>`).join(' ')}</div>
        <div class="kpis" style="margin:8px 0"><div class="kpi verde"><span>Nuevos</span><b>${r.crear}</b></div><div class="kpi azul"><span>Se actualizan</span><b>${r.actualizar}</b></div><div class="kpi ${r.errores.length ? 'rojo' : ''}"><span>Con problemas</span><b>${r.errores.length}</b></div></div>
        ${r.crear ? `<h4 style="margin:10px 0 4px">Nuevos (primeros ${r.muestraCrear.length})</h4><div class="tabla-wrap"><table><thead><tr>${campos.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${r.muestraCrear.map((x) => `<tr>${campos.map(([k]) => `<td>${val(k, x[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
        ${r.actualizar ? `<h4 style="margin:10px 0 4px">Cambios (primeros ${r.muestraActualizar.length})</h4><div class="tabla-wrap"><table><tbody>${r.muestraActualizar.map((a) => `<tr><td><b>${h(a.nombre)}</b></td><td><small>${cambio(a)}</small></td></tr>`).join('')}</tbody></table></div>` : ''}
        ${r.errores.length ? `<h4 style="margin:10px 0 4px;color:var(--bad)">No se importan</h4><ul class="ayuda" style="margin-left:18px">${r.errores.slice(0, 10).map((e) => `<li>Fila ${e.fila}: ${h(e.error)}</li>`).join('')}${r.errores.length > 10 ? `<li>…y ${r.errores.length - 10} más</li>` : ''}</ul>` : ''}
        <div class="acciones" style="margin-top:14px"><button class="btn" data-a="cerrar">Cancelar</button><button class="btn pri" id="confirmarImport" ${r.crear + r.actualizar ? '' : 'disabled'}>✓ Importar ${r.crear + r.actualizar} ${tipo}</button></div>`;
      $('#confirmarImport').onclick = async () => {
        $('#confirmarImport').disabled = true;
        try {
          const f = await api(`/api/importar/${tipo}`, { method: 'POST', body: { ...archivo, opciones: opciones(), aplicar: true } });
          cerrarModal();
          toast(`Listo: ${f.creados} nuevos y ${f.actualizados} actualizados`);
          await recargar();
        } catch (e) { toast(e.message, true); $('#confirmarImport').disabled = false; }
      };
    } catch (e) { box.innerHTML = `<div class="alerta rojo"><span>${h(e.message)}</span></div>`; }
  };
  $('#archivoImport').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 15 * 1024 * 1024) return toast('El archivo es muy grande (máximo 15 MB)', true);
    const b64 = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.readAsDataURL(f); });
    archivo = { archivo: b64, nombre: f.name };
    $('#nombreImport').textContent = f.name;
    previa();
  };
  if (prod) ['#impProveedor', '#impSoloAct', '#impMargen'].forEach((s) => { $(s).onchange = previa; });
}

function aumentoPrecios() {
  const cats = [...new Set(S.productos.filter((p) => p.activo !== false).map((p) => p.categoria).filter(Boolean))];
  formulario('Aumentar o bajar precios', [
    { n: 'porcentaje', l: 'Porcentaje %', t: 'number', req: true, ayuda: '10 sube 10%. -5 baja 5%.' },
    { n: 'campo', l: 'Qué cambia', t: 'select', op: [['precio', 'Precio de venta'], ['costo', 'Costo'], ['ambos', 'Costo y precio']] },
    ...(cats.length ? [{ n: 'categoria', l: 'Categoría', t: 'select', op: [['', 'Todas'], ...cats] }] : []),
    { n: 'redondeo', l: 'Redondear precio a', t: 'select', op: [['0', 'Sin redondeo'], ['1', '$ 1'], ['10', '$ 10'], ['50', '$ 50'], ['100', '$ 100']] },
  ], { campo: 'precio', redondeo: '10' }, async (d) => {
    const n = S.productos.filter((p) => p.activo !== false && (!d.categoria || p.categoria === d.categoria)).length;
    if (!confirm(`Se va a cambiar un ${d.porcentaje}% el ${d.campo === 'ambos' ? 'costo y precio' : d.campo} de ${n} producto(s). ¿Seguir?`)) throw new Error('Cancelado');
    const r = await api('/api/productos/aumento', { method: 'POST', body: d });
    setTimeout(() => toast(`${r.actualizados} productos actualizados`), 300);
  });
}

// ================= Pedidos de la tienda online =================
let pedidosNuevos = null; // lo actualiza el aviso periódico
const cantPedidosNuevos = () => pedidosNuevos ?? (S.pedidos || []).filter((p) => p.estado === 'nuevo').length;
const ESTADOS_PEDIDO = { nuevo: ['Nuevo', 'azul'], confirmado: ['Confirmado', 'amarillo'], entregado: ['Entregado', 'verde'], vendido: ['Vendido', 'verde'], cancelado: ['Cancelado', 'rojo'] };
const urlTienda = () => `${location.origin}${S.tienda.activa ? '/' : '/tienda'}`;

function vPedidos() {
  $('#topActions').innerHTML = `<a class="btn" href="/tienda" target="_blank">🌐 Ver mi tienda</a>`;
  const t = S.tienda;
  const pend = S.pedidos.filter((p) => ['nuevo', 'confirmado'].includes(p.estado));
  return `${t.activa ? '' : `<div class="alerta amarillo"><span>La tienda online está <b>apagada</b>. Activala y elegí qué productos publicar.</span>${esAdmin() ? '<button class="btn sm" data-ir="config">Configurar tienda</button>' : ''}</div>`}
  <div class="filtros"><input type="search" id="buscar" placeholder="Buscar cliente o número…"><select id="fEstado">${opciones(Object.entries(ESTADOS_PEDIDO).map(([k, v]) => [k, v[0]]), '', 'Todos')}</select></div>
  <div class="kpis"><div class="kpi azul"><span>Por atender</span><b>${pend.length}</b><small>${money0(sum(pend, 'total'))}</small></div>
  <div class="kpi verde"><span>Vendidos</span><b>${S.pedidos.filter((p) => p.estado === 'vendido').length}</b><small>convertidos en venta</small></div>
  <div class="kpi"><span>Productos publicados</span><b>${S.productos.filter((p) => p.activo !== false && p.publicar).length}</b><small>de ${S.productos.filter((p) => p.activo !== false).length}</small></div></div>
  <div class="card" id="lista"></div>`;
}
function listaPedidos() {
  const q = ($('#buscar')?.value || '').toLowerCase();
  const est = $('#fEstado')?.value;
  const lista = S.pedidos.filter((p) => (!est || p.estado === est) && (!q || `${p.numero} ${p.cliente.nombre} ${p.cliente.telefono}`.toLowerCase().includes(q)));
  $('#lista').innerHTML = lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>N°</th><th>Fecha</th><th>Cliente</th><th>Entrega</th><th>Pago</th><th>Estado</th><th class="r">Total</th><th></th></tr></thead><tbody>
  ${lista.map((p) => `<tr class="${p.estado === 'nuevo' ? 'fila-nueva' : ''}"><td><b>${p.numero}</b></td><td class="nowrap">${fechaCorta(p.fecha)} <small class="muted">${h(p.hora || '')}</small></td><td>${h(p.cliente.nombre)}<br><small class="muted">${h(p.cliente.telefono)}</small></td>
  <td><small>${p.entrega === 'envio' ? `🚚 ${h(p.direccion)}` : '🏪 Retira'}</small></td><td><small>${h(p.pago)}</small></td><td><span class="chip ${ESTADOS_PEDIDO[p.estado]?.[1] || ''}">${ESTADOS_PEDIDO[p.estado]?.[0] || p.estado}</span></td>
  <td class="r nowrap"><b>${money(p.total)}</b></td><td class="r nowrap"><button class="btn sm" data-a="verPedido" data-id="${p.id}">Ver</button>${!['vendido', 'cancelado'].includes(p.estado) ? ` <button class="btn sm pri" data-a="convertirPedido" data-id="${p.id}">✓ Vender</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div>` : vacio(S.pedidos.length ? 'No hay pedidos con ese filtro' : 'Todavía no hay pedidos', S.tienda.activa ? `Compartí tu tienda: ${urlTienda()}` : 'Activá la tienda en Configuración.');
}
function linkWhatsApp(tel, texto) {
  let n = String(tel || '').replace(/\D/g, '');
  if (!n) return '';
  if (!n.startsWith('54')) n = `549${n.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1')}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}
function pedidoComoVenta(p) {
  const items = p.items.map((i) => ({ productoId: i.productoId, nombre: i.nombre, cantidad: i.cantidad, precio: i.precio }));
  if (p.envio) items.push({ productoId: null, nombre: 'Envío', cantidad: 1, precio: p.envio });
  return { origen: 'pedido', id: p.id, numero: p.numero, clienteId: null, cliente: { nombre: p.cliente.nombre, email: p.cliente.email }, items, medioPago: S.mediosPago.includes(p.pago) ? p.pago : 'Efectivo', tipoFactura: '' };
}

// ================= Fotos de productos =================
// Achica la imagen en el navegador (máx. 900 px, JPG) antes de subirla.
function achicarImagen(file, maxLado = 900) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxLado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => mal(new Error('No se pudo leer la imagen'));
    img.src = URL.createObjectURL(file);
  });
}
async function subirFoto(id, file) {
  const imagen = await achicarImagen(file);
  return api(`/api/productos/${id}/foto`, { method: 'POST', body: { imagen } });
}
const fotoProductoHTML = (p) => `<div class="full foto-prod"><span class="lbl">Foto para la tienda</span>
  <div class="foto-fila"><div id="fotoActual" class="foto-mini">${p?.foto ? `<img src="/fotos/${h(p.foto)}" alt="">` : '<small class="muted">Sin foto</small>'}</div>
  <label class="btn sm">📷 ${p?.foto ? 'Cambiar' : 'Elegir'} foto<input type="file" id="fotoProd" accept="image/*" hidden></label>${p?.foto ? `<button type="button" class="btn sm rojo" data-a="quitarFoto" data-id="${p.id}">Quitar</button>` : ''}</div></div>`;
function bindFotoProducto() {
  $('#fotoProd').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $('#fotoActual').innerHTML = `<img src="${await achicarImagen(f, 200)}" alt="">`;
  };
}
const guardarProducto = (id) => async (d) => {
  const r = await api(id ? `/api/productos/${id}` : '/api/productos', { method: id ? 'PUT' : 'POST', body: d });
  const f = $('#fotoProd')?.files[0];
  if (f) await subirFoto(r.item.id, f);
  return r;
};

// ================= Clientes =================
function vClientes() {
  $('#topActions').innerHTML = `${esAdmin() ? '<button class="btn" data-a="importar" data-tipo="clientes">⇧ Importar Excel</button><a class="btn" href="/api/planilla/clientes.xlsx?datos=1">⇩ Excel</a>' : ''}<button class="btn pri" data-a="nuevoCliente">＋ Nuevo cliente</button>`;
  const deudores = S.clientes.map((c) => ({ c, d: deudaCliente(c.id) }));
  const totalDeuda = sum(deudores, (x) => Math.max(0, x.d));
  return `<div class="filtros"><input type="search" id="buscar" placeholder="Buscar por nombre, CUIT o teléfono…"><label class="check"><input type="checkbox" id="soloDeudores"> Solo los que deben</label></div>
  <div class="kpis"><div class="kpi"><span>Clientes</span><b>${S.clientes.length}</b></div><div class="kpi rojo"><span>Te deben en total</span><b>${money0(totalDeuda)}</b><small>${deudores.filter((x) => x.d > 0.01).length} cliente(s) con saldo</small></div></div>
  <div class="card" id="lista"></div>`;
}
function listaClientes() {
  const q = ($('#buscar')?.value || '').toLowerCase();
  const solo = $('#soloDeudores')?.checked;
  const lista = S.clientes.map((c) => ({ ...c, deuda: deudaCliente(c.id), compras: sum(S.ventas.filter((v) => v.clienteId === c.id), 'total') }))
    .filter((c) => (!q || `${c.nombre} ${c.cuit} ${c.telefono}`.toLowerCase().includes(q)) && (!solo || c.deuda > 0.01));
  $('#lista').innerHTML = lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>Nombre</th><th>CUIT / DNI</th><th>Condición IVA</th><th>Teléfono</th><th class="r">Compró</th><th class="r">Saldo</th><th></th></tr></thead><tbody>
  ${lista.map((c) => `<tr><td><b>${h(c.nombre)}</b></td><td>${h(c.cuit)}</td><td><small>${h(c.condicionIva)}</small></td><td>${h(c.telefono)}</td><td class="r">${money0(c.compras)}</td><td class="r">${c.deuda > 0.01 ? `<span class="chip rojo">Debe ${money0(c.deuda)}</span>` : '<span class="chip verde">Al día</span>'}</td>
  <td class="r nowrap"><button class="btn sm" data-a="cuentaCliente" data-id="${c.id}">Cuenta</button> <button class="btn sm" data-a="editarCliente" data-id="${c.id}">✎</button></td></tr>`).join('')}</tbody></table></div>` : vacio(S.clientes.length ? 'No hay resultados' : 'Todavía no cargaste clientes', 'Podés venderle a consumidor final sin cargar nada.');
}
const camposCliente = () => [
  { n: 'nombre', l: 'Nombre o razón social', req: true, full: true },
  { n: 'cuit', l: 'CUIT o DNI', ayuda: 'Necesario para Factura A o montos grandes' },
  { n: 'condicionIva', l: 'Condición frente al IVA', t: 'select', op: CONDICIONES_IVA },
  { n: 'telefono', l: 'Teléfono' }, { n: 'email', l: 'Email', t: 'email' },
  { n: 'direccion', l: 'Dirección', full: true },
  { n: 'limiteCredito', l: 'Límite de fiado ($)', t: 'number', ayuda: '0 = sin límite' },
  { n: 'notas', l: 'Notas', t: 'textarea', full: true },
];

// ================= Productos =================
function vProductos() {
  $('#topActions').innerHTML = `${esAdmin() ? '<button class="btn" data-a="importar" data-tipo="productos">⇧ Importar Excel</button><a class="btn" href="/api/planilla/productos.xlsx?datos=1">⇩ Excel</a><button class="btn" data-a="aumento">% Precios</button><button class="btn" data-a="publicarTodos" data-p="1" title="Publicar en la tienda online todos los productos con precio">🌐 Publicar todos</button>' : ''}<button class="btn" data-a="ajusteStock">± Ajustar stock</button><button class="btn pri" data-a="nuevoProducto">＋ Nuevo</button>`;
  const act = S.productos.filter((p) => p.activo !== false);
  const prods = act.filter((p) => p.tipo === 'producto');
  const cats = [...new Set(act.map((p) => p.categoria).filter(Boolean))];
  return `<div class="filtros"><input type="search" id="buscar" placeholder="Buscar por nombre o código…">
    <select id="fTipo"><option value="">Productos y servicios</option><option value="producto">Solo productos</option><option value="servicio">Solo servicios</option><option value="bajo">Stock bajo</option></select>
    ${cats.length ? `<select id="fCat">${opciones(cats, '', 'Todas las categorías')}</select>` : ''}</div>
  <div class="kpis"><div class="kpi"><span>Productos y servicios</span><b>${act.length}</b></div>
  <div class="kpi"><span>Mercadería en stock (a costo)</span><b>${money0(sum(prods, (p) => Math.max(0, p.stock) * p.costo))}</b><small>a precio de venta: ${money0(sum(prods, (p) => Math.max(0, p.stock) * p.precio))}</small></div>
  <div class="kpi ${stockBajo().length ? 'rojo' : 'verde'}"><span>Con stock bajo</span><b>${stockBajo().length}</b><small>hay que reponer</small></div></div>
  <div class="card" id="lista"></div>`;
}
function listaProductos() {
  const q = ($('#buscar')?.value || '').toLowerCase();
  const t = $('#fTipo')?.value;
  const cat = $('#fCat')?.value;
  const bajos = new Set(stockBajo().map((p) => p.id));
  const lista = S.productos.filter((p) => p.activo !== false && (!q || `${p.nombre} ${p.codigo}`.toLowerCase().includes(q)) && (!t || (t === 'bajo' ? bajos.has(p.id) : p.tipo === t)) && (!cat || p.categoria === cat));
  $('#lista').innerHTML = lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>Nombre</th><th>Categoría</th><th class="r">Costo</th><th class="r">Precio</th><th class="r">Margen</th><th class="r">Stock</th><th></th></tr></thead><tbody>
  ${lista.map((p) => { const mg = p.precio ? ((p.precio - p.costo) / p.precio) * 100 : 0; return `<tr><td><div class="prod-celda">${p.foto ? `<img class="mini-foto" src="/fotos/${h(p.foto)}" alt="" loading="lazy">` : ''}<div><b>${h(p.nombre)}</b>${p.codigo ? ` <small class="muted">${h(p.codigo)}</small>` : ''}<br><small class="muted">${p.tipo === 'servicio' ? 'Servicio' : 'Producto'} · ${h(p.unidad)}</small></div></div></td><td>${h(p.categoria)}</td><td class="r">${money(p.costo)}</td><td class="r"><b>${money(p.precio)}</b></td><td class="r ${mg < 0 ? 'neg' : ''}">${p.costo ? `${Math.round(mg)}%` : '—'}</td>
  <td class="r">${p.tipo === 'servicio' ? '<span class="muted">—</span>' : `<span class="chip ${bajos.has(p.id) ? 'rojo' : 'verde'}">${num(p.stock)} ${h(p.unidad)}</span>`}</td>
  <td class="r nowrap">${p.tipo === 'producto' ? `<button class="btn sm" data-a="ajusteStock" data-id="${p.id}" title="Ajustar stock">±</button> ` : ''}${esAdmin() ? `<button class="btn sm ${p.publicar ? 'pri' : ''}" data-a="togglePublicar" data-id="${p.id}" title="${p.publicar ? 'Está en la tienda (tocá para ocultar)' : 'No está en la tienda (tocá para publicar)'}">🌐</button> ` : ''}<button class="btn sm" data-a="editarProducto" data-id="${p.id}">✎</button></td></tr>`; }).join('')}</tbody></table></div>`
    : vacio(S.productos.length ? 'No hay resultados' : 'Cargá tus productos o servicios', 'Con costo y precio la app calcula tu ganancia y controla el stock.');
}
const camposProducto = () => [
  { n: 'nombre', l: 'Nombre', req: true, full: true },
  { n: 'tipo', l: 'Tipo', t: 'select', op: [['producto', 'Producto (lleva stock)'], ['servicio', 'Servicio (sin stock)']] },
  { n: 'unidad', l: 'Unidad', t: 'select', op: S.unidades.length ? S.unidades : ['unidad'] },
  { n: 'costo', l: 'Costo ($)', t: 'number', ayuda: 'Lo que te cuesta a vos' },
  { n: 'precio', l: `Precio de venta ($)${S.negocio.condicion === 'ri' ? ' sin IVA' : ''}`, t: 'number', req: true },
  ...(S.negocio.condicion === 'ri' ? [{ n: 'iva', l: 'Alícuota IVA', t: 'select', op: IVAS }] : []),
  { n: 'categoria', l: 'Categoría', lista: [...new Set(S.productos.map((p) => p.categoria).filter(Boolean))] },
  { n: 'codigo', l: 'Código (opcional)' },
  { n: 'stock', l: 'Stock inicial', t: 'number', soloNuevo: true },
  { n: 'stockMin', l: 'Avisar cuando queden', t: 'number', ayuda: 'Stock mínimo' },
  { n: 'publicar', l: 'Mostrar en la tienda online', t: 'select', op: [['si', 'Sí, publicar'], ['no', 'No']] },
  { n: 'descripcionWeb', l: 'Descripción para la tienda (opcional)', t: 'textarea', full: true },
];

// ================= Compras =================
function vCompras() {
  $('#topActions').innerHTML = `<button class="btn" data-a="exportar" data-tipo="compras">⇩ Excel</button><button class="btn pri" data-a="nuevaCompra">＋ Registrar compra</button>`;
  const c = S.compras.filter((x) => enP(x.fecha));
  return `<div class="filtros">${filtroPeriodo()}</div>
  <div class="kpis"><div class="kpi"><span>Compras del período</span><b>${money0(sum(c, 'total'))}</b><small>${c.length} compra(s)</small></div>
  <div class="kpi"><span>En cuenta corriente</span><b>${money0(sum(c.filter((x) => x.medioPago === CC), 'total'))}</b><small>a pagar</small></div></div>
  <div class="card">${c.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor</th><th>Comprobante</th><th>Detalle</th><th>Pago</th><th class="r">Total</th><th></th></tr></thead><tbody>
  ${c.map((x) => `<tr><td>${fechaCorta(x.fecha)}</td><td><b>${h(x.proveedor)}</b></td><td>${h(x.comprobante)}</td><td><small>${x.items.map((i) => `${num(i.cantidad)} × ${h(i.nombre)}`).join(', ')}</small></td><td><span class="chip ${x.medioPago === CC ? 'rojo' : ''}">${h(x.medioPago)}</span></td><td class="r"><b>${money(x.total)}</b></td><td class="r">${esAdmin() ? `<button class="btn sm rojo" data-a="borrarCompra" data-id="${x.id}" title="Borrar y descontar stock">✕</button>` : ''}</td></tr>`).join('')}
  </tbody></table></div>` : vacio('No hay compras en este período', 'Registrá la mercadería que comprás: suma stock y actualiza el costo.')}</div>`;
}

// ================= Proveedores =================
function vProveedores() {
  $('#topActions').innerHTML = `<button class="btn pri" data-a="nuevoProveedor">＋ Nuevo proveedor</button>`;
  const lista = S.proveedores.map((p) => ({ ...p, deuda: deudaProveedor(p.id), comprado: sum(S.compras.filter((c) => c.proveedorId === p.id), 'total') }));
  return `<div class="kpis"><div class="kpi"><span>Proveedores</span><b>${S.proveedores.length}</b></div><div class="kpi rojo"><span>Les debés en total</span><b>${money0(sum(lista, (p) => Math.max(0, p.deuda)))}</b></div></div>
  <div class="card">${lista.length ? `<div class="tabla-wrap"><table><thead><tr><th>Nombre</th><th>CUIT</th><th>Rubro</th><th>Teléfono</th><th class="r">Comprado</th><th class="r">Saldo</th><th></th></tr></thead><tbody>
  ${lista.map((p) => `<tr><td><b>${h(p.nombre)}</b></td><td>${h(p.cuit)}</td><td>${h(p.rubro)}</td><td>${h(p.telefono)}</td><td class="r">${money0(p.comprado)}</td><td class="r">${p.deuda > 0.01 ? `<span class="chip rojo">Debés ${money0(p.deuda)}</span>` : '<span class="chip verde">Al día</span>'}</td>
  <td class="r nowrap"><button class="btn sm" data-a="cuentaProveedor" data-id="${p.id}">Cuenta</button> <button class="btn sm" data-a="editarProveedor" data-id="${p.id}">✎</button></td></tr>`).join('')}</tbody></table></div>` : vacio('Todavía no cargaste proveedores')}</div>`;
}
const camposProveedor = () => [
  { n: 'nombre', l: 'Nombre o razón social', req: true, full: true }, { n: 'cuit', l: 'CUIT' }, { n: 'rubro', l: 'Qué te vende', lista: ['Mercadería', 'Insumos', 'Combustible', 'Servicios', 'Limpieza', 'Librería e impresión'] },
  { n: 'telefono', l: 'Teléfono' }, { n: 'email', l: 'Email', t: 'email' }, { n: 'direccion', l: 'Dirección', full: true }, { n: 'notas', l: 'Notas', t: 'textarea', full: true },
];

// ================= Gastos =================
function vGastos() {
  $('#topActions').innerHTML = `<button class="btn" data-a="exportar" data-tipo="gastos">⇩ Excel</button><button class="btn pri" data-a="nuevoGasto">＋ Cargar gasto</button>`;
  const g = S.gastos.filter((x) => enP(x.fecha));
  const fijosIds = new Set(S.categoriasGasto.filter((c) => c.tipo === 'fijo').map((c) => c.id));
  const fijos = sum(g.filter((x) => fijosIds.has(x.categoriaId)), 'monto');
  const r = resultados();
  const fp = fijosPendientes();
  return `<div class="filtros">${filtroPeriodo()}<select id="fCat">${opciones(S.categoriasGasto.map((c) => [c.id, c.nombre]), '', 'Todas las categorías')}</select><input type="search" id="buscar" placeholder="Buscar…"></div>
  <div class="kpis"><div class="kpi rojo"><span>Gastos del período</span><b>${money0(sum(g, 'monto'))}</b><small>${g.length} gasto(s)</small></div>
  <div class="kpi"><span>Fijos</span><b>${money0(fijos)}</b><small>alquiler, luz, sueldos…</small></div>
  <div class="kpi"><span>Variables</span><b>${money0(sum(g, 'monto') - fijos)}</b><small>nafta, limpieza, impresión…</small></div>
  <div class="kpi"><span>Gastos / ventas</span><b>${r.ingresos ? Math.round((r.gastos / r.ingresos) * 100) : 0}%</b><small>de cada $100 vendidos</small></div></div>
  <div class="grid g2">
    <div class="card"><h3>Por categoría</h3>${barras(agrupar(g, 'categoria', 'monto'), true) || vacio('Sin gastos en el período')}</div>
    <div class="card"><h3>Gastos fijos mensuales ${esAdmin() ? '<button class="btn sm" data-a="nuevoFijo">＋ Agregar</button>' : ''}</h3>
      ${S.gastosFijos.length ? `<table><tbody>${S.gastosFijos.map((f) => `<tr><td>${h(f.descripcion || f.categoria)}<br><small class="muted">${h(f.categoria)} · día ${f.dia}</small></td><td class="r"><b>${money0(f.monto)}</b></td><td class="r nowrap">${fp.includes(f) ? '<span class="chip amarillo">pendiente</span>' : '<span class="chip verde">cargado</span>'} ${esAdmin() ? `<button class="btn sm rojo" data-a="borrar" data-col="gastosFijos" data-id="${f.id}">✕</button>` : ''}</td></tr>`).join('')}</tbody></table>
      ${fp.length ? `<button class="btn pri sm" data-a="cargarFijos" style="margin-top:12px">Cargar los ${fp.length} pendientes de este mes</button>` : ''}`
      : vacio('Sin gastos fijos', 'Cargá alquiler, luz, internet… y cada mes los sumás con un clic.')}
    </div>
  </div>
  <div class="card" id="lista"></div>`;
}
function listaGastos() {
  const q = ($('#buscar')?.value || '').toLowerCase();
  const cat = Number($('#fCat')?.value) || null;
  const g = S.gastos.filter((x) => enP(x.fecha) && (!cat || x.categoriaId === cat) && (!q || `${x.categoria} ${x.descripcion} ${x.comprobante}`.toLowerCase().includes(q))).sort((a, b) => b.fecha.localeCompare(a.fecha));
  $('#lista').innerHTML = g.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Categoría</th><th>Descripción</th><th>Pago</th><th class="r">Monto</th><th></th></tr></thead><tbody>
  ${g.map((x) => `<tr><td>${fechaCorta(x.fecha)}</td><td><span class="chip">${h(x.categoria)}</span></td><td>${h(x.descripcion)}${x.comprobante ? ` <small class="muted">#${h(x.comprobante)}</small>` : ''}</td><td><small>${h(x.medioPago)}</small></td><td class="r"><b>${money(x.monto)}</b></td>
  <td class="r nowrap"><button class="btn sm" data-a="editarGasto" data-id="${x.id}">✎</button> <button class="btn sm rojo" data-a="borrar" data-col="gastos" data-id="${x.id}">✕</button></td></tr>`).join('')}</tbody></table></div>`
    : vacio('No hay gastos para mostrar', 'Tocá “Cargar gasto” para sumar luz, nafta, limpieza, impresiones…');
}
const camposGasto = () => [
  { n: 'categoriaId', l: 'Categoría', t: 'select', op: S.categoriasGasto.map((c) => [c.id, c.nombre]), req: true },
  { n: 'monto', l: 'Monto ($)', t: 'number', req: true },
  { n: 'fecha', l: 'Fecha', t: 'date' },
  { n: 'medioPago', l: 'Cómo lo pagaste', t: 'select', op: S.mediosPago },
  { n: 'descripcion', l: 'Descripción', full: true, ph: 'Ej: carga de nafta, resma A4, factura de luz…' },
  { n: 'proveedorId', l: 'Proveedor (opcional)', t: 'select', op: S.proveedores.map((p) => [p.id, p.nombre]), vacio: 'Ninguno', ayuda: 'Obligatorio si queda en cuenta corriente' },
  { n: 'comprobante', l: 'N° de comprobante (opcional)' },
];

// ================= Caja =================
function vCaja() {
  $('#topActions').innerHTML = `<button class="btn" data-a="transferir">⇄ Pasar entre cuentas</button><button class="btn" data-a="movimiento" data-tipo="egreso">− Retiro / egreso</button><button class="btn pri" data-a="movimiento" data-tipo="ingreso">＋ Ingreso / aporte</button>`;
  const saldos = saldosPorMedio();
  const mov = movimientosCaja().filter((m) => enP(m.fecha));
  const entra = sum(mov.filter((m) => m.monto > 0), 'monto');
  const sale = -sum(mov.filter((m) => m.monto < 0), 'monto');
  return `<div class="kpis">${Object.entries(saldos).map(([k, v]) => `<div class="kpi ${v < 0 ? 'rojo' : ''}"><span>${h(k)}</span><b>${money0(v)}</b></div>`).join('')}<div class="kpi azul"><span>Total disponible</span><b>${money0(sum(Object.values(saldos), (x) => x))}</b></div></div>
  <div class="filtros">${filtroPeriodo()}<select id="fMedio">${opciones(mediosSinCC(), '', 'Todos los medios')}</select></div>
  <div class="kpis"><div class="kpi verde"><span>Entró</span><b>${money0(entra)}</b><small>${h(nombrePeriodo())}</small></div><div class="kpi rojo"><span>Salió</span><b>${money0(sale)}</b></div><div class="kpi"><span>Diferencia</span><b class="${entra - sale < 0 ? 'neg' : ''}">${money0(entra - sale)}</b></div></div>
  <div class="card" id="lista"></div>`;
}
function listaCaja() {
  const med = $('#fMedio')?.value;
  const mov = movimientosCaja().filter((m) => enP(m.fecha) && (!med || m.medio === med));
  $('#lista').innerHTML = mov.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Concepto</th><th>Medio</th><th class="r">Monto</th><th></th></tr></thead><tbody>
  ${mov.map((m) => `<tr><td>${fechaCorta(m.fecha)}</td><td><small>${h(m.origen)}</small></td><td>${h(m.concepto)}</td><td><small>${h(m.medio)}</small></td><td class="r ${m.monto < 0 ? 'neg' : 'pos'}"><b>${m.monto < 0 ? '−' : '+'} ${money(Math.abs(m.monto))}</b></td><td class="r">${m.col ? `<button class="btn sm rojo" data-a="borrar" data-col="${m.col}" data-id="${m.id}">✕</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
    : vacio('Sin movimientos en este período');
}

// ================= Reportes =================
function vReportes() {
  $('#topActions').innerHTML = `<button class="btn" onclick="print()">🖨 Imprimir</button>`;
  const r = resultados();
  const porProd = {};
  for (const v of r.v) for (const it of v.items || []) {
    const k = it.nombre;
    porProd[k] = porProd[k] || { cant: 0, total: 0, costo: 0 };
    porProd[k].cant += it.cantidad; porProd[k].total += it.base; porProd[k].costo += (it.costo || 0) * it.cantidad;
  }
  const prods = Object.entries(porProd).sort((a, b) => b[1].total - a[1].total);
  const fijosIds = new Set(S.categoriasGasto.filter((c) => c.tipo === 'fijo').map((c) => c.id));
  const gCat = agrupar(r.g, 'categoria', 'monto');
  const qs = `desde=${periodo.desde}&hasta=${periodo.hasta}`;
  return `<div class="filtros">${filtroPeriodo()}</div>
  <div class="grid g2">
    <div class="card"><h3>Estado de resultados <small>${h(nombrePeriodo())}</small></h3>
      <table class="er"><tbody>
      <tr><td>Ventas${S.negocio.condicion === 'ri' ? ' (sin IVA)' : ''}</td><td class="r">${money(r.ingresos)}</td></tr>
      <tr><td>− Costo de lo vendido</td><td class="r">${money(r.costo)}</td></tr>
      <tr class="tot"><td>Ganancia bruta</td><td class="r">${money(r.bruta)}</td></tr>
      <tr><td>− Gastos fijos</td><td class="r">${money(sum(r.g.filter((g) => fijosIds.has(g.categoriaId)), 'monto'))}</td></tr>
      <tr><td>− Gastos variables</td><td class="r">${money(sum(r.g.filter((g) => !fijosIds.has(g.categoriaId)), 'monto'))}</td></tr>
      ${gCat.map(([k, v]) => `<tr class="sub"><td>${h(k)}</td><td class="r">${money(v)}</td></tr>`).join('')}
      <tr class="tot"><td>Ganancia neta</td><td class="r ${r.neto < 0 ? 'neg' : 'pos'}">${money(r.neto)}</td></tr>
      </tbody></table>
      <p class="ayuda" style="margin-top:10px">Margen neto: <b>${r.ingresos ? Math.round((r.neto / r.ingresos) * 100) : 0}%</b>. Las compras de mercadería no se restan acá: se restan cuando vendés esos productos (costo de lo vendido). Compras del período: ${money0(r.compras)}.</p>
    </div>
    <div class="card"><h3>Gastos por categoría</h3>${barras(gCat, true) || vacio('Sin gastos')}</div>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Lo más vendido</h3>${prods.length ? `<div class="tabla-wrap"><table><thead><tr><th>Producto / servicio</th><th class="r">Cant.</th><th class="r">Vendido</th><th class="r">Ganancia</th></tr></thead><tbody>${prods.slice(0, 15).map(([k, x]) => `<tr><td>${h(k)}</td><td class="r">${num(x.cant)}</td><td class="r">${money0(x.total)}</td><td class="r">${money0(x.total - x.costo)}</td></tr>`).join('')}</tbody></table></div>` : vacio('Sin ventas')}</div>
    <div class="card"><h3>Mejores clientes</h3>${barras(agrupar(r.v, (v) => v.cliente?.nombre, 'total').slice(0, 10)) || vacio('Sin ventas')}
      <h3 style="margin-top:20px">Cómo te pagan</h3>${barras(agrupar(r.v, 'medioPago', 'total')) || vacio('Sin ventas')}</div>
  </div>
  <div class="card"><h3>Descargar para Excel o tu contador <small>${h(nombrePeriodo())}</small></h3>
    <div class="top-actions">${['ventas', 'gastos', 'compras', 'productos'].map((t) => `<a class="btn" href="/api/exportar/${t}.csv?${qs}">⇩ ${t[0].toUpperCase() + t.slice(1)}</a>`).join('')}</div></div>`;
}

// ================= Configuración =================
function vConfig() {
  const n = S.negocio;
  return `${cardArca()}
  ${cardTienda()}
  <div class="grid g2">
  <div class="card"><h3>Datos del negocio</h3>
    <form id="fNegocio" class="form">
      <label class="f full">Nombre<input name="nombre" value="${h(n.nombre)}" required></label>
      <label class="f">Condición<select name="condicion">${opciones([['monotributo', 'Monotributo (Factura C)'], ['ri', 'Responsable Inscripto (A y B)']], n.condicion)}</select></label>
      <label class="f">Inicio de actividades<input name="inicioActividades" type="date" value="${h(n.inicioActividades)}"></label>
      <label class="f full">Dirección<input name="direccion" value="${h(n.direccion)}"></label>
      <label class="f">Teléfono<input name="telefono" value="${h(n.telefono)}"></label>
      <label class="f">Email<input name="email" value="${h(n.email)}"></label>
      <label class="f full">Unidades de medida <span class="ayuda">separadas por coma</span><input name="unidades" value="${h(S.unidades.join(', '))}"></label>
      <div class="full acciones"><button class="btn pri">Guardar</button></div>
    </form>
  </div>
  <div>
    ${cardMedios()}
    <div style="height:16px"></div>
    ${cardEmail()}
    <div class="card"><h3>Respaldo</h3>
      <p class="ayuda" style="margin-bottom:12px">Descargá una copia de todos tus datos seguido. Si cambiás de compu o de hosting, la restaurás acá.</p>
      <div class="top-actions"><a class="btn" href="/api/backup">⇩ Descargar respaldo</a><label class="btn">⇧ Restaurar<input type="file" id="archivoRespaldo" accept=".json" hidden></label></div>
    </div>
  </div></div>
  <div class="grid g2">
    <div class="card"><h3>Categorías de gastos <button class="btn sm" data-a="nuevaCategoria">＋ Agregar</button></h3>
      <div class="tabla-wrap"><table><tbody>${S.categoriasGasto.map((c) => `<tr><td>${h(c.nombre)}</td><td><span class="chip ${c.tipo === 'fijo' ? 'azul' : ''}">${c.tipo}</span></td><td class="r nowrap"><button class="btn sm" data-a="editarCategoria" data-id="${c.id}">✎</button> <button class="btn sm rojo" data-a="borrar" data-col="categoriasGasto" data-id="${c.id}">✕</button></td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h3>Usuarios <button class="btn sm" data-a="nuevoUsuario">＋ Agregar</button></h3>
      <table><tbody>${S.usuarios.map((u) => `<tr><td><b>${h(u.nombre)}</b><br><small class="muted">${h(u.usuario)}</small></td><td><span class="chip ${u.rol === 'admin' ? 'azul' : ''}">${u.rol === 'admin' ? 'Administrador' : 'Empleado'}</span></td><td class="r">${u.id !== S.yo.id ? `<button class="btn sm rojo" data-a="borrarUsuario" data-id="${u.id}">✕</button>` : '<small class="muted">vos</small>'}</td></tr>`).join('')}</tbody></table>
      <p class="ayuda" style="margin-top:10px">Los empleados pueden vender, cargar gastos y compras, pero no ven reportes ni configuración.</p></div>
  </div>`;
}

function cardMedios() {
  const sugeridos = ['Transferencia', 'Mercado Pago', 'Ualá', 'Naranja X', 'Brubank', 'Cuenta DNI', 'MODO', 'Personal Pay', 'Lemon', 'Prex', 'Tarjeta de débito', 'Tarjeta de crédito', 'Cheque', 'Dólares'].filter((m) => !S.mediosPago.includes(m));
  return `<div class="card"><h3>Cajas, bancos y billeteras</h3>
    <p class="ayuda" style="margin-bottom:10px">Cada uno tiene su saldo en <b>Caja y bancos</b>. Agregá tus billeteras virtuales y cuentas.</p>
    <div class="chips-medios">${S.mediosPago.map((m) => `<span class="chip ${m === CC ? 'rojo' : 'azul'}">${h(m)}${['Efectivo', CC].includes(m) ? '' : ` <button class="link" data-a="quitarMedio" data-m="${h(m)}" title="Quitar">✕</button>`}</span>`).join('')}</div>
    <div class="top-actions" style="margin-top:12px"><input id="nuevoMedio" placeholder="Ej: Banco Nación, Ualá…" style="flex:1;min-width:160px"><button class="btn sm pri" data-a="agregarMedio">＋ Agregar</button></div>
    ${sugeridos.length ? `<div class="ayuda" style="margin-top:10px">Rápido: ${sugeridos.map((m) => `<button class="btn sm" data-a="agregarMedio" data-m="${h(m)}">＋ ${h(m)}</button>`).join(' ')}</div>` : ''}
  </div>`;
}

function cardTienda() {
  const t = S.tienda;
  const medios = [...new Set([...mediosSinCC(), ...t.pagos])];
  const publicados = S.productos.filter((p) => p.activo !== false && p.publicar).length;
  return `<div class="card" style="margin-bottom:16px"><h3>Tienda online <span class="chip ${t.activa ? 'verde' : ''}">${t.activa ? 'Abierta' : 'Apagada'}</span></h3>
    <p class="ayuda" style="margin-bottom:12px">Tu catálogo con carrito en <b>${h(location.origin)}/</b>. Los pedidos llegan a <b>Pedidos web</b> y con un clic los convertís en venta (con o sin factura). Cuando la activás, este sistema pasa a <b>${h(location.origin)}/admin</b>.
    Productos publicados: <b>${publicados}</b> — elegilos en <a href="#productos" data-ir="productos">Productos</a> (🌐).</p>
    <form id="fTienda" class="form">
      <label class="check full"><input type="checkbox" name="activa" ${t.activa ? 'checked' : ''}> <b>Tienda abierta</b> (recibe pedidos)</label>
      <label class="f">Nombre en la tienda<input name="titulo" value="${h(t.titulo)}" placeholder="${h(S.negocio.nombre)}"></label>
      <label class="f">WhatsApp<input name="whatsapp" value="${h(t.whatsapp)}" placeholder="Ej: 5493482123456" inputmode="tel"><span class="ayuda">Con código de país, sin espacios</span></label>
      <label class="f full">Descripción<input name="descripcion" value="${h(t.descripcion)}" placeholder="Ej: Librería y fotocopias. Envíos en el día."></label>
      <label class="f">Horarios<input name="horarios" value="${h(t.horarios)}" placeholder="Lun a Sáb 8 a 20 hs"></label>
      <label class="f">Color<input name="color" type="color" value="${h(t.color)}"></label>
      <div class="full grupo-form"><b>Entrega</b>
        <label class="check"><input type="checkbox" name="retiro" ${t.retiro ? 'checked' : ''}> Retiro en el local</label>
        <label class="check"><input type="checkbox" name="envio" ${t.envio ? 'checked' : ''}> Envío a domicilio</label></div>
      <label class="f">Costo de envío ($)<input name="costoEnvio" type="number" step="any" value="${h(t.costoEnvio)}"></label>
      <label class="f">Envío gratis desde ($)<input name="envioGratisDesde" type="number" step="any" value="${h(t.envioGratisDesde)}"><span class="ayuda">0 = nunca gratis</span></label>
      <label class="f full">Zona de envío<input name="zonaEnvio" value="${h(t.zonaEnvio)}" placeholder="Ej: solo dentro de la ciudad"></label>
      <div class="full grupo-form"><b>Formas de pago que aceptás</b>${medios.map((m) => `<label class="check"><input type="checkbox" name="pagos" value="${h(m)}" ${t.pagos.includes(m) ? 'checked' : ''}> ${h(m)}</label>`).join('')}</div>
      <label class="f full">Datos para transferencia<textarea name="datosTransferencia" rows="2" placeholder="Alias: MI.NEGOCIO.MP · CBU … · Titular …">${h(t.datosTransferencia)}</textarea><span class="ayuda">Se muestran al cliente si elige transferencia</span></label>
      <div class="full grupo-form"><b>Stock</b>
        <label class="check"><input type="checkbox" name="controlarStock" ${t.controlarStock ? 'checked' : ''}> No dejar pedir más de lo que hay en stock</label>
        <label class="check"><input type="checkbox" name="mostrarSinStock" ${t.mostrarSinStock ? 'checked' : ''}> Mostrar los productos sin stock (como "Agotado")</label>
        <label class="check"><input type="checkbox" name="mostrarStock" ${t.mostrarStock ? 'checked' : ''}> Mostrar cuántas unidades quedan</label></div>
      <div class="full acciones"><a class="btn" href="/tienda" target="_blank">🌐 Ver tienda</a><button class="btn pri">Guardar</button></div>
    </form></div>`;
}

function cardArca() {
  const c = S.config;
  const a = S.arca;
  const estado = c.demo
    ? '<span class="chip amarillo">Modo demostración</span>'
    : `<span class="chip verde">✓ Conectado · ${c.produccion ? 'Producción' : 'Pruebas (homologación)'}</span>`;
  const resumen = `<table><tbody><tr><td>CUIT</td><td class="r"><b>${h(c.cuit)}</b></td></tr><tr><td>Punto de venta</td><td class="r"><b>${h(c.puntoVenta)}</b></td></tr>${a.vence ? `<tr><td>Certificado vence</td><td class="r">${fechaCorta(a.vence)}</td></tr>` : ''}</tbody></table>
    <div id="arcaEstado" class="ayuda" style="margin:10px 0"></div>`;
  if (c.porEnv || c.envDemo) {
    return `<div class="card" style="margin-bottom:16px"><h3>Facturación ARCA ${estado}</h3>${resumen}
      <button class="btn sm" data-a="probarArca">Probar conexión</button>
      <p class="ayuda" style="margin-top:10px">Esta instalación toma ARCA de las variables de entorno (<code>.env</code> o Hostinger). Para configurarlo desde acá, quitá <code>DEMO</code>, <code>CERT</code> y <code>KEY</code> de esas variables.</p></div>`;
  }
  const pvTipo = S.negocio.condicion === 'ri' ? 'RECE para aplicativo y web services' : 'Factura Electrónica - Monotributo - Web Services';
  const paso = (nro, titulo, cuerpo, hecho) => `<div class="paso-arca ${hecho ? 'hecho' : ''}"><div class="num">${hecho ? '✓' : nro}</div><div style="flex:1;min-width:0"><b>${titulo}</b>${cuerpo}</div></div>`;
  const alias = a.alias || (S.negocio.nombre || 'facturacion').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 15) || 'facturacion';
  return `<div class="card" style="margin-bottom:16px"><h3>Conectar con ARCA para facturar de verdad ${estado}</h3>
    ${c.demo && c.tieneCert ? '<div class="alerta azul"><span>Ya tenés un certificado cargado. Podés volver a facturar en ARCA.</span><button class="btn sm pri" data-a="activarArca">Reactivar ARCA</button></div>' : ''}
    ${!c.demo ? `${resumen}<div class="top-actions"><button class="btn sm" data-a="probarArca">Probar conexión</button><button class="btn sm" data-a="cambiarPV">Cambiar punto de venta</button><button class="btn sm" data-a="verPasosArca">Renovar certificado</button><button class="btn sm rojo" data-a="arcaDemo">Volver a modo demo</button></div>` : ''}
    <div id="pasosArca" class="${c.demo ? '' : 'hidden'}" style="margin-top:${c.demo ? 0 : 16}px">
    ${paso(1, 'Generá el pedido de certificado', `
      <form id="fPedido" class="form" style="margin-top:10px">
        <label class="f">Tu CUIT<input name="cuit" value="${h(a.cuit)}" placeholder="20123456789" required inputmode="numeric"></label>
        <label class="f">Nombre del certificado (alias)<input name="alias" value="${h(alias)}" required><span class="ayuda">Sin espacios. El mismo que vas a poner en ARCA.</span></label>
        <label class="f">Punto de venta<input name="puntoVenta" type="number" min="1" value="${h(a.puntoVenta || 1)}"><span class="ayuda">El que crees en el paso 2</span></label>
        <div class="f" style="justify-content:flex-end"><button class="btn pri">Generar pedido</button></div>
      </form>
      <div id="csrBox" class="${a.pedidoGenerado ? '' : 'hidden'}" style="margin-top:10px"><a class="btn sm" href="/api/arca/pedido.csr">⇩ Descargar pedido (.csr)</a> <span class="ayuda">Generado el ${fechaCorta(a.pedidoGenerado)}</span></div>`, Boolean(a.pedidoGenerado))}
    ${paso(2, 'Hacé esto en la web de ARCA (con tu clave fiscal)', `
      <ol class="lista-arca">
        <li><b>Administración de Certificados Digitales</b> → <i>Agregar alias</i> → escribí <code>${h(alias)}</code> → <i>Seleccionar archivo</i>: el pedido .csr → <i>Agregar alias</i>. Después tocá <i>Ver</i> y <b>descargá el certificado</b> (.crt).</li>
        <li><b>Administrador de Relaciones de Clave Fiscal</b> → <i>Nueva relación</i> → <i>Buscar</i> → ARCA → WebServices → <b>Facturación Electrónica</b> → en Representante elegí el certificado <code>${h(alias)}</code> → <i>Confirmar</i>.</li>
        <li><b>Administración de puntos de venta y domicilios</b> → <i>A/B/M de puntos de venta</i> → <i>Agregar</i>: número libre (ej. 2), sistema <b>${h(pvTipo)}</b>. Si ya tenés uno de web services, usá ese.</li>
      </ol>
      <p class="ayuda">Si no ves esos servicios, adherilos desde el Administrador de Relaciones (Adherir servicio).</p>`)}
    ${paso(3, 'Subí el certificado que descargaste', `
      <div class="top-actions" style="margin-top:10px"><label class="btn pri">⇧ Subir certificado (.crt)<input type="file" id="archivoCrt" accept=".crt,.pem,.cer,.txt" hidden></label></div>
      <div id="crtResultado" class="ayuda" style="margin-top:8px"></div>`)}
    </div></div>`;
}

function cardEmail() {
  const e = S.email;
  return `<div class="card" style="margin-bottom:16px"><h3>Enviar facturas por mail <span class="chip ${e.activo ? 'verde' : ''}">${e.activo ? 'Activado' : 'Opcional'}</span></h3>
    <form id="fEmail" class="form">
      <label class="check full"><input type="checkbox" name="activo" ${e.activo ? 'checked' : ''}> Activar envío por mail</label>
      <label class="check full"><input type="checkbox" name="auto" ${e.auto ? 'checked' : ''}> Mandar la factura automáticamente al emitirla (si el cliente tiene email)</label>
      <div class="full ayuda">Usá el correo de tu dominio de Hostinger (o Gmail con contraseña de aplicación). <button type="button" class="link" style="color:var(--pri)" data-a="presetMail" data-p="hostinger">Hostinger</button> · <button type="button" class="link" style="color:var(--pri)" data-a="presetMail" data-p="gmail">Gmail</button></div>
      <label class="f">Servidor SMTP<input name="host" value="${h(e.host)}"></label>
      <label class="f">Puerto<input name="port" type="number" value="${h(e.port)}"></label>
      <label class="f">Usuario (tu email)<input name="usuario" value="${h(e.usuario)}" autocomplete="off"></label>
      <label class="f">Contraseña del email<input name="clave" type="password" placeholder="${e.tieneClave ? '•••••• (guardada)' : ''}" autocomplete="new-password"></label>
      <label class="f full">Asunto<input name="asunto" value="${h(e.asunto)}"></label>
      <label class="f full">Mensaje<textarea name="mensaje" rows="2">${h(e.mensaje)}</textarea><span class="ayuda">Podés usar {cliente}, {tipo}, {numero}, {total} y {negocio}</span></label>
      <div class="full acciones"><button type="button" class="btn" data-a="probarMail">Enviar mail de prueba</button><button class="btn pri">Guardar</button></div>
    </form></div>`;
}

// ================= Formularios genéricos =================
function abrirModal(titulo, html, ancho = false) {
  $('#modalTitulo').textContent = titulo;
  $('#modalCuerpo').innerHTML = html;
  $('.modal-card').classList.toggle('ancho', ancho);
  $('#modal').classList.remove('hidden');
  setTimeout(() => $('#modalCuerpo input:not([type=hidden]), #modalCuerpo select')?.focus(), 30);
}
const cerrarModal = () => $('#modal').classList.add('hidden');

function campoHTML(c, val, nuevo) {
  if (c.soloNuevo && !nuevo) return '';
  const v = val ?? c.def ?? '';
  let input;
  if (c.t === 'select') input = `<select name="${c.n}" ${c.req ? 'required' : ''}>${opciones(c.op, v, c.vacio)}</select>`;
  else if (c.t === 'textarea') input = `<textarea name="${c.n}" rows="2">${h(v)}</textarea>`;
  else input = `<input name="${c.n}" type="${c.t || 'text'}" ${c.t === 'number' ? 'step="any"' : ''} value="${h(v)}" ${c.req ? 'required' : ''} ${c.ph ? `placeholder="${h(c.ph)}"` : ''} ${c.lista ? `list="dl_${c.n}"` : ''}>${c.lista ? `<datalist id="dl_${c.n}">${c.lista.map((o) => `<option value="${h(o)}">`).join('')}</datalist>` : ''}`;
  return `<label class="f ${c.full ? 'full' : ''}">${h(c.l)}${input}${c.ayuda ? `<span class="ayuda">${h(c.ayuda)}</span>` : ''}</label>`;
}
function formulario(titulo, campos, valores, guardar, { borrar, extra = '' } = {}) {
  const nuevo = !valores?.id;
  abrirModal(titulo, `<form class="form" id="fModal">${campos.map((c) => campoHTML(c, valores?.[c.n], nuevo)).join('')}${extra}
    <div class="full acciones">${borrar && !nuevo ? '<button type="button" class="btn rojo" id="fBorrar" style="margin-right:auto">Borrar</button>' : ''}<button type="button" class="btn" data-a="cerrar">Cancelar</button><button class="btn pri">Guardar</button></div></form>`);
  $('#fModal').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#fModal button.pri');
    btn.disabled = true;
    try {
      await guardar(Object.fromEntries(new FormData(e.target)));
      cerrarModal();
      toast('Guardado');
      await recargar();
    } catch (er) { toast(er.message, true); } finally { btn.disabled = false; }
  };
  if ($('#fBorrar')) $('#fBorrar').onclick = async () => { if (confirm('¿Seguro que querés borrarlo?')) { try { await borrar(); cerrarModal(); toast('Borrado'); await recargar(); } catch (er) { toast(er.message, true); } } };
}
const guardarEn = (col, id) => (d) => api(id ? `/api/${col}/${id}` : `/api/${col}`, { method: id ? 'PUT' : 'POST', body: d });
const borrarDe = (col, id) => () => api(`/api/${col}/${id}`, { method: 'DELETE' });

function itemsCompraHTML() {
  return `<div class="full"><div class="items-head" style="grid-template-columns:minmax(0,3fr) 90px 130px 34px"><span>Producto</span><span>Cantidad</span><span>Costo unitario</span><span></span></div>
  <div class="items" id="itemsCompra"></div><button type="button" class="btn sm" id="masCompra" style="margin-top:8px">＋ Otro producto</button>
  <div class="total-venta"><span>Total compra</span><b id="totCompra">$ 0,00</b></div></div>`;
}
function filaCompra() {
  const d = document.createElement('div');
  d.className = 'item';
  d.style.gridTemplateColumns = 'minmax(0,3fr) 90px 130px 34px';
  d.innerHTML = `<select class="cProd"><option value="">Elegí…</option>${S.productos.filter((p) => p.activo !== false && p.tipo === 'producto').map((p) => `<option value="${p.id}">${h(p.nombre)}</option>`).join('')}</select><input class="cCant" type="number" step="any" min="0" value="1"><input class="cCosto" type="number" step="any" min="0"><button type="button" class="del">✕</button>`;
  $('.cProd', d).onchange = () => { const p = S.productos.find((x) => String(x.id) === $('.cProd', d).value); if (p) $('.cCosto', d).value = p.costo; totCompra(); };
  $('.cCant', d).oninput = totCompra; $('.cCosto', d).oninput = totCompra;
  $('.del', d).onclick = () => { d.remove(); totCompra(); };
  $('#itemsCompra').appendChild(d);
}
const totCompra = () => { $('#totCompra').textContent = money(sum($$('#itemsCompra .item'), (d) => (Number($('.cCant', d).value) || 0) * (Number($('.cCosto', d).value) || 0))); };

function cuentaCorriente(titulo, movs, saldo, boton) {
  let acum = 0;
  const filas = movs.sort((a, b) => a.fecha.localeCompare(b.fecha)).map((m) => { acum += m.monto; return { ...m, acum }; }).reverse();
  abrirModal(titulo, `<div class="kpis"><div class="kpi ${saldo > 0.01 ? 'rojo' : 'verde'}"><span>Saldo</span><b>${money(saldo)}</b></div></div>
  ${filas.length ? `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="r">Debe</th><th class="r">Haber</th><th class="r">Saldo</th></tr></thead><tbody>${filas.map((m) => `<tr><td>${fechaCorta(m.fecha)}</td><td>${h(m.concepto)}</td><td class="r">${m.monto > 0 ? money(m.monto) : ''}</td><td class="r">${m.monto < 0 ? money(-m.monto) : ''}</td><td class="r"><b>${money(m.acum)}</b></td></tr>`).join('')}</tbody></table></div>` : vacio('Sin movimientos en cuenta corriente', 'Aparecen las ventas/compras hechas con “Cuenta corriente” y los pagos.')}
  <div class="acciones">${boton}</div>`, true);
}

// ================= Acciones (botones con data-a) =================
const A = {
  cerrar: cerrarModal,
  importar: (el) => importarExcel(el.dataset.tipo),
  aumento: () => aumentoPrecios(),
  otraVenta: () => { ultimaVenta = null; render(); },
  verPedido: (el) => {
    const p = S.pedidos.find((x) => x.id === Number(el.dataset.id));
    const wa = linkWhatsApp(p.cliente.telefono, `Hola ${p.cliente.nombre.split(' ')[0]}! Recibimos tu pedido N° ${p.numero} de ${S.negocio.nombre} por ${money(p.total)}. `);
    const botonesEstado = ['vendido', 'cancelado'].includes(p.estado) ? '' : ['confirmado', 'entregado', 'cancelado'].filter((e) => e !== p.estado).map((e) => `<button class="btn ${e === 'cancelado' ? 'rojo' : ''}" data-a="estadoPedido" data-id="${p.id}" data-e="${e}">${ESTADOS_PEDIDO[e][0]}</button>`).join('');
    abrirModal(`Pedido web N° ${p.numero}`, `
      <p><span class="chip ${ESTADOS_PEDIDO[p.estado]?.[1] || ''}">${ESTADOS_PEDIDO[p.estado]?.[0]}</span> ${fechaCorta(p.fecha)} ${h(p.hora || '')}</p>
      <div class="grid g2" style="margin:12px 0"><div><b>${h(p.cliente.nombre)}</b><br>📞 ${h(p.cliente.telefono)}${p.cliente.email ? `<br>✉ ${h(p.cliente.email)}` : ''}</div>
      <div>${p.entrega === 'envio' ? `🚚 <b>Envío a:</b> ${h(p.direccion)}` : '🏪 <b>Retira en el local</b>'}<br>💳 ${h(p.pago)}${p.nota ? `<br>📝 ${h(p.nota)}` : ''}</div></div>
      <div class="tabla-wrap"><table><thead><tr><th>Producto</th><th class="r">Cant.</th><th class="r">Precio</th><th class="r">Subtotal</th></tr></thead><tbody>
      ${p.items.map((i) => { const st = S.productos.find((x) => x.id === i.productoId); return `<tr><td>${h(i.nombre)}${st && st.tipo === 'producto' && st.stock < i.cantidad ? ' <span class="chip rojo">sin stock suficiente</span>' : ''}</td><td class="r">${i.cantidad}</td><td class="r">${money(i.precioFinal)}</td><td class="r">${money(i.subtotal)}</td></tr>`; }).join('')}
      ${p.envio ? `<tr><td>Envío</td><td></td><td></td><td class="r">${money(p.envio)}</td></tr>` : ''}</tbody></table></div>
      <div class="total-venta"><span>Total</span><b>${money(p.total)}</b></div>
      <div class="acciones" style="flex-wrap:wrap">${wa ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ''}${botonesEstado}${p.estado === 'vendido' ? '<span class="muted">Ya se convirtió en venta</span>' : !['cancelado'].includes(p.estado) ? `<button class="btn pri" data-a="convertirPedido" data-id="${p.id}">✓ Convertir en venta</button>` : ''}</div>`, true);
  },
  estadoPedido: async (el) => {
    try { await api(`/api/pedidos/${el.dataset.id}`, { method: 'PUT', body: { estado: el.dataset.e } }); cerrarModal(); toast('Pedido actualizado'); await recargar(); } catch (e) { toast(e.message, true); }
  },
  convertirPedido: (el) => { cerrarModal(); desdePresupuesto = pedidoComoVenta(S.pedidos.find((p) => p.id === Number(el.dataset.id))); ultimaVenta = null; ir('vender'); },
  publicarTodos: async (el) => {
    const pub = el.dataset.p === '1';
    const ids = S.productos.filter((p) => p.activo !== false && (!pub || p.precio > 0)).map((p) => p.id);
    if (!confirm(pub ? `¿Publicar en la tienda los ${ids.length} productos que tienen precio?` : '¿Sacar todos los productos de la tienda?')) return;
    try { const r = await api('/api/productos/publicar', { method: 'POST', body: { ids, publicar: pub } }); toast(`${r.actualizados} productos ${pub ? 'publicados' : 'ocultados'}`); await recargar(); } catch (e) { toast(e.message, true); }
  },
  togglePublicar: async (el) => {
    const p = S.productos.find((x) => x.id === Number(el.dataset.id));
    try { await api('/api/productos/publicar', { method: 'POST', body: { ids: [p.id], publicar: !p.publicar } }); p.publicar = !p.publicar; listaProductos(); } catch (e) { toast(e.message, true); }
  },
  quitarFoto: async (el) => {
    try { await api(`/api/productos/${el.dataset.id}/foto`, { method: 'DELETE' }); const p = S.productos.find((x) => x.id === Number(el.dataset.id)); delete p.foto; $('#fotoActual').innerHTML = '<small class="muted">Sin foto</small>'; toast('Foto quitada'); } catch (e) { toast(e.message, true); }
  },
  verComprobante: (el) => window.open(`/api/${el.dataset.col || 'ventas'}/${el.dataset.id}/comprobante`, '_blank'),
  verTicket: (el) => window.open(`/api/${el.dataset.col || 'ventas'}/${el.dataset.id}/comprobante?formato=ticket`, '_blank'),
  nuevoPresu: () => { desdePresupuesto = null; ultimaVenta = null; ir('vender'); },
  convertirPresu: (el) => { desdePresupuesto = S.presupuestos.find((p) => p.id === Number(el.dataset.id)); ultimaVenta = null; ir('vender'); },
  cancelarPresu: () => { const o = desdePresupuesto?.origen; desdePresupuesto = null; ir(o === 'pedido' ? 'pedidos' : 'presupuestos'); },
  transferir: () => formulario('Pasar plata entre cuentas', [{ n: 'desde', l: 'Sale de', t: 'select', op: mediosSinCC() }, { n: 'hacia', l: 'Entra a', t: 'select', op: mediosSinCC() }, { n: 'monto', l: 'Monto ($)', t: 'number', req: true }, { n: 'fecha', l: 'Fecha', t: 'date' }, { n: 'nota', l: 'Nota', full: true, ph: 'Ej: retiro de Mercado Pago al cajero' }], { desde: mediosSinCC().find((m) => m !== 'Efectivo') || 'Efectivo', hacia: 'Efectivo', fecha: S.hoy }, (d) => api('/api/transferencias', { method: 'POST', body: d })),
  agregarMedio: async (el) => {
    const nombre = (el.dataset.m || $('#nuevoMedio').value).trim();
    if (!nombre) return;
    if (S.mediosPago.some((m) => m.toLowerCase() === nombre.toLowerCase())) return toast('Ya está en la lista', true);
    try { await api('/api/medios-pago', { method: 'PUT', body: { mediosPago: [...S.mediosPago, nombre] } }); toast(`${nombre} agregado`); await recargar(); } catch (e) { toast(e.message, true); }
  },
  quitarMedio: async (el) => {
    const m = el.dataset.m;
    const usado = movimientosCaja().some((x) => x.medio === m);
    if (!confirm(usado ? `${m} tiene movimientos: se ocultará de la lista, pero el historial queda. ¿Quitar?` : `¿Quitar ${m}?`)) return;
    try { await api('/api/medios-pago', { method: 'PUT', body: { mediosPago: S.mediosPago.filter((x) => x !== m) } }); await recargar(); } catch (e) { toast(e.message, true); }
  },
  exportar: (el) => { location.href = `/api/exportar/${el.dataset.tipo}.csv?desde=${periodo.desde}&hasta=${periodo.hasta}`; },
  nuevoCliente: () => formulario('Nuevo cliente', camposCliente(), { condicionIva: 'Consumidor Final' }, guardarEn('clientes')),
  editarCliente: (el) => { const c = S.clientes.find((x) => x.id === Number(el.dataset.id)); formulario('Editar cliente', camposCliente(), c, guardarEn('clientes', c.id), { borrar: borrarDe('clientes', c.id) }); },
  nuevoClienteVenta: () => formulario('Nuevo cliente', camposCliente(), { condicionIva: 'Consumidor Final' }, async (d) => {
    const { item } = await api('/api/clientes', { method: 'POST', body: d });
    const items = itemsVenta(); const medio = $('#vMedio').value;
    setTimeout(() => { $('#vCliente').value = item.id; $('#vMedio').value = medio; items.forEach((it, i) => { const f = $$('#items .item')[i] || filaItem(); $('.iNom', f).value = it.nombre; $('.iCant', f).value = it.cantidad; $('.iPrecio', f).value = it.precio; f.dataset.pid = it.productoId || ''; }); totalVenta(); }, 50);
  }),
  cuentaCliente: (el) => {
    const c = S.clientes.find((x) => x.id === Number(el.dataset.id));
    const movs = [...S.ventas.filter((v) => v.clienteId === c.id && v.medioPago === CC).map((v) => ({ fecha: v.fecha, concepto: `${cbteCorto(v)}`, monto: v.total })), ...S.cobros.filter((x) => x.clienteId === c.id).map((x) => ({ fecha: x.fecha, concepto: `Cobro (${x.medioPago})${x.nota ? ` · ${x.nota}` : ''}`, monto: -x.monto }))];
    cuentaCorriente(`Cuenta de ${c.nombre}`, movs, deudaCliente(c.id), `<button class="btn pri" data-a="cobro" data-id="${c.id}">＋ Registrar cobro</button>`);
  },
  cobro: (el) => { const c = S.clientes.find((x) => x.id === Number(el.dataset.id)); formulario(`Cobro de ${c.nombre}`, [{ n: 'monto', l: 'Monto cobrado ($)', t: 'number', req: true }, { n: 'medioPago', l: 'Cómo te pagó', t: 'select', op: mediosSinCC() }, { n: 'fecha', l: 'Fecha', t: 'date' }, { n: 'nota', l: 'Nota' }], { clienteId: c.id, monto: Math.max(0, r2(deudaCliente(c.id))), fecha: S.hoy }, (d) => api('/api/cobros', { method: 'POST', body: { ...d, clienteId: c.id } })); },
  nuevoProveedor: () => formulario('Nuevo proveedor', camposProveedor(), {}, guardarEn('proveedores')),
  editarProveedor: (el) => { const p = S.proveedores.find((x) => x.id === Number(el.dataset.id)); formulario('Editar proveedor', camposProveedor(), p, guardarEn('proveedores', p.id), { borrar: borrarDe('proveedores', p.id) }); },
  cuentaProveedor: (el) => {
    const p = S.proveedores.find((x) => x.id === Number(el.dataset.id));
    const movs = [...S.compras.filter((c) => c.proveedorId === p.id && c.medioPago === CC).map((c) => ({ fecha: c.fecha, concepto: `Compra ${c.comprobante || ''}`, monto: c.total })), ...S.gastos.filter((g) => g.proveedorId === p.id && g.medioPago === CC).map((g) => ({ fecha: g.fecha, concepto: `${g.categoria} ${g.descripcion || ''}`, monto: g.monto })), ...S.pagos.filter((x) => x.proveedorId === p.id).map((x) => ({ fecha: x.fecha, concepto: `Pago (${x.medioPago})${x.nota ? ` · ${x.nota}` : ''}`, monto: -x.monto }))];
    cuentaCorriente(`Cuenta con ${p.nombre}`, movs, deudaProveedor(p.id), `<button class="btn pri" data-a="pago" data-id="${p.id}">＋ Registrar pago</button>`);
  },
  pago: (el) => { const p = S.proveedores.find((x) => x.id === Number(el.dataset.id)); formulario(`Pago a ${p.nombre}`, [{ n: 'monto', l: 'Monto pagado ($)', t: 'number', req: true }, { n: 'medioPago', l: 'Cómo pagaste', t: 'select', op: mediosSinCC() }, { n: 'fecha', l: 'Fecha', t: 'date' }, { n: 'nota', l: 'Nota' }], { monto: Math.max(0, r2(deudaProveedor(p.id))), fecha: S.hoy }, (d) => api('/api/pagos', { method: 'POST', body: { ...d, proveedorId: p.id } })); },
  nuevoProducto: () => { formulario('Nuevo producto o servicio', camposProducto(), { tipo: S.negocio.rubro === 'servicios' || S.negocio.rubro === 'transporte' ? 'servicio' : 'producto', unidad: S.unidades[0], iva: 5, stock: 0, stockMin: 0, publicar: S.tienda.activa ? 'si' : 'no' }, guardarProducto(), { extra: fotoProductoHTML() }); bindFotoProducto(); },
  editarProducto: (el) => { const p = S.productos.find((x) => x.id === Number(el.dataset.id)); formulario('Editar producto', camposProducto(), { ...p, publicar: p.publicar ? 'si' : 'no' }, guardarProducto(p.id), { borrar: borrarDe('productos', p.id), extra: fotoProductoHTML(p) }); bindFotoProducto(); },
  ajusteStock: (el) => {
    const prods = S.productos.filter((p) => p.activo !== false && p.tipo === 'producto');
    if (!prods.length) return toast('Primero cargá productos', true);
    formulario('Ajustar stock', [{ n: 'productoId', l: 'Producto', t: 'select', op: prods.map((p) => [p.id, `${p.nombre} (hay ${num(p.stock)})`]), full: true }, { n: 'cantidad', l: 'Cantidad', t: 'number', req: true, ayuda: 'Positivo suma (ej. 10), negativo resta (ej. -2)' }, { n: 'motivo', l: 'Motivo', t: 'select', op: ['Recuento de inventario', 'Rotura o vencimiento', 'Consumo propio', 'Devolución', 'Otro'] }], { productoId: el.dataset.id }, (d) => api('/api/ajustes-stock', { method: 'POST', body: d }));
  },
  nuevaCompra: () => {
    if (!S.proveedores.length) return toast('Primero cargá un proveedor', true) || ir('proveedores');
    if (!S.productos.some((p) => p.tipo === 'producto')) return toast('Primero cargá productos (no servicios)', true) || ir('productos');
    formulario('Registrar compra', [{ n: 'proveedorId', l: 'Proveedor', t: 'select', op: S.proveedores.map((p) => [p.id, p.nombre]), req: true }, { n: 'fecha', l: 'Fecha', t: 'date' }, { n: 'medioPago', l: 'Cómo pagaste', t: 'select', op: S.mediosPago }, { n: 'comprobante', l: 'N° de factura del proveedor' }], { fecha: S.hoy }, (d) => {
      const items = $$('#itemsCompra .item').map((f) => ({ productoId: $('.cProd', f).value, cantidad: $('.cCant', f).value, costo: $('.cCosto', f).value })).filter((i) => i.productoId);
      return api('/api/compras', { method: 'POST', body: { ...d, items } });
    }, { extra: itemsCompraHTML() });
    $('.modal-card').classList.add('ancho');
    filaCompra();
    $('#masCompra').onclick = filaCompra;
  },
  borrarCompra: async (el) => { if (!confirm('¿Borrar la compra? Se descuenta el stock que había sumado.')) return; try { await api(`/api/compras/${el.dataset.id}`, { method: 'DELETE' }); toast('Compra borrada'); await recargar(); } catch (e) { toast(e.message, true); } },
  nuevoGasto: () => formulario('Cargar gasto', camposGasto(), { fecha: S.hoy, medioPago: 'Efectivo' }, guardarEn('gastos')),
  editarGasto: (el) => { const g = S.gastos.find((x) => x.id === Number(el.dataset.id)); formulario('Editar gasto', camposGasto(), g, guardarEn('gastos', g.id), { borrar: borrarDe('gastos', g.id) }); },
  nuevoFijo: () => formulario('Gasto fijo mensual', [{ n: 'categoriaId', l: 'Categoría', t: 'select', op: S.categoriasGasto.map((c) => [c.id, c.nombre]) }, { n: 'monto', l: 'Monto aproximado ($)', t: 'number', req: true }, { n: 'descripcion', l: 'Descripción', ph: 'Ej: alquiler del local' }, { n: 'medioPago', l: 'Cómo lo pagás', t: 'select', op: mediosSinCC() }, { n: 'dia', l: 'Día del mes', t: 'number', def: 10 }], { categoriaId: S.categoriasGasto.find((c) => c.tipo === 'fijo')?.id }, guardarEn('gastosFijos')),
  cargarFijos: async () => { try { const r = await api('/api/gastos-fijos/cargar', { method: 'POST', body: {} }); toast(`Se cargaron ${r.creados} gasto(s) fijo(s). Podés editar el monto real.`); await recargar(); } catch (e) { toast(e.message, true); } },
  movimiento: (el) => { const ing = el.dataset.tipo === 'ingreso'; formulario(ing ? 'Ingreso de dinero' : 'Retiro o egreso de dinero', [{ n: 'concepto', l: 'Concepto', req: true, full: true, ph: ing ? 'Ej: saldo inicial, aporte del dueño' : 'Ej: retiro del dueño, depósito al banco' }, { n: 'monto', l: 'Monto ($)', t: 'number', req: true }, { n: 'medioPago', l: 'Caja / cuenta', t: 'select', op: mediosSinCC() }, { n: 'fecha', l: 'Fecha', t: 'date' }], { fecha: S.hoy }, (d) => api('/api/movimientos', { method: 'POST', body: { ...d, tipo: el.dataset.tipo } })); },
  borrar: async (el) => { if (!confirm('¿Seguro que querés borrarlo?')) return; try { await api(`/api/${el.dataset.col}/${el.dataset.id}`, { method: 'DELETE' }); toast('Borrado'); await recargar(); } catch (e) { toast(e.message, true); } },
  nuevaCategoria: () => formulario('Nueva categoría de gasto', [{ n: 'nombre', l: 'Nombre', req: true, full: true, ph: 'Ej: Nafta, Impresiones, Limpieza…' }, { n: 'tipo', l: 'Tipo', t: 'select', op: [['variable', 'Variable (cambia cada mes)'], ['fijo', 'Fijo (todos los meses)']] }], {}, guardarEn('categoriasGasto')),
  editarCategoria: (el) => { const c = S.categoriasGasto.find((x) => x.id === Number(el.dataset.id)); formulario('Editar categoría', [{ n: 'nombre', l: 'Nombre', req: true, full: true }, { n: 'tipo', l: 'Tipo', t: 'select', op: [['variable', 'Variable'], ['fijo', 'Fijo']] }], c, guardarEn('categoriasGasto', c.id)); },
  nuevoUsuario: () => formulario('Nuevo usuario', [{ n: 'nombre', l: 'Nombre', req: true }, { n: 'usuario', l: 'Usuario para entrar', req: true }, { n: 'clave', l: 'Contraseña', t: 'password', req: true, ayuda: 'Mínimo 6 caracteres' }, { n: 'rol', l: 'Permisos', t: 'select', op: [['empleado', 'Empleado'], ['admin', 'Administrador']] }], {}, (d) => api('/api/usuarios', { method: 'POST', body: d })),
  borrarUsuario: async (el) => { if (!confirm('¿Borrar este usuario?')) return; try { await api(`/api/usuarios/${el.dataset.id}`, { method: 'DELETE' }); toast('Usuario borrado'); await recargar(); } catch (e) { toast(e.message, true); } },
enviarMail: async (el) => {
    const col = el.dataset.col || 'ventas';
    const v = S[col].find((x) => x.id === Number(el.dataset.id)) || ultimaVenta;
    const sugerido = v?.email?.para || v?.cliente?.email || S.clientes.find((c) => c.id === v?.clienteId)?.email || '';
    const para = prompt('¿A qué email mandamos la factura?', sugerido);
    if (!para) return;
    el.disabled = true;
    try { await api(`/api/${col}/${v.id}/email`, { method: 'POST', body: { para } }); toast(`Enviado a ${para}`); } catch (e) { toast(e.message, true); }
    if (ultimaVenta && ultimaVenta.id === v.id) { await recargar(); ultimaVenta = S.ventas.find((x) => x.id === v.id) || ultimaVenta; render(); } else await recargar();
  },
  presetMail: (el) => { const f = $('#fEmail'); const p = el.dataset.p === 'gmail' ? ['smtp.gmail.com', 465] : ['smtp.hostinger.com', 465]; f.host.value = p[0]; f.port.value = p[1]; },
  probarMail: async () => {
    const para = prompt('¿A qué email mandamos la prueba? (guardá los datos antes)', S.email.usuario || '');
    if (!para) return;
    toast('Enviando…');
    try { await api('/api/email/probar', { method: 'POST', body: { para } }); toast(`Listo: revisá ${para}`); } catch (e) { toast(`No se pudo enviar: ${e.message}`, true); }
  },
  cambiarPV: async () => {
    const pv = prompt('Número de punto de venta (el de "Web Services" en ARCA):', S.config.puntoVenta);
    if (!pv) return;
    try { const r = await api('/api/arca', { method: 'PUT', body: { puntoVenta: Number(pv) } }); toast(r.mensaje || 'Guardado'); } catch (e) { toast(e.message, true); }
    await recargar();
  },
  verPasosArca: () => { $('#pasosArca').classList.toggle('hidden'); },
  arcaDemo: async () => {
    if (!confirm('Vas a volver al modo demostración: las facturas NO se enviarán a ARCA. El certificado queda guardado. ¿Seguir?')) return;
    try { await api('/api/arca', { method: 'PUT', body: { activo: false } }); toast('Modo demostración activado'); } catch (e) { toast(e.message, true); }
    await recargar();
  },
  activarArca: async (el) => {
    el.disabled = true;
    try { const r = await api('/api/arca', { method: 'PUT', body: {} }); toast(r.mensaje || 'Conectado'); } catch (e) { toast(e.message, true); }
    await recargar();
  },
  probarArca: async () => { const box = $('#arcaEstado'); box.textContent = 'Consultando a ARCA…'; try { const r = await api('/api/arca/estado'); box.innerHTML = `<span class="chip ${r.ok ? 'verde' : 'rojo'}">${r.ok ? '✓' : '✕'}</span> ${h(r.mensaje)}`; } catch (e) { box.innerHTML = `<span class="chip rojo">✕</span> ${h(e.message)}`; } },
};

// ================= Enlaces de cada vista =================
const BIND = {
  vender: () => {
    if (ultimaVenta) return;
    const p = desdePresupuesto;
    if (p) {
      p.items.forEach((it) => { const f = filaItem(); $('.iNom', f).value = it.nombre; $('.iCant', f).value = it.cantidad; $('.iPrecio', f).value = it.precio; f.dataset.pid = it.productoId || ''; });
      $('#vNota').value = p.origen === 'pedido' ? `Pedido web N° ${p.numero} · ${p.cliente.nombre}` : `Presupuesto N° ${p.numero}`;
    } else filaItem();
    $('#masItem').onclick = () => $('.iNom', filaItem()).focus();
    $('#vTipo').onchange = () => { totalVenta(); textoEmitir(); };
    textoEmitir();
    totalVenta();
    const validar = () => {
      const items = itemsVenta();
      if (!items.length) return toast('Agregá al menos un producto o servicio', true);
      if (items.some((i) => !(i.cantidad > 0) || !(i.precio > 0))) return toast('Revisá cantidades y precios', true);
      return items;
    };
    $('#emitir').onclick = async () => {
      const items = validar();
      if (!items) return;
      const tipo = $('#vTipo').value;
      const sinStock = items.filter((i) => { const x = S.productos.find((y) => y.id === i.productoId); return x && x.tipo === 'producto' && x.stock < i.cantidad; });
      if (sinStock.length && !confirm(`No hay stock suficiente de: ${sinStock.map((i) => i.nombre).join(', ')}. ¿Vender igual?`)) return;
      if (esFiscal(tipo) && !S.config.demo && !confirm(`Vas a emitir una ${tipo} REAL en ARCA por ${$('#vTotal').textContent}.\n\n¿Confirmás?`)) return;
      const btn = $('#emitir');
      btn.disabled = true;
      btn.textContent = esFiscal(tipo) ? 'Emitiendo en ARCA…' : 'Registrando…';
      try {
        const { venta } = await api('/api/ventas', { method: 'POST', body: { clienteId: $('#vCliente').value || null, tipo, medioPago: $('#vMedio').value, nota: $('#vNota').value, items, email: $('#vEmail')?.value || '', presupuestoId: p && p.origen !== 'pedido' ? p.id : null, pedidoId: p?.origen === 'pedido' ? p.id : null } });
        ultimaVenta = venta;
        desdePresupuesto = null;
        await recargar();
      } catch (e) { toast(e.message, true); btn.disabled = false; textoEmitir(); }
    };
    if ($('#guardarPresu')) $('#guardarPresu').onclick = () => {
      const items = validar();
      if (!items) return;
      const clienteId = $('#vCliente').value || null;
      formulario('Guardar presupuesto', [
        ...(clienteId ? [] : [{ n: 'clienteNombre', l: 'Nombre del cliente', ph: 'Para quién es', full: true }]),
        { n: 'validez', l: 'Válido por (días)', t: 'number' },
        ...(S.email.activo ? [{ n: 'email', l: 'Email para enviarlo (opcional)', t: 'email', full: true }] : []),
      ], { validez: 15, email: $('#vEmail')?.value || S.clientes.find((c) => String(c.id) === clienteId)?.email || '' }, async (d) => {
        const { presupuesto } = await api('/api/presupuestos', { method: 'POST', body: { ...d, enviar: Boolean(d.email), clienteId, tipo: $('#vTipo').value, medioPago: $('#vMedio').value, nota: $('#vNota').value, items } });
        toast(`Presupuesto N° ${presupuesto.numero} guardado${presupuesto.email?.enviado ? ' y enviado' : ''}`);
        if (presupuesto.email?.error) toast(`No se pudo enviar: ${presupuesto.email.error}`, true);
        setTimeout(() => ir('presupuestos'), 50);
      });
    };
  },
  ventas: () => {
    const filtrar = () => {
      const q = $('#buscar').value.toLowerCase();
      const fis = $('#fFiscal').value;
      $('#listaVentas').innerHTML = tablaVentas(resultados().v.filter((v) => (!q || `${v.cliente?.nombre} ${nroCbte(v)} ${v.cae}`.toLowerCase().includes(q)) && (!fis || (fis === 'si') === esFiscal(v.tipo))));
    };
    $('#buscar').oninput = filtrar;
    $('#fFiscal').onchange = filtrar;
  },
  pedidos: () => { listaPedidos(); $('#buscar').oninput = listaPedidos; $('#fEstado').onchange = listaPedidos; },
  presupuestos: () => { listaPresupuestos(); $('#buscar').oninput = listaPresupuestos; $('#fEstado').onchange = listaPresupuestos; },
  clientes: () => { listaClientes(); $('#buscar').oninput = listaClientes; $('#soloDeudores').onchange = listaClientes; },
  productos: () => { listaProductos(); $('#buscar').oninput = listaProductos; $('#fTipo').onchange = listaProductos; if ($('#fCat')) $('#fCat').onchange = listaProductos; },
  gastos: () => { listaGastos(); $('#buscar').oninput = listaGastos; $('#fCat').onchange = listaGastos; },
  caja: () => { listaCaja(); $('#fMedio').onchange = listaCaja; },
  config: () => {
    $('#fTienda').onsubmit = async (e) => {
      e.preventDefault();
      const fo = e.target;
      const d = Object.fromEntries(new FormData(fo));
      for (const k of ['activa', 'retiro', 'envio', 'controlarStock', 'mostrarSinStock', 'mostrarStock']) d[k] = fo[k].checked;
      d.pagos = [...fo.querySelectorAll('input[name=pagos]:checked')].map((i) => i.value);
      const antes = S.tienda.activa;
      try {
        await api('/api/tienda', { method: 'PUT', body: d });
        toast(d.activa ? 'Tienda guardada y abierta' : 'Tienda guardada');
        if (d.activa && !antes && !location.pathname.startsWith('/admin')) { alert('¡Tu tienda está abierta en ' + location.origin + '/ !\n\nDesde ahora este sistema se abre en ' + location.origin + '/admin (guardalo en favoritos).'); location.href = '/admin#config'; return; }
        await recargar();
      } catch (er) { toast(er.message, true); }
    };
    $('#fNegocio').onsubmit = async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      d.unidades = d.unidades.split(',').map((x) => x.trim()).filter(Boolean);
      try { await api('/api/negocio', { method: 'PUT', body: d }); toast('Datos guardados'); await recargar(); } catch (er) { toast(er.message, true); }
    };
if ($('#fPedido')) $('#fPedido').onsubmit = async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      const btn = $('button', e.target); btn.disabled = true; btn.textContent = 'Generando…';
      try {
        await api('/api/arca/pedido', { method: 'POST', body: d });
        toast('Pedido generado: descargalo y subilo a ARCA');
        location.href = '/api/arca/pedido.csr';
        await recargar();
      } catch (er) { toast(er.message, true); btn.disabled = false; btn.textContent = 'Generar pedido'; }
    };
    if ($('#archivoCrt')) $('#archivoCrt').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const box = $('#crtResultado');
      box.innerHTML = 'Verificando el certificado y conectando con ARCA…';
      try {
        const r = await api('/api/arca/certificado', { method: 'POST', body: { cert: await f.text() } });
        toast('¡Listo! Ya facturás en ARCA');
        alert(`✓ Conectado con ARCA\n\n${r.mensaje || ''}`);
        await recargar();
      } catch (er) { box.innerHTML = `<span class="chip rojo">✕</span> ${h(er.message)}`; e.target.value = ''; }
    };
    $('#fEmail').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const d = Object.fromEntries(new FormData(f));
      d.activo = f.activo.checked; d.auto = f.auto.checked;
      try { await api('/api/email', { method: 'PUT', body: d }); toast('Configuración de mail guardada'); await recargar(); } catch (er) { toast(er.message, true); }
    };
    $('#archivoRespaldo').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f || !confirm('Esto REEMPLAZA todos los datos actuales por los del respaldo. ¿Seguir?')) return;
      try { await api('/api/restaurar', { method: 'POST', body: await f.text() }); toast('Respaldo restaurado'); await recargar(); } catch (er) { toast(er.message, true); }
    };
  },
};

// ================= Acceso: asistente y login =================
function pantalla(html) {
  $('#app').classList.add('hidden');
  const p = $('#pantallaAcceso');
  p.innerHTML = `<div class="acceso-card">${html}</div>`;
  p.classList.remove('hidden');
}
function mostrarLogin() {
  pantalla(`<span class="logo" style="color:#fff">G</span><h1>Ingresar</h1><p>Usá tu usuario y contraseña.</p>
    <form id="fLogin" class="form" style="grid-template-columns:1fr"><label class="f">Usuario<input name="usuario" autocomplete="username" required autofocus></label>
    <label class="f">Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
    <button class="btn pri" style="justify-content:center;padding:12px">Entrar</button></form>`);
  $('#fLogin').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/api/login', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); entrar(); } catch (er) { toast(er.message, true); }
  };
}
function asistente(info) {
  const datos = { negocio: { condicion: 'monotributo', rubro: '' }, usuario: {} };
  const paso = (n) => `<div class="pasos">${[1, 2, 3].map((i) => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</div><small class="muted">Paso ${n} de 3</small>`;
  const p1 = () => {
    pantalla(`${paso(1)}<h1>¡Bienvenido!</h1><p>Configuremos tu sistema en 3 pasos.</p>
      <form id="f1" class="form" style="grid-template-columns:1fr">
      <label class="f">Nombre de tu negocio<input name="nombre" required value="${h(datos.negocio.nombre || '')}" placeholder="Ej: Almacén Don José"></label>
      <label class="f">¿Cómo facturás?<select name="condicion">${opciones([['monotributo', 'Soy monotributista (Factura C)'], ['ri', 'Soy Responsable Inscripto (Factura A y B)']], datos.negocio.condicion)}</select></label>
      <label class="f">Dirección (sale en la factura)<input name="direccion" value="${h(datos.negocio.direccion || '')}"></label>
      <label class="f">Teléfono<input name="telefono" value="${h(datos.negocio.telefono || '')}"></label>
      <button class="btn pri" style="justify-content:center;padding:12px">Siguiente →</button></form>`);
    $('#f1').onsubmit = (e) => { e.preventDefault(); Object.assign(datos.negocio, Object.fromEntries(new FormData(e.target))); p2(); };
  };
  const p2 = () => {
    const desc = { comercio: 'Mercadería, stock, bolsas, fletes', servicios: 'Horas, abonos, impresiones, software', gastronomia: 'Gas, descartables, delivery', transporte: 'Nafta, peajes, seguro, patente', oficios: 'Herramientas, materiales, nafta', otro: 'Categorías generales' };
    pantalla(`${paso(2)}<h1>¿De qué es tu negocio?</h1><p>Cargamos las categorías de gastos y unidades típicas. Después podés cambiar todo.</p>
      <div class="rubros">${Object.entries(info.rubros).map(([k, v]) => `<button class="rubro ${datos.negocio.rubro === k ? 'sel' : ''}" data-r="${k}">${h(v)}<small>${desc[k] || ''}</small></button>`).join('')}</div>
      <div class="acciones"><button class="btn" id="atras">← Atrás</button><button class="btn pri" id="sig" ${datos.negocio.rubro ? '' : 'disabled'}>Siguiente →</button></div>`);
    $$('.rubro').forEach((b) => { b.onclick = () => { datos.negocio.rubro = b.dataset.r; $$('.rubro').forEach((x) => x.classList.toggle('sel', x === b)); $('#sig').disabled = false; }; });
    $('#atras').onclick = p1;
    $('#sig').onclick = p3;
  };
  const p3 = () => {
    pantalla(`${paso(3)}<h1>Tu usuario</h1><p>Con esto vas a entrar al sistema. Guardá bien la contraseña.</p>
      <form id="f3" class="form" style="grid-template-columns:1fr">
      <label class="f">Tu nombre<input name="nombre" required></label>
      <label class="f">Usuario<input name="usuario" required autocomplete="username" placeholder="Ej: jose"></label>
      <label class="f">Contraseña<input name="clave" type="password" required minlength="6" autocomplete="new-password"><span class="ayuda">Mínimo 6 caracteres</span></label>
      ${info.demo ? '<label class="check"><input type="checkbox" name="ejemplo" checked> Cargar datos de ejemplo para probar</label>' : ''}
      <div class="acciones"><button type="button" class="btn" id="atras">← Atrás</button><button class="btn pri">Empezar ✓</button></div></form>`);
    $('#atras').onclick = p2;
    $('#f3').onsubmit = async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      try {
        await api('/api/setup', { method: 'POST', body: { negocio: datos.negocio, usuario: d, cargarEjemplo: Boolean(d.ejemplo) } });
        entrar();
      } catch (er) { toast(er.message, true); }
    };
  };
  p1();
}
async function entrar() {
  $('#pantallaAcceso').classList.add('hidden');
  $('#app').classList.remove('hidden');
  await recargar();
  ir(location.hash.slice(1) || 'resumen');
  vigilarPedidos();
}
// Cada minuto mira si entraron pedidos de la tienda online.
let vigilando = null;
function vigilarPedidos() {
  if (vigilando) return;
  vigilando = setInterval(async () => {
    if (!S || document.hidden || $('#app').classList.contains('hidden')) return;
    try {
      const r = await api('/api/pedidos/nuevos');
      const antes = cantPedidosNuevos();
      pedidosNuevos = r.nuevos;
      if (r.nuevos > antes) {
        toast('🛒 Entró un pedido nuevo de la tienda online');
        if (vista === 'pedidos' || vista === 'resumen') await recargar(); else dibujarNav();
      } else if (r.nuevos !== antes) dibujarNav();
    } catch { /* sin conexión: se reintenta */ }
  }, 60000);
}

// ================= Eventos globales =================
document.addEventListener('click', (e) => {
  const irA = e.target.closest('[data-ir]');
  if (irA) { if (irA.dataset.ir === 'vender') ultimaVenta = null; return ir(irA.dataset.ir); }
  const acc = e.target.closest('[data-a]');
  if (acc && A[acc.dataset.a]) { e.preventDefault(); A[acc.dataset.a](acc); }
});
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (S && v && v !== vista) { if (v === 'vender') ultimaVenta = null; ir(v); } });
$('#modalCerrar').onclick = cerrarModal;
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') cerrarModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal(); });
$('#menuBtn').onclick = () => { $('#sidebar').classList.add('abierto'); $('#overlay').classList.add('on'); };
$('#overlay').onclick = () => { $('#sidebar').classList.remove('abierto'); $('#overlay').classList.remove('on'); };
$('#salir').onclick = async () => { await api('/api/logout', { method: 'POST' }); location.hash = ''; mostrarLogin(); };
$('#miClave').onclick = () => formulario('Cambiar mi contraseña', [{ n: 'actual', l: 'Contraseña actual', t: 'password', req: true, full: true }, { n: 'nueva', l: 'Contraseña nueva', t: 'password', req: true, full: true, ayuda: 'Mínimo 6 caracteres' }], {}, (d) => api('/api/mi-clave', { method: 'PUT', body: d }));

(async function iniciar() {
  try {
    const s = await api('/api/sesion');
    if (!s.configurado) asistente(s);
    else if (!s.usuario) mostrarLogin();
    else entrar();
  } catch (e) {
    document.body.innerHTML = `<p style="padding:40px">No se pudo conectar con el servidor: ${h(e.message)}</p>`;
  }
}());
