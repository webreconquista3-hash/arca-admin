# Gestión + Facturación ARCA

Sistema de gestión para cualquier negocio, con factura electrónica de ARCA. Al abrirlo por primera vez elegís tu rubro (comercio, servicios, gastronomía, transporte, oficios u otro) y se adapta solo.

**Alumnos: abrí [PASOS-PARA-IA.md](PASOS-PARA-IA.md). No escribas comandos: copiá y pegá el texto en tu IA y ella hace todo.**

## Qué tiene

- **Ventas:** factura electrónica A, B o C con CAE, comprobante imprimible con QR de ARCA, medios de pago y venta en cuenta corriente (fiado).
- **Clientes:** datos, condición frente al IVA, saldo y registro de cobros.
- **Productos y stock:** productos y servicios, costo, precio y margen. El stock se descuenta al vender, se suma al comprar, tiene ajustes y avisa cuando queda poco.
- **Compras y proveedores:** actualizan stock y costo, con deuda con proveedores y registro de pagos.
- **Gastos por categoría:** luz, nafta, transporte, limpieza, impresión, alquiler, sueldos… (editables). Los gastos fijos mensuales se cargan con un clic.
- **Caja y bancos:** saldo por medio de pago (efectivo, transferencia, Mercado Pago, tarjetas), con aportes y retiros.
- **Reportes:** estado de resultados por período, gastos por categoría, lo más vendido, mejores clientes y exportación a Excel (CSV).
- **Usuarios:** login con contraseña, roles de administrador y empleado, y respaldo descargable y restaurable.

## En tu computadora

1. Instalá **Node.js 20 o más** (https://nodejs.org).
2. En esta carpeta ejecutá `npm install` y después `npm start`.
3. Entrá a **http://localhost:3000** (si está ocupado, usa el siguiente puerto libre y lo muestra en pantalla).

Sin certificados funciona en **modo demo**: las facturas no se envían a ARCA y podés cargar datos de ejemplo.

## Facturar con mi ARCA

Abrí [PASOS-MI-ARCA.md](PASOS-MI-ARCA.md).

## Subirlo a Hostinger

1. Subí esta carpeta a un repo de **GitHub** (nunca subas `.env` ni `certs/`; ya están en `.gitignore`).
2. En hPanel: **Add Website → Node.js Web App → Deploy from GitHub**. Detecta solo `npm install` y `npm start`.
3. En **Environment variables** cargá `DEMO`, `CUIT`, `PUNTO_VENTA`, `PRODUCTION` y, para facturar de verdad, `CERT` y `KEY` (contenido PEM en una sola línea con `\n`).
4. Opcional: `DATA_DIR` con una carpeta fuera del proyecto, para que los datos no se pierdan al redeployar.
5. Entrá a tu dominio **enseguida** y completá el asistente: el primero que lo completa queda como administrador.

> Descargá el respaldo seguido desde **Configuración → Respaldo**.

## Estructura

```
server.js          servidor, login, API, exportación y comprobante con QR
lib/config.js      configuración (.env)
lib/store.js       datos (data/state.json o DATA_DIR) y presets por rubro
lib/arca.js        emisión en ARCA (demo o real) y consulta de estado
lib/ejemplo.js     datos de ejemplo para modo demo
scripts/           generar-csr.js (pedido de certificado sin openssl)
public/            interfaz web
```
