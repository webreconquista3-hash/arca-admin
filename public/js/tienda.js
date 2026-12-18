// Tienda online: catálogo, carrito (guardado en el navegador) y pedido.
const $ = (s, el = document) => el.querySelector(s);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `$ ${Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

let T = null; // datos de la tienda
let cat = '';
let focoAntesPanel = null;
const CLAVE = 'carrito';
let carrito = {};
try { carrito = JSON.parse(localStorage.getItem(CLAVE) || '{}'); } catch { carrito = {}; }
const guardar = () => localStorage.setItem(CLAVE, JSON.stringify(carrito));

function toast(t, error) {
  const el = $('#toast');
  el.textContent = t;
  el.className = `toast${error ? ' error' : ''}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.add('hidden'), error ? 5000 : 2200);
}
const prod = (id) => T.productos.find((p) => p.id === Number(id));
const lineas = () => Object.entries(carrito).map(([id, c]) => ({ p: prod(id), c })).filter((x) => x.p && x.c > 0);
const subtotal = () => lineas().reduce((a, x) => a + x.p.precio * x.c, 0);
const max = (p) => (p.stock !== undefined ? p.stock : 999);

function contador() {
  const n = lineas().reduce((a, x) => a + x.c, 0);
  $('#cantCarrito').textContent = n;
}

function cambiar(id, d) {
  const p = prod(id);
  if (!p) return;
  const n = Math.max(0, Math.min(max(p), (carrito[id] || 0) + d));
  if (d > 0 && n === (carrito[id] || 0)) toast(`No hay más stock de ${p.nombre}`, true);
  if (n) carrito[id] = n; else delete carrito[id];
  guardar();
  contador();
  const b = $('#abrirCarrito');
  if (d > 0) { b.classList.remove('salto'); void b.offsetWidth; b.classList.add('salto'); }
  dibujarGrilla();
  if ($('#panel').classList.contains('abierto') && $('#panelTitulo').textContent === 'Tu carrito') verCarrito();
}

function foto(p, clase = '') {
  return p.foto ? `<img src="${h(p.foto)}" alt="${h(p.nombre)}" loading="lazy" ${clase}>` : `<span class="ini">${h((p.nombre || '?').trim()[0].toUpperCase())}</span>`;
}

function dibujarGrilla() {
  const q = $('#buscar').value.trim().toLowerCase();
  const lista = T.productos.filter((p) => (!cat || p.categoria === cat) && (!q || `${p.nombre} ${p.descripcion} ${p.categoria}`.toLowerCase().includes(q)));
  $('#grilla').innerHTML = lista.length ? lista.map((p) => {
    const c = carrito[p.id] || 0;
    const accion = p.sinStock ? '<button class="agregar" disabled>Sin stock</button>'
      : c ? `<div class="paso"><button data-m="-1" data-id="${p.id}" aria-label="Quitar">−</button><span>${c}</span><button data-m="1" data-id="${p.id}" aria-label="Agregar">+</button></div>`
        : `<button class="agregar" data-m="1" data-id="${p.id}">Agregar</button>`;
    return `<article class="prod"><div class="img">${foto(p)}${p.sinStock ? '<span class="agotado">Agotado</span>' : ''}</div>
      <div class="txt">${p.categoria ? `<span class="cat">${h(p.categoria)}</span>` : ''}<h3>${h(p.nombre)}</h3>${p.descripcion ? `<p class="desc">${h(p.descripcion)}</p>` : ''}
      <div class="pie-prod"><span class="precio">${money(p.precio)}${p.unidad && p.unidad !== 'unidad' ? ` <small>/ ${h(p.unidad)}</small>` : ''}</span>${accion}</div></div></article>`;
  }).join('') : `<div class="vacio">${T.productos.length ? 'No encontramos productos con esa búsqueda.' : 'Todavía no hay productos publicados.'}</div>`;
}

function dibujarCats() {
  $('#cats').innerHTML = T.categorias.length > 1 ? ['', ...T.categorias].map((c) => `<button class="${c === cat ? 'on' : ''}" data-cat="${h(c)}">${h(c || 'Todo')}</button>`).join('') : '';
}

// ---------- Panel: carrito → datos → confirmación ----------
function abrirPanel(titulo, html) {
  focoAntesPanel = document.activeElement;
  $('#panelTitulo').textContent = titulo;
  $('#panelCuerpo').innerHTML = html;
  $('#panel').classList.add('abierto');
  $('#panel').setAttribute('aria-hidden', 'false');
  $('#velo').classList.remove('hidden');
  $('#panelCuerpo').scrollTop = 0;
  setTimeout(() => $('#cerrarPanel').focus(), 20);
}
function cerrarPanel() {
  $('#panel').classList.remove('abierto');
  $('#panel').setAttribute('aria-hidden', 'true');
  $('#velo').classList.add('hidden');
  if (focoAntesPanel && document.contains(focoAntesPanel)) focoAntesPanel.focus();
}

