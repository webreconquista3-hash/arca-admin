const config = require('./config');

const TIPOS = { 'Factura A': 1, 'Factura B': 6, 'Factura C': 11 };
const IVA_TASA = { 5: 0.21, 4: 0.105, 6: 0.27 };

function calcular(factura) {
  let neto = 0;
  let iva = 0;
  const detalle = factura.items.map((it) => {
    const base = it.cantidad * it.precio;
    const tasa = IVA_TASA[it.iva] ?? 0;
    const imp = Math.round(base * tasa * 100) / 100;
    neto += base;
    iva += imp;
    return { ...it, base, imp };
  });
  neto = Math.round(neto * 100) / 100;
  iva = Math.round(iva * 100) / 100;
  const esC = factura.tipo === 'Factura C';
  return {
    ...factura,
    detalle,
    neto,
    iva: esC ? 0 : iva,
    total: esC ? neto : Math.round((neto + iva) * 100) / 100,
  };
}

function numeroYFecha(factura, store) {
  const tipo = TIPOS[factura.tipo];
  const key = String(tipo);
  const ultimo = store.get().ultimos[key] || 0;
  const numero = ultimo + 1;
  store.get().ultimos[key] = numero;
  const fecha = new Date();
  return {
    numero,
    cbteFch: `${fecha.getFullYear()}${String(fecha.getMonth() + 1).padStart(2, '0')}${String(fecha.getDate()).padStart(2, '0')}`,
    fecha: fecha.toISOString().slice(0, 10),
  };
}

function caeDemo() {
  return String(Math.floor(10000000000000 + Math.random() * 89999999999999));
}

async function emitir(factura, store) {
  const f = calcular(factura);
  const { numero, cbteFch, fecha } = numeroYFecha(factura, store);

  if (config.demo) {
    await new Promise((r) => setTimeout(r, 900));
    const vto = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    return { ...f, numero, fecha, cae: caeDemo(), vencimiento: vto, demo: true };
  }

  const { Arca } = require('@arcasdk/core');
  const arca = new Arca({
    cuit: config.cuit,
    cert: config.cert,
    key: config.key,
    production: config.production,
  });

  const esC = f.tipo === 'Factura C';
  const dto = {
    CantReg: 1,
    PtoVta: config.puntoVenta,
    CbteTipo: TIPOS[f.tipo],
    Concepto: 1,
    DocTipo: 80,
    DocNro: Number(String(f.cliente.cuit).replace(/\D/g, '')),
    CbteFch: cbteFch,
    ImpTotal: f.total,
    ImpTotConc: 0,
    ImpNeto: f.neto,
    ImpOpEx: 0,
    ImpIVA: f.iva,
    ImpTrib: 0,
    MonId: 'PES',
    MonCotiz: 1,
    CondicionIVAReceptorId: 1,
    Iva: esC ? undefined : f.detalle.filter((d) => d.imp > 0).map((d) => ({ Id: 5, BaseImp: d.base, Importe: d.imp })),
  };

  const r = await arca.electronicBillingService.createNextVoucher(dto);
  if (!r.cae) throw new Error('ARCA no autorizó el comprobante. Revisá los datos.');
  return { ...f, numero, fecha, cae: r.cae, vencimiento: r.caeFchVto || '', demo: false };
}

module.exports = { emitir, calcular, TIPOS };
