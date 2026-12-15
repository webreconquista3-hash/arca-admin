const fs = require('fs');
const path = require('path');

// DATA_DIR permite guardar los datos fuera de la carpeta del código (útil en Hostinger).
const file = path.resolve(process.env.DATA_DIR || path.resolve(__dirname, '..', 'data'), 'state.json');
fs.mkdirSync(path.dirname(file), { recursive: true });

const MEDIOS_PAGO = ['Efectivo', 'Transferencia', 'Mercado Pago', 'Tarjeta de débito', 'Tarjeta de crédito', 'Cuenta corriente'];

// Categorías de gasto precargadas según el rubro elegido en el asistente.
const RUBROS = {
  comercio: {
    nombre: 'Comercio / almacén / kiosco',
    unidades: ['unidad', 'kg', 'litro', 'paquete', 'caja'],
    gastos: [['Alquiler', 'fijo'], ['Luz', 'fijo'], ['Agua', 'fijo'], ['Gas', 'fijo'], ['Internet y teléfono', 'fijo'], ['Sueldos', 'fijo'], ['Monotributo e impuestos', 'fijo'], ['Limpieza', 'variable'], ['Bolsas y embalaje', 'variable'], ['Transporte y fletes', 'variable'], ['Nafta', 'variable'], ['Impresión y papelería', 'variable'], ['Mantenimiento', 'variable'], ['Comisiones bancarias', 'variable'], ['Otros', 'variable']],
  },
  servicios: {
    nombre: 'Servicios profesionales / oficina',
    unidades: ['hora', 'servicio', 'mes', 'unidad'],
    gastos: [['Alquiler', 'fijo'], ['Luz', 'fijo'], ['Internet y teléfono', 'fijo'], ['Software y suscripciones', 'fijo'], ['Monotributo e impuestos', 'fijo'], ['Sueldos y honorarios', 'fijo'], ['Impresión y papelería', 'variable'], ['Nafta', 'variable'], ['Transporte', 'variable'], ['Limpieza', 'variable'], ['Publicidad', 'variable'], ['Capacitación', 'variable'], ['Comisiones bancarias', 'variable'], ['Otros', 'variable']],
  },
  gastronomia: {
    nombre: 'Gastronomía / panadería / rotisería',
    unidades: ['unidad', 'porción', 'kg', 'docena', 'litro'],
    gastos: [['Alquiler', 'fijo'], ['Luz', 'fijo'], ['Gas', 'fijo'], ['Agua', 'fijo'], ['Sueldos', 'fijo'], ['Monotributo e impuestos', 'fijo'], ['Limpieza', 'variable'], ['Descartables y envases', 'variable'], ['Delivery y transporte', 'variable'], ['Nafta', 'variable'], ['Mantenimiento de equipos', 'variable'], ['Impresión y papelería', 'variable'], ['Publicidad', 'variable'], ['Otros', 'variable']],
  },
  transporte: {
    nombre: 'Transporte / fletes / logística',
    unidades: ['viaje', 'km', 'hora', 'servicio'],
    gastos: [['Seguro', 'fijo'], ['Patente', 'fijo'], ['Sueldos', 'fijo'], ['Monotributo e impuestos', 'fijo'], ['Internet y teléfono', 'fijo'], ['Nafta / gasoil', 'variable'], ['Peajes', 'variable'], ['Estacionamiento', 'variable'], ['Mantenimiento del vehículo', 'variable'], ['Neumáticos', 'variable'], ['Lavado', 'variable'], ['Multas', 'variable'], ['Impresión y papelería', 'variable'], ['Otros', 'variable']],
  },
  oficios: {
    nombre: 'Taller / oficios / construcción',
    unidades: ['unidad', 'hora', 'metro', 'm²', 'servicio'],
    gastos: [['Alquiler', 'fijo'], ['Luz', 'fijo'], ['Internet y teléfono', 'fijo'], ['Monotributo e impuestos', 'fijo'], ['Sueldos', 'fijo'], ['Herramientas', 'variable'], ['Insumos y materiales menores', 'variable'], ['Nafta', 'variable'], ['Transporte y fletes', 'variable'], ['Limpieza', 'variable'], ['Impresión y papelería', 'variable'], ['Seguridad e indumentaria', 'variable'], ['Otros', 'variable']],
  },
  otro: {
    nombre: 'Otro rubro',
    unidades: ['unidad', 'hora', 'servicio', 'kg', 'litro'],
    gastos: [['Alquiler', 'fijo'], ['Luz', 'fijo'], ['Agua', 'fijo'], ['Gas', 'fijo'], ['Internet y teléfono', 'fijo'], ['Sueldos', 'fijo'], ['Monotributo e impuestos', 'fijo'], ['Nafta', 'variable'], ['Transporte', 'variable'], ['Limpieza', 'variable'], ['Impresión y papelería', 'variable'], ['Mantenimiento', 'variable'], ['Publicidad', 'variable'], ['Otros', 'variable']],
  },
};

