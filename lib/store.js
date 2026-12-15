const fs = require('fs');
const path = require('path');

const file = path.resolve(__dirname, '..', 'data', 'state.json');
fs.mkdirSync(path.dirname(file), { recursive: true });

const initial = () => ({
  clientes: [
    { id: 1, nombre: 'Distribuidora Norte S.A.', cuit: '30-12345678-9', iva: 'IVA Responsable Inscripto' },
    { id: 2, nombre: 'Café Central S.R.L.', cuit: '20-23456789-1', iva: 'IVA Responsable Inscripto' },
    { id: 3, nombre: 'Estudio Design', cuit: '27-34567890-2', iva: 'Monotributo' },
  ],
  proveedores: [
    { id: 1, nombre: 'Tech Distribution S.A.', cuit: '30-87654321-9' },
    { id: 2, nombre: 'Oficina Plus', cuit: '20-11223344-5' },
    { id: 3, nombre: 'Servicios Generales', cuit: '27-55667788-1' },
  ],
  productos: [
    { id: 1, nombre: 'Consultoría IT', precio: 150000, costo: 90000, iva: 5 },
    { id: 2, nombre: 'Licencia de software', precio: 80000, costo: 50000, iva: 5 },
    { id: 3, nombre: 'Mantenimiento mensual', precio: 45000, costo: 25000, iva: 4 },
  ],
  facturas: [
    { id: 1, numero: 1, tipo: 'Factura A', cliente: 'Distribuidora Norte S.A.', fecha: '2026-12-10', neto: 150000, iva: 31500, total: 181500, cae: '48210937654012', vencimiento: '2026-12-28', demo: true, detalle: [{ nombre: 'Consultoría IT', cantidad: 1, precio: 150000, costo: 90000, base: 150000, imp: 31500 }] },
    { id: 2, numero: 2, tipo: 'Factura A', cliente: 'Café Central S.R.L.', fecha: '2026-12-11', neto: 80000, iva: 16800, total: 96800, cae: '48210937654013', vencimiento: '2026-12-28', demo: true, detalle: [{ nombre: 'Licencia de software', cantidad: 1, precio: 80000, costo: 50000, base: 80000, imp: 16800 }] },
    { id: 3, numero: 3, tipo: 'Factura C', cliente: 'Estudio Design', fecha: '2026-12-12', neto: 45000, iva: 0, total: 45000, cae: '48210937654014', vencimiento: '2026-12-28', demo: true, detalle: [{ nombre: 'Mantenimiento mensual', cantidad: 1, precio: 45000, costo: 25000, base: 45000, imp: 0 }] },
    { id: 4, numero: 4, tipo: 'Factura A', cliente: 'Distribuidora Norte S.A.', fecha: '2026-12-14', neto: 230000, iva: 48300, total: 278300, cae: '48210937654015', vencimiento: '2026-12-29', demo: true, detalle: [{ nombre: 'Consultoría IT', cantidad: 1, precio: 150000, costo: 90000, base: 150000, imp: 31500 }, { nombre: 'Licencia de software', cantidad: 1, precio: 80000, costo: 50000, base: 80000, imp: 16800 }] },
  ],
  compras: [
    { id: 1, proveedor: 'Tech Distribution S.A.', fecha: '2026-12-05', total: 180000, detalle: [{ nombre: 'Licencias', cantidad: 3, costo: 60000, base: 180000 }] },
    { id: 2, proveedor: 'Oficina Plus', fecha: '2026-12-08', total: 45000, detalle: [{ nombre: 'Insumos', cantidad: 1, costo: 45000, base: 45000 }] },
    { id: 3, proveedor: 'Servicios Generales', fecha: '2026-12-13', total: 120000, detalle: [{ nombre: 'Servicios', cantidad: 1, costo: 120000, base: 120000 }] },
  ],
  caja: [
    { id: 1, fecha: '2026-12-01', tipo: 'ingreso', concepto: 'Factura N° 1', monto: 181500, origen: 'venta' },
    { id: 2, fecha: '2026-12-05', tipo: 'egreso', concepto: 'Compra a Tech Distribution', monto: 180000, origen: 'compra' },
    { id: 3, fecha: '2026-12-08', tipo: 'egreso', concepto: 'Compra a Oficina Plus', monto: 45000, origen: 'compra' },
    { id: 4, fecha: '2026-12-11', tipo: 'ingreso', concepto: 'Factura N° 2', monto: 96800, origen: 'venta' },
    { id: 5, fecha: '2026-12-12', tipo: 'ingreso', concepto: 'Factura N° 3', monto: 45000, origen: 'venta' },
    { id: 6, fecha: '2026-12-13', tipo: 'egreso', concepto: 'Alquiler oficina', monto: 85000, origen: 'gasto' },
    { id: 7, fecha: '2026-12-14', tipo: 'egreso', concepto: 'Luz e internet', monto: 22000, origen: 'gasto' },
  ],
  ultimos: { 1: 4, 6: 2, 11: 3 },
});

let state;
try {
  state = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  state = initial();
}

const save = () => fs.writeFileSync(file, JSON.stringify(state, null, 2));

module.exports = {
  get: () => state,
  save,
  reset: () => { state = initial(); save(); },
};
