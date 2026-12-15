const path = require('path');
const config = require('./config');

const TIPOS = { 'Factura A': 1, 'Factura B': 6, 'Factura C': 11 };
const IVA_TASA = { 3: 0, 4: 0.105, 5: 0.21, 6: 0.27 };
const CONDICION_IVA = {
  'IVA Responsable Inscripto': 1,
  'IVA Sujeto Exento': 4,
  'Consumidor Final': 5,
  'Responsable Monotributo': 6,
  'Monotributista Social': 13,
};

function condicionReceptor(cliente) {
  const texto = String(cliente?.condicionIva || cliente?.iva || '');
  if (CONDICION_IVA[texto]) return CONDICION_IVA[texto];
  if (/inscripto/i.test(texto)) return 1;
  if (/monotribut/i.test(texto)) return 6;
  if (/exento/i.test(texto)) return 4;
  return 5;
}

function documentoReceptor(cliente) {
  const nro = String(cliente?.cuit || '').replace(/\D/g, '');
  if (nro.length === 11) return { DocTipo: 80, DocNro: Number(nro) }; // CUIT
  if (nro.length >= 7 && nro.length <= 8) return { DocTipo: 96, DocNro: Number(nro) }; // DNI
  return { DocTipo: 99, DocNro: 0 }; // Consumidor final sin identificar
}

const r2 = (n) => Math.round(n * 100) / 100;

function calcular(factura) {
  // Solo la Factura A y B discriminan IVA (la C, la venta sin factura y el presupuesto no).
  const esC = !['Factura A', 'Factura B'].includes(factura.tipo);
  let neto = 0;
  let iva = 0;
  const detalle = factura.items.map((it) => {
    const cantidad = Number(it.cantidad) || 0;
    const precio = Number(it.precio) || 0;
    const base = r2(cantidad * precio);
    const imp = esC ? 0 : r2(base * (IVA_TASA[it.iva] ?? 0.21));
    neto += base;
    iva += imp;
    return { ...it, cantidad, precio, base, imp };
  });
  neto = r2(neto);
  iva = r2(iva);
  const costo = r2(detalle.reduce((s, d) => s + (Number(d.costo) || 0) * d.cantidad, 0));
  return { ...factura, detalle, neto, iva, costo, total: r2(neto + iva) };
}

function fechaHoy() {
  // Fecha local de Argentina, también en servidores con hora UTC (Hostinger).
  const iso = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  return { fecha: iso, cbteFch: iso.replace(/-/g, '') };
}

function caeDemo() {
  return String(Math.floor(10000000000000 + Math.random() * 89999999999999));
}

function cliente() {
  if (!config.cert || !config.key) throw new Error('Falta CERT o KEY en la configuración (.env o variables de Hostinger)');
  const { Arca } = require('@arcasdk/core');
  return new Arca({
    cuit: Number(config.cuit),
    cert: config.cert,
    key: config.key,
    production: config.production,
    ticketPath: path.join(config.dataDir, 'tickets'),
  });
}

async function emitir(factura, store) {
  if (!factura?.items?.length) throw new Error('La factura no tiene ítems');
  if (!TIPOS[factura.tipo]) throw new Error(`Tipo de comprobante inválido: ${factura.tipo}`);
  const f = calcular(factura);
  if (f.total <= 0) throw new Error('El total debe ser mayor a cero');
  const { cbteFch, fecha } = fechaHoy();
  const receptor = documentoReceptor(f.cliente);
  if (f.tipo === 'Factura A' && receptor.DocTipo !== 80) throw new Error('La Factura A requiere un cliente con CUIT');
  const key = String(TIPOS[f.tipo]);

  if (config.demo) {
    const numero = (store.get().ultimos[key] || 0) + 1;
    store.get().ultimos[key] = numero;
    await new Promise((r) => setTimeout(r, 600));
    const vto = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    return { ...f, numero, fecha, cae: caeDemo(), vencimiento: vto, demo: true, ptoVta: config.puntoVenta, receptor };
  }

  const arca = cliente();
  const esC = f.tipo === 'Factura C';
  // Concepto: 1 productos, 2 servicios, 3 ambos (servicios exigen período y vencimiento de pago).
  const tipos = new Set(f.detalle.map((d) => (d.tipo === 'servicio' ? 'servicio' : 'producto')));
  const concepto = tipos.size === 2 ? 3 : tipos.has('servicio') ? 2 : 1;
  const dto = {
    CantReg: 1,
    PtoVta: config.puntoVenta,
    CbteTipo: TIPOS[f.tipo],
    Concepto: concepto,
    ...receptor,
    CbteFch: cbteFch,
    ...(concepto > 1 ? { FchServDesde: cbteFch, FchServHasta: cbteFch, FchVtoPago: cbteFch } : {}),
    ImpTotal: f.total,
    ImpTotConc: 0,
    ImpNeto: f.neto,
    ImpOpEx: 0,
    ImpIVA: f.iva,
    ImpTrib: 0,
    MonId: 'PES',
    MonCotiz: 1,
    CondicionIVAReceptorId: condicionReceptor(f.cliente),
    Iva: esC ? undefined : Object.values(f.detalle.reduce((g, d) => {
      const id = Number(d.iva) || 5;
      g[id] = g[id] || { Id: id, BaseImp: 0, Importe: 0 };
      g[id].BaseImp += d.base;
      g[id].Importe += d.imp;
      return g;
    }, {})).map((g) => ({ Id: g.Id, BaseImp: r2(g.BaseImp), Importe: r2(g.Importe) })),
  };

  const r = await arca.electronicBillingService.createNextVoucher(dto);
  const det = r.response?.FeDetResp?.FECAEDetResponse?.[0] || {};
  if (!r.cae) {
    const obs = JSON.stringify(det.Observaciones || r.response?.Errors || '');
    throw new Error(`ARCA no autorizó el comprobante. ${obs}`);
  }
  const numero = det.CbteDesde || '';
  if (numero) store.get().ultimos[key] = numero;
  const vto = String(r.caeFchVto || '');
  return {
    ...f, numero, fecha, cae: r.cae, demo: false, ptoVta: config.puntoVenta, receptor,
    vencimiento: /^\d{8}$/.test(vto) ? `${vto.slice(0, 4)}-${vto.slice(4, 6)}-${vto.slice(6)}` : vto,
  };
}

// Consulta de solo lectura: verifica certificado y punto de venta sin emitir nada.
async function estado() {
  if (config.demo) return { ok: true, demo: true, mensaje: 'Modo demostración: las facturas no se envían a ARCA' };
  const pv = await cliente().electronicBillingService.getSalesPoints();
  const puntos = [].concat(pv?.resultGet?.ptoVenta || []);
  const habilitado = puntos.find((p) => Number(p.nro) === config.puntoVenta && p.bloqueado !== 'S');
  return {
    ok: Boolean(habilitado),
    demo: false,
    produccion: config.production,
    mensaje: habilitado
      ? `Conectado a ARCA (${config.production ? 'producción' : 'homologación'}). Punto de venta ${config.puntoVenta}: ${habilitado.emisionTipo}`
      : `El punto de venta ${config.puntoVenta} no está habilitado para web services`,
  };
}

module.exports = {emitir, calcular, estado, TIPOS, documentoReceptor, fechaHoy };