function verCarrito() {
  const l = lineas();
  if (!l.length) return abrirPanel('Tu carrito', '<div class="vacio" style="padding:40px 0">Tu carrito está vacío.<br><br><button class="boton sec" id="seguir">Ver productos</button></div>');
  abrirPanel('Tu carrito', `${l.map(({ p, c }) => `<div class="linea"><div class="mini">${foto(p)}</div><div><b>${h(p.nombre)}</b><small>${money(p.precio)} c/u</small></div>
      <div class="der"><b>${money(p.precio * c)}</b><div class="paso"><button data-m="-1" data-id="${p.id}">−</button><span>${c}</span><button data-m="1" data-id="${p.id}">+</button></div></div></div>`).join('')}
    <div class="totales"><div class="gran"><span>Subtotal</span><span>${money(subtotal())}</span></div></div>
    <button class="boton" id="aDatos">Continuar</button><button class="boton sec" id="seguir">Seguir comprando</button>`);
}

function costoEnvio(entrega) {
  if (entrega !== 'envio') return 0;
  if (T.envioGratisDesde > 0 && subtotal() >= T.envioGratisDesde) return 0;
  return Number(T.costoEnvio) || 0;
}

function verDatos() {
  const guardado = JSON.parse(localStorage.getItem('datosCliente') || '{}');
  const entregas = [T.retiro && ['retiro', 'Retiro en el local', T.direccion || ''], T.envio && ['envio', 'Envío a domicilio', `${T.costoEnvio ? money(T.costoEnvio) : 'Sin cargo'}${T.envioGratisDesde ? ` · gratis desde ${money(T.envioGratisDesde)}` : ''}${T.zonaEnvio ? ` · ${T.zonaEnvio}` : ''}`]].filter(Boolean);
  abrirPanel('Tus datos', `<form id="fPedido" autocomplete="on">
    <label class="campo">Nombre y apellido<input name="nombre" required autocomplete="name" value="${h(guardado.nombre)}"></label>
    <label class="campo">Teléfono / WhatsApp<input name="telefono" required inputmode="tel" autocomplete="tel" value="${h(guardado.telefono)}"></label>
    <label class="campo">Email (opcional, para recibir la confirmación)<input name="email" type="email" autocomplete="email" value="${h(guardado.email)}"></label>
    <div class="grupo-t">Entrega</div>
    <div class="opciones">${entregas.map(([v, t, d], i) => `<label><input type="radio" name="entrega" value="${v}" ${i === 0 ? 'checked' : ''}><span>${h(t)}${d ? `<small>${h(d)}</small>` : ''}</span></label>`).join('')}</div>
    <label class="campo ${entregas[0][0] === 'envio' ? '' : 'hidden'}" id="campoDir">Dirección de entrega<input name="direccion" autocomplete="street-address" value="${h(guardado.direccion)}"></label>
    <div class="grupo-t">Forma de pago</div>
    <div class="opciones">${T.pagos.map((p, i) => `<label><input type="radio" name="pago" value="${h(p)}" ${i === 0 ? 'checked' : ''}><span>${h(p)}</span></label>`).join('')}</div>
    <label class="campo">Aclaraciones (opcional)<textarea name="nota" rows="2" placeholder="Ej: horario para recibir, talle, color…"></textarea></label>
    <div class="trampa" aria-hidden="true"><input name="web" tabindex="-1" autocomplete="off"></div>
    <div class="totales" id="totDatos"></div>
    <button class="boton" id="confirmar">Confirmar pedido</button><button type="button" class="boton sec" id="volverCarrito">← Volver al carrito</button>
  </form>`);
  const f = $('#fPedido');
  const totales = () => {
    const e = f.entrega.value || (f.entrega[0] && f.entrega[0].value);
    $('#campoDir').classList.toggle('hidden', e !== 'envio');
    const env = costoEnvio(e);
    $('#totDatos').innerHTML = `<div><span>Productos</span><span>${money(subtotal())}</span></div>${e === 'envio' ? `<div><span>Envío</span><span>${env ? money(env) : 'Gratis'}</span></div>` : ''}<div class="gran"><span>Total</span><span>${money(subtotal() + env)}</span></div>`;
  };
  f.addEventListener('change', totales);
  totales();
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    if (!d.entrega) d.entrega = entregas[0][0];
    if (d.entrega === 'envio' && (d.direccion || '').trim().length < 5) return toast('Poné la dirección de entrega', true);
    localStorage.setItem('datosCliente', JSON.stringify({ nombre: d.nombre, telefono: d.telefono, email: d.email, direccion: d.direccion }));
    const btn = $('#confirmar');
    btn.disabled = true; btn.textContent = 'Enviando pedido…';
    try {
      const r = await fetch('/api/tienda/pedido', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, items: lineas().map(({ p, c }) => ({ id: p.id, cantidad: c })) }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error || 'No se pudo enviar el pedido');
      carrito = {}; guardar(); contador(); dibujarGrilla();
      verOk(r, d);
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Confirmar pedido'; }
  };
}

