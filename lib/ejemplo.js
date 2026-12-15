// Datos de ejemplo para probar la app en modo demo (nunca se cargan con ARCA real).
const PRODUCTOS = {
  comercio: [['Yerba 1kg', 'producto', 'unidad', 2800, 4200, 40], ['Azúcar 1kg', 'producto', 'unidad', 900, 1400, 60], ['Gaseosa 2,25L', 'producto', 'unidad', 1700, 2600, 30], ['Galletitas surtidas', 'producto', 'paquete', 700, 1150, 4]],
  servicios: [['Consultoría', 'servicio', 'hora', 0, 25000, 0], ['Mantenimiento mensual', 'servicio', 'mes', 0, 60000, 0], ['Diseño de logo', 'servicio', 'servicio', 0, 90000, 0]],
  gastronomia: [['Pizza muzzarella', 'producto', 'unidad', 3500, 9000, 20], ['Empanada', 'producto', 'unidad', 450, 1300, 120], ['Gaseosa 500ml', 'producto', 'unidad', 600, 1500, 3]],
  transporte: [['Flete urbano', 'servicio', 'viaje', 0, 35000, 0], ['Flete larga distancia', 'servicio', 'km', 0, 900, 0], ['Mudanza', 'servicio', 'servicio', 0, 180000, 0]],
  oficios: [['Mano de obra', 'servicio', 'hora', 0, 18000, 0], ['Caño PVC 3m', 'producto', 'unidad', 4200, 7000, 15], ['Llave de paso', 'producto', 'unidad', 3800, 6500, 2]],
  otro: [['Producto A', 'producto', 'unidad', 1000, 1800, 25], ['Producto B', 'producto', 'unidad', 2500, 4000, 3], ['Servicio general', 'servicio', 'servicio', 0, 15000, 0]],
};

function cargar(store, rubro) {
  const s = store.get();
  const hoy = new Date(Date.now() - 3 * 3600000);
  const dia = (d) => new Date(hoy.getTime() - d * 86400000).toISOString().slice(0, 10);
  s.clientes.push(
    { id: store.id(), nombre: 'María González', cuit: '27-30111222-4', condicionIva: 'Consumidor Final', telefono: '11 5555-1234', email: '', direccion: '', notas: '', limiteCredito: 100000 },
    { id: store.id(), nombre: 'Distribuidora Norte S.A.', cuit: '30-71234567-9', condicionIva: 'IVA Responsable Inscripto', telefono: '', email: 'compras@norte.com', direccion: 'Av. Siempre Viva 123', notas: '', limiteCredito: 0 },
  );
  s.proveedores.push(
    { id: store.id(), nombre: 'Mayorista Central', cuit: '30-70000001-5', telefono: '', email: '', direccion: '', rubro: 'Mercadería', notas: '' },
    { id: store.id(), nombre: 'Estación de servicio YPF', cuit: '30-54668997-9', telefono: '', email: '', direccion: '', rubro: 'Combustible', notas: '' },
  );
  for (const [nombre, tipo, unidad, costo, precio, stock] of PRODUCTOS[rubro] || PRODUCTOS.otro) {
    s.productos.push({ id: store.id(), nombre, codigo: '', tipo, categoria: '', unidad, costo, precio, iva: 5, stock, stockMin: tipo === 'producto' ? 5 : 0, activo: true });
  }
  const cat = (n) => s.categoriasGasto.find((c) => c.nombre.toLowerCase().startsWith(n)) || s.categoriasGasto[s.categoriasGasto.length - 1];
  const gasto = (d, c, descripcion, monto, medioPago = 'Efectivo') => {
    const k = cat(c);
    s.gastos.push({ id: store.id(), fecha: dia(d), categoriaId: k.id, categoria: k.nombre, descripcion, monto, medioPago, comprobante: '' });
  };
  gasto(20, 'luz', 'Factura de luz', 38000, 'Transferencia');
  gasto(12, 'nafta', 'Carga de nafta', 45000, 'Tarjeta de débito');
  gasto(9, 'limpieza', 'Artículos de limpieza', 12500);
  gasto(5, 'impresi', 'Resma y tóner', 21000, 'Mercado Pago');
  gasto(3, 'transporte', 'Envío a cliente', 8000);
  const luz = cat('luz');
  s.gastosFijos.push({ id: store.id(), categoriaId: luz.id, categoria: luz.nombre, descripcion: 'Luz (estimado)', monto: 38000, medioPago: 'Transferencia', dia: 10 });
  s.movimientos.push({ id: store.id(), fecha: dia(25), tipo: 'ingreso', concepto: 'Saldo inicial de caja', monto: 150000, medioPago: 'Efectivo' });
}

module.exports = { cargar };
