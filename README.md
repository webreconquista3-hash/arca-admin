# ARCA Admin

Sistema administrativo completo: clientes, proveedores, productos con costo, facturas electrónicas en ARCA, compras, caja, balance, ganancias y reportes de ventas/compras. Funciona sin certificados (modo demo) y también con certificados reales de homologación.

**Alumnos: abrí [PASOS-PARA-IA.md](PASOS-PARA-IA.md). No escribas comandos: copiá y pegá el texto en tu IA y ella hace todo.**

## En tu computadora (3 pasos)

1. Instalá **Node.js 20 o más** (https://nodejs.org).
2. Abrí una terminal en esta carpeta y ejecutá:
   ```
   npm install
   npm start
   ```
3. Entrá a **http://localhost:3000**

Listo. Ya podés cargar clientes y proveedores, registrar productos con costo y precio, emitir facturas con CAE, registrar compras y movimientos de caja, y ver balance, ganancias y reportes.

## Facturar con mi ARCA

Abrí [PASOS-MI-ARCA.md](PASOS-MI-ARCA.md): explica qué hacer en WSASS y qué texto pegarle a tu IA para que genere el CSR, configure `.env` y emita una prueba en homologación.

## Subirlo a Hostinger

1. Subí esta carpeta a un repo de **GitHub**.
2. En hPanel: **Add Website → Node.js Web App**.
3. Elegí **Deploy from GitHub** y conectá el repo. Detecta solo `npm install` y `npm start`.
4. En **Domain** poné tu dominio (gratis el primer año).
5. En **Environment variables** cargá `DEMO`, `CUIT`, `PUNTO_VENTA`, `PRODUCTION` y, para facturar de verdad, `CERT` y `KEY` (contenido PEM en una sola línea con `\n`).
6. Listo: tu app en vivo.

> Los datos se guardan en `data/state.json` del servidor. Descargá copias de seguridad seguido: un redeploy puede borrarlos.
> La app no tiene usuario y contraseña: cualquiera con la URL puede entrar.

## Estructura

```
server.js          servidor, API, métricas y reportes
lib/config.js      configuración (.env)
lib/store.js       datos guardados en data/state.json
lib/arca.js        emisión de comprobantes (demo o real) y cálculo de costos
public/            interfaz web (resumen, clientes, proveedores, productos,
                   facturas, compras, caja, reportes y ajustes)
```

## Qué calcula

- **Ventas**: total de facturas emitidas.
- **Compras**: total de compras registradas.
- **Costo de ventas**: suma del costo de los ítems facturados.
- **Ganancia bruta**: ventas − costo de ventas.
- **Ganancia neta**: ganancia bruta − gastos de caja.
- **Balance**: ventas − compras − gastos.
- **Reportes**: ventas por cliente y por producto, compras por proveedor y por producto, y ventas vs compras por mes.
