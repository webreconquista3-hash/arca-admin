# Gestión + Facturación ARCA

Sistema de gestión para cualquier negocio, con factura electrónica de ARCA. Al abrirlo por primera vez elegís tu rubro (comercio, servicios, gastronomía, transporte, oficios u otro) y se adapta solo.

**Alumnos: abrí [PASOS-PARA-IA.md](PASOS-PARA-IA.md). No escribas comandos: copiá y pegá el texto en tu IA y ella hace todo.**

## Qué tiene

- **Ventas:** factura electrónica A, B o C con CAE y QR de ARCA, o **venta sin factura** (comprobante interno). Las dos suman a caja, stock y reportes. Venta en cuenta corriente (fiado).
- **Presupuestos:** se imprimen o mandan por mail y, cuando el cliente acepta, se convierten en venta con un clic.
- **Comprobantes:** A4 para imprimir o PDF, y **ticket para impresora térmica** (80 o 58 mm).
- **Envío por mail (opcional):** la factura en PDF le llega al cliente automáticamente, con el correo de tu dominio de Hostinger o Gmail.
- **Clientes:** datos, condición frente al IVA, saldo y registro de cobros.
- **Productos y stock:** productos y servicios, costo, precio y margen. El stock se descuenta al vender, se suma al comprar, tiene ajustes y avisa cuando queda poco.
- **Importar desde Excel:** productos y clientes desde .xlsx o CSV (también la lista de precios del proveedor, con margen de ganancia), vista previa antes de guardar, y aumento masivo de precios por porcentaje.
- **Tienda online con carrito (opcional):** tu catálogo con fotos, precios y stock del sistema, en tu dominio. El cliente elige retiro o envío y forma de pago, y el pedido entra a **Pedidos web** (con aviso). Con un clic se convierte en venta, con o sin factura. Al activarla, el sistema pasa a `tudominio.com/admin`.
- **Compras y proveedores:** actualizan stock y costo, con deuda con proveedores y registro de pagos.
- **Gastos por categoría:** luz, nafta, transporte, limpieza, impresión, alquiler, sueldos… (editables). Los gastos fijos mensuales se cargan con un clic.
- **Caja, bancos y billeteras:** saldo por cada cuenta (efectivo, banco, Mercado Pago, Ualá, Naranja X, Cuenta DNI… las que agregues), con aportes, retiros y transferencias entre cuentas.
- **Reportes:** estado de resultados por período, gastos por categoría, lo más vendido, mejores clientes y exportación a Excel (CSV).
- **Usuarios:** login con contraseña, roles de administrador y empleado, y respaldo descargable y restaurable.

## En tu computadora

1. Instalá **Node.js 20 o más** (https://nodejs.org).
2. En esta carpeta ejecutá `npm install` y después `npm start`.
3. Entrá a **http://localhost:3000** (si está ocupado, usa el siguiente puerto libre y lo muestra en pantalla).

Sin certificados funciona en **modo demo**: las facturas no se envían a ARCA y podés cargar datos de ejemplo.

## Facturar con mi ARCA

Desde la app: **Configuración → Conectar con ARCA**. Generás el pedido, lo subís a ARCA con tu clave fiscal y subís el certificado. Paso a paso en [PASOS-MI-ARCA.md](PASOS-MI-ARCA.md).

## Subirlo a Hostinger

1. Subí esta carpeta a un repo de **GitHub** (nunca subas `.env` ni `certs/`; ya están en `.gitignore`).
2. En hPanel: **Add Website → Node.js Web App → Deploy from GitHub**. Detecta solo `npm install` y `npm start`.
3. No hace falta cargar variables. Recomendado: `DATA_DIR` con una carpeta fuera del proyecto, para que un redeploy no borre tus datos ni tu certificado.
4. Entrá a tu dominio **enseguida** y completá el asistente: el primero que lo completa queda como administrador.
5. Conectá ARCA desde **Configuración** y, si querés, el envío por mail con tu correo de Hostinger (`smtp.hostinger.com`, puerto 465).
6. Para vender online: **Configuración → Tienda online → Tienda abierta**, y marcá con 🌐 los productos a publicar (o **Publicar todos**). Desde ahí tu dominio muestra la tienda y el sistema queda en `/admin`.

> Descargá el respaldo seguido desde **Configuración → Respaldo** (incluye el certificado: guardalo en un lugar seguro). Las fotos de productos no van en el respaldo: quedan en la carpeta `fotos` dentro de `DATA_DIR`.

## Estructura

```
server.js          servidor, login y API
lib/config.js      configuración (desde la app o .env)
lib/certificado.js pedido de certificado (CSR) y validación del .crt
lib/comprobante.js factura, ticket y presupuesto en HTML y PDF, con QR
lib/email.js       envío por mail (SMTP)
lib/importar.js    importación de Excel/CSV y planillas modelo
lib/tienda.js      catálogo público, pedidos web y fotos
lib/store.js       datos (data/state.json o DATA_DIR) y presets por rubro
lib/arca.js        emisión en ARCA (demo o real) y consulta de estado
lib/ejemplo.js     datos de ejemplo para modo demo
scripts/           generar-csr.js (pedido de certificado sin openssl)
public/            interfaz web
```