const vacio = () => ({
  version: 2,
  negocio: { configurado: false, nombre: '', rubro: 'otro', condicion: 'monotributo', direccion: '', telefono: '', email: '', inicioActividades: '' },
  usuarios: [],
  categoriasGasto: [],
  unidades: [],
  mediosPago: [...MEDIOS_PAGO],
  clientes: [],
  proveedores: [],
  productos: [],
  ventas: [],
  presupuestos: [],
  pedidos: [],
  compras: [],
  gastos: [],
  gastosFijos: [],
  cobros: [],
  pagos: [],
  movimientos: [],
  ajustesStock: [],
  ultimos: {},
  seq: 1,
  // Conexión con ARCA configurada desde la app (el certificado y la clave van en DATA_DIR/arca).
  arca: { activo: false, cuit: '', puntoVenta: 1, produccion: true, alias: '', vence: '', pedidoGenerado: '' },
  // Tienda online (opcional): catálogo público en la raíz del dominio.
  tienda: { activa: false, titulo: '', descripcion: '', whatsapp: '', horarios: '', color: '#0f766e', retiro: true, envio: false, costoEnvio: 0, envioGratisDesde: 0, zonaEnvio: '', pagos: ['Efectivo', 'Transferencia'], datosTransferencia: '', mostrarSinStock: false, mostrarStock: false, controlarStock: true },
  // Envío de facturas por mail (opcional).
  email: { activo: false, auto: false, host: 'smtp.hostinger.com', port: 465, usuario: '', clave: '', remitente: '', asunto: 'Tu {tipo} N° {numero} de {negocio}', mensaje: 'Hola {cliente}, te enviamos adjunto tu comprobante. ¡Gracias por tu compra!' },
});

function migrar(s) {
  if (s.version === 2) {
    const base = vacio();
    return { ...base, ...s, arca: { ...base.arca, ...(s.arca || {}) }, email: { ...base.email, ...(s.email || {}) }, tienda: { ...base.tienda, ...(s.tienda || {}) } };
  }
  // Formato viejo (v1): se conservan clientes, proveedores, productos y facturas.
  const n = vacio();
  n.clientes = (s.clientes || []).map((c) => ({ ...c, condicionIva: c.iva || 'Consumidor Final' }));
  n.proveedores = s.proveedores || [];
  n.productos = (s.productos || []).map((p) => ({ tipo: 'producto', unidad: 'unidad', stock: 0, stockMin: 0, ...p }));
  n.ventas = (s.facturas || []).map((f) => ({ ...f, cliente: { nombre: f.cliente }, items: f.detalle || [], medioPago: 'Efectivo' }));
  n.ultimos = s.ultimos || {};
  n.seq = Date.now();
  return n;
}

let state;
try {
  state = migrar(JSON.parse(fs.readFileSync(file, 'utf8')));
} catch {
  state = vacio();
}

function save() {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}

const id = () => {
  state.seq = Math.max(Number(state.seq) || 1, Date.now()) + 1;
  return state.seq;
};

module.exports = {
  get: () => state,
  save,
  id,
  replace: (nuevo) => { state = migrar(nuevo); save(); },
  RUBROS,
  MEDIOS_PAGO,
};
