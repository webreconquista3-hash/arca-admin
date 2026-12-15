# ARCA Admin

Software administrativo que emite facturas en ARCA. Funciona sin certificados (modo demo) y también con certificados reales de homologación.

**Alumnos: abrí [PASOS-PARA-IA.md](PASOS-PARA-IA.md). No escribas comandos: copiá y pegá el texto en tu IA y ella hace todo.**

## En tu computadora (3 pasos)

1. Instalá **Node.js 20 o más** (https://nodejs.org).
2. Abrí una terminal en esta carpeta y ejecutá:
   ```
   npm install
   npm start
   ```
3. Entrá a **http://localhost:3000**

Listo. Ya podés cargar clientes, productos y emitir facturas con CAE.

## Pasar a ARCA de verdad (opcional)

1. Copiá `.env.example` → `.env`.
2. Abrí `.env` y completá:
   ```
   DEMO=false
   CUIT=tu_cuit
   CERT=-----BEGIN CERTIFICATE----- ...
   KEY=-----BEGIN PRIVATE KEY----- ...
   ```
   (Certificado y clave se obtienen en la web de ARCA → WSASS, para homologación.)
3. Volvé a correr `npm start`.

## Subirlo a Hostinger

1. Subí esta carpeta a un repo de **GitHub**.
2. En hPanel: **Add Website → Node.js Web App**.
3. Elegí **Deploy from GitHub** y conectá el repo. Detecta solo `npm install` y `npm start`.
4. En **Domain** poné tu dominio (gratis el primer año).
5. Listo: tu app en vivo, sin watermark y con precio fijo por mes.

## Estructura

```
server.js          servidor y API
lib/config.js      configuración
lib/store.js       datos guardados en data/state.json
lib/arca.js        emisión de comprobantes (demo o real)
public/            interfaz web
```
