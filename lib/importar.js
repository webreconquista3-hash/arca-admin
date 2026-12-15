// Importar productos y clientes desde Excel (.xlsx) o CSV, y generar planillas modelo.
// Reconoce columnas con distintos nombres (también listas de precios de proveedores).
const ExcelJS = require('exceljs');

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();

// Sinónimos de encabezados (ya normalizados). El orden importa: lo más específico primero.
const COLUMNAS = {
  productos: {
    codigo: ['codigo', 'cod', 'codigo de barras', 'cod barras', 'ean', 'sku', 'id', 'codigo articulo', 'cod art', 'barcode'],
    nombre: ['nombre', 'descripcion', 'producto', 'detalle', 'articulo', 'item', 'denominacion'],
    categoria: ['categoria', 'rubro', 'familia', 'seccion', 'linea', 'grupo', 'marca'],
    unidad: ['unidad', 'um', 'u m', 'unidad de medida', 'medida', 'presentacion'],
    costo: ['costo', 'precio costo', 'precio de costo', 'costo unitario', 'precio compra', 'precio de compra', 'p costo'],
    precio: ['precio', 'precio venta', 'precio de venta', 'pvp', 'precio final', 'venta', 'precio publico', 'precio al publico', 'p venta', 'precio lista', 'lista', 'importe', 'precio unitario'],
    stock: ['stock', 'cantidad', 'existencia', 'existencias', 'cant', 'stock actual', 'disponible'],
    stockMin: ['stock minimo', 'minimo', 'stock min', 'min', 'punto de pedido'],
    iva: ['iva', 'alicuota', 'alicuota iva', 'iva %', '% iva'],
    tipo: ['tipo'],
  },
  clientes: {
    nombre: ['nombre', 'razon social', 'cliente', 'nombre y apellido', 'apellido y nombre', 'denominacion'],
    cuit: ['cuit', 'cuil', 'dni', 'documento', 'cuit dni', 'nro documento', 'doc'],
    condicionIva: ['condicion iva', 'condicion', 'iva', 'condicion frente al iva', 'situacion iva'],
    telefono: ['telefono', 'tel', 'celular', 'whatsapp', 'movil', 'contacto'],
    email: ['email', 'mail', 'e mail', 'correo', 'correo electronico'],
    direccion: ['direccion', 'domicilio', 'calle', 'dir'],
    notas: ['notas', 'observaciones', 'obs', 'comentarios'],
  },
};

const ENCABEZADOS = {
  productos: [['codigo', 'Código'], ['nombre', 'Nombre'], ['categoria', 'Categoría'], ['tipo', 'Tipo'], ['unidad', 'Unidad'], ['costo', 'Costo'], ['precio', 'Precio de venta'], ['stock', 'Stock'], ['stockMin', 'Stock mínimo'], ['iva', 'IVA %']],
  clientes: [['nombre', 'Nombre o razón social'], ['cuit', 'CUIT o DNI'], ['condicionIva', 'Condición IVA'], ['telefono', 'Teléfono'], ['email', 'Email'], ['direccion', 'Dirección'], ['notas', 'Notas']],
};

// "$ 1.234,56" / "1,234.56" / 1234.5 → número
function numero(v) {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object' && 'result' in v) return numero(v.result);
  let s = String(v ?? '').replace(/[^\d.,-]/g, '');
  if (!s || s === '-') return NaN;
  const coma = s.lastIndexOf(','); const punto = s.lastIndexOf('.');
  if (coma > -1 && punto > -1) s = coma > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (coma > -1) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return Number(s);
}
const texto = (v) => {
  if (v == null) return '';
  if (typeof v === 'object') return String(v.text ?? v.result ?? (v.richText ? v.richText.map((r) => r.text).join('') : '') ?? '').trim();
  return String(v).trim();
};
const IVA_ID = { 0: 3, 10.5: 4, 21: 5, 27: 6 };
function ivaId(v) {
  const n = numero(v);
  if (Number.isNaN(n)) return null;
  const pct = n > 0 && n < 1 ? Math.round(n * 1000) / 10 : n; // 0.21 → 21
  return IVA_ID[pct] ?? null;
}

// Lee un CSV simple (separador ; o , con comillas).
function leerCSV(txt) {
  const lineas = txt.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = (lineas[0].match(/;/g) || []).length >= (lineas[0].match(/,/g) || []).length ? ';' : ',';
  return lineas.map((l) => {
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out;
  });
}

async function filas(buffer, nombreArchivo) {
  if (/\.csv$|\.txt$/i.test(nombreArchivo || '')) return leerCSV(buffer.toString('utf8'));
  if (buffer.slice(0, 2).toString() !== 'PK') throw new Error('El archivo no es un Excel (.xlsx). Si es .xls viejo, abrilo y guardalo como .xlsx o CSV.');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  // La hoja con más filas con datos.
  const hoja = wb.worksheets.reduce((a, b) => (b.actualRowCount > (a?.actualRowCount || 0) ? b : a), null);
  if (!hoja) throw new Error('El Excel está vacío');
  const out = [];
  hoja.eachRow({ includeEmpty: false }, (row) => { const r = []; row.eachCell({ includeEmpty: true }, (c, i) => { r[i - 1] = c.value; }); out.push(r); });
  return out;
}