function verOk(r, d) {
  const wa = T.whatsapp ? `https://wa.me/${T.whatsapp}?text=${encodeURIComponent(`Hola! Hice este pedido en la web:\n\n${r.resumen}`)}` : '';
  abrirPanel('¡Pedido enviado!', `<div class="ok"><div class="ico">✓</div><h2>Pedido N° ${r.numero}</h2>
    <p style="color:var(--muted);margin-top:6px">¡Gracias ${h(d.nombre.split(' ')[0])}! Te vamos a contactar para coordinar${d.entrega === 'envio' ? ' el envío' : ' el retiro'}.</p>
    <div class="caja-info">${h(r.resumen)}</div>
    ${d.pago === 'Transferencia' && T.datosTransferencia ? `<div class="caja-info"><b>Datos para transferir</b>\n${h(T.datosTransferencia)}</div>` : ''}
    ${wa ? `<a class="boton wa" href="${wa}" target="_blank" rel="noopener">Avisar por WhatsApp</a>` : ''}
    <button class="boton sec" id="seguir">Seguir comprando</button></div>`);
}

// ---------- Inicio ----------
document.addEventListener('click', (e) => {
  const m = e.target.closest('[data-m]');
  if (m) return cambiar(m.dataset.id, Number(m.dataset.m));
  const c = e.target.closest('[data-cat]');
  if (c) { cat = c.dataset.cat; dibujarCats(); dibujarGrilla(); return; }
  const id = e.target.id;
  if (id === 'abrirCarrito' || id === 'abrirCarritoPie') verCarrito();
  else if (id === 'cerrarPanel' || id === 'velo' || id === 'seguir') cerrarPanel();
  else if (id === 'aDatos') verDatos();
  else if (id === 'volverCarrito') verCarrito();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarPanel(); });

(async function iniciar() {
  try {
    T = await fetch('/api/tienda').then((r) => r.json());
  } catch { T = null; }
  if (!T || !T.ok) { $('main').innerHTML = '<div class="cerrada"><h1>No pudimos cargar la tienda</h1><p>Probá de nuevo en unos minutos.</p></div>'; return; }
  if (!T.activa && !T.vistaPrevia) {
    $('main').innerHTML = `<div class="cerrada"><h1>${h(T.nombre)}</h1><p>La tienda online todavía no está abierta. ¡Volvé pronto!</p></div>`;
    $('#abrirCarrito').classList.add('hidden');
    return;
  }
  if (T.vistaPrevia) { $('#aviso').textContent = 'Vista previa: la tienda está apagada y solo la ves vos. Activala en Configuración → Tienda online.'; $('#aviso').classList.remove('hidden'); }
  // Quitar del carrito lo que ya no existe
  for (const id of Object.keys(carrito)) if (!prod(id) || prod(id).sinStock) delete carrito[id];
  guardar();
  const info = [];
  if (T.horarios) info.push(`<span>🕑 ${h(T.horarios)}</span>`);
  if (T.direccion) info.push(`<span>📍 ${h(T.direccion)}</span>`);
  if (T.envio) info.push(`<span>🚚 Envíos${T.envioGratisDesde ? ` gratis desde ${money(T.envioGratisDesde)}` : ''}</span>`);
  if (T.whatsapp) info.push(`<a href="https://wa.me/${T.whatsapp}" target="_blank" rel="noopener">WhatsApp</a>`);
  $('#info').innerHTML = info.join('');
  if (T.whatsapp) { const w = $('#waFlotante'); w.href = `https://wa.me/${T.whatsapp}`; w.classList.remove('hidden'); }
  if (T.whatsapp) { const w = $('#heroWhatsapp'); w.href = `https://wa.me/${T.whatsapp}?text=${encodeURIComponent('Hola, quiero consultar por una compra mayorista.')}`; w.target = '_blank'; w.rel = 'noopener'; }
  $('#pie').innerHTML = [`<b>${h(T.nombre)}</b>`, T.direccion && h(T.direccion), T.telefono && `Tel. ${h(T.telefono)}`, T.email && `<a href="mailto:${h(T.email)}">${h(T.email)}</a>`].filter(Boolean).join('<span>·</span>');
  $('#buscar').oninput = dibujarGrilla;
  dibujarCats();
  dibujarGrilla();
  contador();
}());
