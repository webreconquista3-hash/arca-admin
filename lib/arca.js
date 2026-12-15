const path = require('path');
const config = require('./config');

const TIPOS = { 'Factura A': 1, 'Factura B': 6, 'Factura C': 11 };
const IVA_TASA = { 5: 0.21, 4: 0.105, 6: 0.27 };
const CONDICION_IVA = {
  'IVA Responsable Inscripto': 1,
  'IVA Responsable No Inscripto': 2,
  'IVA Exento': 3,
  'IVA No Responsable': 4,
  'IVA Consumidor Final': 5,
  'Monotributo': 6,
  'Sujeto Exento': 7,
};

function condicionReceptor(cliente) {
  const texto = String(cliente?.iva || '');
  const exacta = CONDICION_IVA[texto];
  if (exacta) return exacta;
  if (/consumidor final/i.test(texto)) return 5;
  if (/monotributo/i.test(texto)) return 6;
  if (/exento/i.test(texto)) return 3;
  return 1;
}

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
  const costo = Math.round(detalle.reduce((s, d) => s + (Number(d.costo) || 0) * d.cantidad, 0) * 100) / 100;
  const esC = factura.tipo === 'Factura C';
  return {
    ...factura,
    detalle,
    neto,
    iva: esC ? 0 : iva,
    costo,
    total: esC ? neto : Math.round((neto + iva) * 100) / 100,
  };
}

function fechaHoy() {
  // Fecha local de Argentina, también en servidores con hora UTC (Hostinger).
  const ar = new Date(Date.now() - 3 * 3600000);
  const iso = ar.toISOString().slice(0, 10);
  return { fecha: iso, cbteFch: iso.replace(/-/g, '') };
}

function siguienteNumeroDemo(factura, store) {
  if (!TIPOS[factura.tipo]) throw new Error(`Tipo de comprobante inválido: ${factura.tipo}`);
  const key = String(TIPOS[factura.tipo]);
  const numero = (store.get().ultimos[key] || 0) + 1;
  store.get().ultimos[key] = numero;
  return numero;
}

function documentoReceptor(cliente) {
  const nro = String(cliente?.cuit || '').replace(/\D/g, '');
  if (nro.length === 11) return { DocTipo: 80, DocNro: Number(nro) }; // CUIT
  if (nro.length >= 7 && nro.length <= 8) return { DocTipo: 96, DocNro: Number(nro) }; // DNI
  return { DocTipo: 99, DocNro: 0 }; // Consumidor final sin identificar
}

function caeDemo() {
  return String(Math.floor(10000000000000 + Math.random() * 89999999999999));
}

async function emitir(factura, store) {
  if (!factura?.items?.length) throw new Error('La factura no tiene ítems');
  const f = calcular(factura);
  const { cbteFch, fecha } = fechaHoy();

  if (config.demo) {
    const numero = siguienteNumeroDemo(factura, store);
    await new Promise((r) => setTimeout(r, 900));
    const vto = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    return { ...f, numero, fecha, cae: caeDemo(), vencimiento: vto, demo: true };
  }

  if (!config.cert || !config.key) throw new Error('Falta CERT o KEY en la configuración (.env o variables de Hostinger)');
  if (!TIPOS[f.tipo]) throw new Error(`Tipo de comprobante inválido: ${f.tipo}`);

  const { Arca } = require('@arcasdk/core');
  const arca = new Arca({
    cuit: Number(config.cuit),
    cert: config.cert,
    key: config.key,
    production: config.production,
    ticketPath: path.resolve(__dirname, '..', 'data', 'tickets'),
  });

  const esC = f.tipo === 'Factura C';
  const dto = {
    CantReg: 1,
    PtoVta: config.puntoVenta,
    CbteTipo: TIPOS[f.tipo],
    Concepto: 1,
    ...documentoReceptor(f.cliente),
    CbteFch: cbteFch,
    ImpTotal: f.total,
    ImpTotConc: 0,
    ImpNeto: f.neto,
    ImpOpEx: 0,
    ImpIVA: f.iva,
    ImpTrib: 0,
    MonId: 'PES',
    MonCotiz: 1,
    CondicionIVAReceptorId: condicionReceptor(f.cliente),
    Iva: esC ? undefined : Object.values(f.detalle.filter((d) => d.imp > 0).reduce((g, d) => {
      g[d.iva] = g[d.iva] || { Id: Number(d.iva), BaseImp: 0, Importe: 0 };
      g[d.iva].BaseImp += d.base;
      g[d.iva].Importe += d.imp;
      return g;
    }, {})).map((g) => ({ Id: g.Id, BaseImp: Math.round(g.BaseImp * 100) / 100, Importe: Math.round(g.Importe * 100) / 100 })),
  };

  const r = await arca.electronicBillingService.createNextVoucher(dto);
  const det = r.response?.FeDetResp?.FECAEDetResponse?.[0] || {};
  if (!r.cae) {
    const obs = JSON.stringify(det.Observaciones || r.response?.Errors || '');
    throw new Error(`ARCA no autorizó el comprobante. ${obs}`);
  }
  const numero = det.CbteDesde || '';
  if (numero) store.get().ultimos[String(TIPOS[f.tipo])] = numero;
  return { ...f, numero, fecha, cae: r.cae, vencimiento: r.caeFchVto || '', demo: false };
}

module.exports = { emitir, calcular, TIPOS };
