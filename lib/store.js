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
  productos: [
    { id: 1, nombre: 'Consultoría IT', precio: 150000, iva: 5 },
    { id: 2, nombre: 'Licencia de software', precio: 80000, iva: 5 },
    { id: 3, nombre: 'Mantenimiento mensual', precio: 45000, iva: 4 },
  ],
  facturas: [
    { id: 1, numero: 1, tipo: 'Factura A', cliente: 'Distribuidora Norte S.A.', total: 181500, cae: '48210937654012', vencimiento: '2026-12-28', fecha: '2026-12-10', demo: true },
    { id: 2, numero: 2, tipo: 'Factura B', cliente: 'Café Central S.R.L.', total: 54450, cae: '48210937654013', vencimiento: '2026-12-28', fecha: '2026-12-11', demo: true },
    { id: 3, numero: 3, tipo: 'Factura C', cliente: 'Estudio Design', total: 45000, cae: '48210937654014', vencimiento: '2026-12-28', fecha: '2026-12-12', demo: true },
  ],
  ultimos: { 1: 3, 6: 2, 11: 1 },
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