// Busca la fila de encabezados (en las primeras 15) y arma el mapa columna → campo.
function mapear(rows, tipo) {
  const sin = COLUMNAS[tipo];
  let mejor = { fila: -1, mapa: {}, n: 0 };
  rows.slice(0, 15).forEach((r, i) => {
    const mapa = {}; const usados = new Set();
    // Primero coincidencias exactas, después parciales.
    for (const exacta of [true, false]) {
      (r || []).forEach((celda, col) => {
        const h = norm(texto(celda));
        if (!h || Object.values(mapa).includes(col)) return;
        for (const [campo, lista] of Object.entries(sin)) {
          if (usados.has(campo)) continue;
          if (lista.some((x) => (exacta ? h === x : h.startsWith(`${x} `) || h.endsWith(` ${x}`)))) { mapa[campo] = col; usados.add(campo); break; }
        }
      });
    }
    const n = Object.keys(mapa).length;
    if (mapa.nombre !== undefined && n > mejor.n) mejor = { fila: i, mapa, n };
  });
  if (mejor.fila < 0) throw new Error(`No encontré la columna de ${tipo === 'productos' ? '"Nombre" o "Descripción"' : '"Nombre"'}. Usá la planilla modelo o poné los títulos en la primera fila.`);
  return mejor;
}

async function leer(buffer, nombreArchivo, tipo) {
  const rows = await filas(buffer, nombreArchivo);
  const { fila, mapa } = mapear(rows, tipo);
  const datos = [];
  rows.slice(fila + 1).forEach((r, i) => {
    const o = { _fila: fila + i + 2 };
    let algo = false;
    for (const [campo, col] of Object.entries(mapa)) { const v = r?.[col]; o[campo] = v; if (texto(v) !== '') algo = true; }
    if (algo) datos.push(o);
  });
  const titulos = Object.fromEntries(Object.entries(mapa).map(([campo, col]) => [campo, texto(rows[fila][col])]));
  return { datos, columnas: titulos };
}

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Productos. opciones: { precioEsCosto, margen, soloActualizar }
 * Devuelve { crear, actualizar, errores, columnas } sin tocar nada; aplicar() lo guarda.
 */
async function analizarProductos(buffer, nombreArchivo, existentes, opciones = {}) {
  const { datos, columnas } = await leer(buffer, nombreArchivo, 'productos');
  const porCodigo = new Map(existentes.filter((p) => p.codigo).map((p) => [norm(p.codigo), p]));
  const porNombre = new Map(existentes.map((p) => [norm(p.nombre), p]));
  const crear = []; const actualizar = []; const errores = [];
  const margen = Number(opciones.margen) || 0;
  const vistos = new Set();
  for (const d of datos) {
    const nombre = texto(d.nombre);
    if (!nombre) { errores.push({ fila: d._fila, error: 'Sin nombre' }); continue; }
    const codigo = texto(d.codigo);
    const clave = codigo ? `c:${norm(codigo)}` : `n:${norm(nombre)}`;
    if (vistos.has(clave)) { errores.push({ fila: d._fila, error: `Repetido en el archivo: ${nombre}` }); continue; }
    vistos.add(clave);
    const c = {};
    if (codigo) c.codigo = codigo;
    c.nombre = nombre;
    if (texto(d.categoria)) c.categoria = texto(d.categoria);
    if (texto(d.unidad)) c.unidad = texto(d.unidad).toLowerCase();
    if (texto(d.tipo)) c.tipo = /serv/i.test(texto(d.tipo)) ? 'servicio' : 'producto';
    let costo = numero(d.costo); let precio = numero(d.precio);
    // Lista de proveedor: el "precio" de la lista es mi costo y el de venta sale con el margen.
    if (opciones.precioEsCosto && !Number.isNaN(precio) && Number.isNaN(costo)) { costo = precio; precio = NaN; }
    if (!Number.isNaN(costo) && Number.isNaN(precio) && margen) precio = costo * (1 + margen / 100);
    if (!Number.isNaN(costo)) { if (costo < 0) { errores.push({ fila: d._fila, error: `Costo negativo: ${nombre}` }); continue; } c.costo = r2(costo); }
    if (!Number.isNaN(precio)) { if (precio < 0) { errores.push({ fila: d._fila, error: `Precio negativo: ${nombre}` }); continue; } c.precio = r2(precio); }
    const st = numero(d.stock); if (!Number.isNaN(st)) c.stock = st;
    const sm = numero(d.stockMin); if (!Number.isNaN(sm)) c.stockMin = sm;
    if (d.iva !== undefined && texto(d.iva) !== '') { const id = ivaId(d.iva); if (id) c.iva = id; }
    const existente = (codigo && porCodigo.get(norm(codigo))) || porNombre.get(norm(nombre));
    if (existente) {
      const cambios = {};
      for (const [k, v] of Object.entries(c)) if (k !== 'nombre' && existente[k] !== v) cambios[k] = v;
      if (Object.keys(cambios).length) actualizar.push({ id: existente.id, nombre: existente.nombre, cambios, antes: Object.fromEntries(Object.keys(cambios).map((k) => [k, existente[k]])) });
    } else if (opciones.soloActualizar) {
      // se ignora
    } else {
      if (c.precio === undefined) { errores.push({ fila: d._fila, error: `Sin precio: ${nombre}` }); continue; }
      crear.push({ tipo: 'producto', unidad: 'unidad', costo: 0, stock: 0, stockMin: 0, iva: 5, ...c });
    }
  }
  return { crear, actualizar, errores, columnas, total: datos.length };
}

const CONDICIONES = ['Consumidor Final', 'Responsable Monotributo', 'IVA Responsable Inscripto', 'IVA Sujeto Exento', 'Monotributista Social'];
function condicion(v) {
  const t = norm(texto(v));
  if (!t) return '';
  if (/inscript|^ri$/.test(t)) return 'IVA Responsable Inscripto';
  if (/social/.test(t)) return 'Monotributista Social';
  if (/monotrib|^mt$|^m$/.test(t)) return 'Responsable Monotributo';
  if (/exent/.test(t)) return 'IVA Sujeto Exento';
  if (/final|^cf$/.test(t)) return 'Consumidor Final';
  return CONDICIONES.find((c) => norm(c) === t) || '';
}

async function analizarClientes(buffer, nombreArchivo, existentes) {
  const { datos, columnas } = await leer(buffer, nombreArchivo, 'clientes');
  const porCuit = new Map(existentes.filter((c) => c.cuit).map((c) => [String(c.cuit).replace(/\D/g, ''), c]));
  const porNombre = new Map(existentes.map((c) => [norm(c.nombre), c]));
  const crear = []; const actualizar = []; const errores = [];
  const vistos = new Set();
  for (const d of datos) {
    const nombre = texto(d.nombre);
    if (!nombre) { errores.push({ fila: d._fila, error: 'Sin nombre' }); continue; }
    const cuit = texto(d.cuit).replace(/\D/g, '');
    const clave = cuit || norm(nombre);
    if (vistos.has(clave)) { errores.push({ fila: d._fila, error: `Repetido en el archivo: ${nombre}` }); continue; }
    vistos.add(clave);
    const c = { nombre };
    if (cuit) c.cuit = cuit;
    const cond = condicion(d.condicionIva); if (cond) c.condicionIva = cond;
    for (const k of ['telefono', 'email', 'direccion', 'notas']) if (texto(d[k])) c[k] = texto(d[k]);
    const existente = (cuit && porCuit.get(cuit)) || porNombre.get(norm(nombre));
    if (existente) {
      const cambios = {};
      for (const [k, v] of Object.entries(c)) if (existente[k] !== v) cambios[k] = v;
      if (Object.keys(cambios).length) actualizar.push({ id: existente.id, nombre: existente.nombre, cambios, antes: Object.fromEntries(Object.keys(cambios).map((k) => [k, existente[k]])) });
    } else crear.push({ condicionIva: 'Consumidor Final', ...c });
  }
  return { crear, actualizar, errores, columnas, total: datos.length };
}

// Planilla .xlsx: modelo vacío (con ejemplos) o con los datos actuales para editar y volver a subir.
async function planilla(tipo, registros = [], ejemplos = false) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tipo === 'productos' ? 'Productos' : 'Clientes');
  const cols = ENCABEZADOS[tipo];
  ws.columns = cols.map(([k, t]) => ({ header: t, key: k, width: k === 'nombre' ? 38 : k === 'direccion' || k === 'email' ? 28 : 15 }));
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  const IVA_PCT = { 3: 0, 4: 10.5, 5: 21, 6: 27 };
  const filasDatos = registros.length ? registros : ejemplos ? (tipo === 'productos'
    ? [{ codigo: '7790001', nombre: 'Resma A4 75g', categoria: 'Librería', tipo: 'producto', unidad: 'unidad', costo: 3800, precio: 5500, stock: 20, stockMin: 5, iva: 5 }, { codigo: '', nombre: 'Fotocopia', categoria: 'Servicios', tipo: 'servicio', unidad: 'unidad', costo: 20, precio: 100, stock: '', stockMin: '', iva: 5 }]
    : [{ nombre: 'Juan Pérez', cuit: '20123456789', condicionIva: 'Consumidor Final', telefono: '3482 123456', email: 'juan@ejemplo.com', direccion: 'San Martín 123' }]) : [];
  for (const r of filasDatos) ws.addRow(tipo === 'productos' ? { ...r, iva: IVA_PCT[r.iva] ?? r.iva, stock: r.tipo === 'servicio' ? '' : r.stock, stockMin: r.tipo === 'servicio' ? '' : r.stockMin } : r);
  if (tipo === 'productos') for (const k of ['costo', 'precio']) ws.getColumn(k).numFmt = '#,##0.00';
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { analizarProductos, analizarClientes, planilla, numero };
