# Para alumnos: no escribas comandos

Descargá el repo (botón verde **Code → Download ZIP**, y descomprimilo) y abrí esa carpeta con tu IA (Claude Code, Codex, Gemini CLI, Cursor, etc.). Copiá y pegá exactamente este texto:

---

Actuá como mi asistente técnico. En la carpeta actual hay un proyecto Node.js llamado ARCA Admin. Hacé todo vos, sin pedirme que escriba comandos ni que entienda terminal:

1. Verificá si Node.js 20 o más está instalado (`node -v`). Si no está, instalalo (en Windows con `winget install OpenJS.NodeJS.LTS`, en Mac con `brew install node`) o, si no podés, decime exactamente qué botón tocar en https://nodejs.org.
2. Ejecutá `npm install`.
3. Arrancá el servidor con `npm start` en segundo plano. Fijate en la dirección que imprime (normalmente http://localhost:3000; si ese puerto está ocupado usa el siguiente libre).
4. Comprobá que responda la ruta `/api/estado` en esa dirección.
5. Emití una factura de prueba en modo demo con un POST a `/api/facturas` con este cuerpo JSON y mostrame el CAE que devolvió:
   `{"tipo":"Factura A","cliente":{"nombre":"Cliente Prueba","cuit":"30-12345678-9","iva":"IVA Responsable Inscripto"},"items":[{"nombre":"Servicio","cantidad":1,"precio":1000,"costo":600,"iva":5}]}`
6. Abrí la dirección en el navegador para que yo pueda verla.
7. Contame con palabras simples qué hiciste y qué puedo probar yo ahora.

No cambies el código salvo que haya un error. Si algo falla, arreglalo y repetí. Al final decime la dirección web para abrir la app.

---

## Facturar de verdad con tu CUIT

Seguí [PASOS-MI-ARCA.md](PASOS-MI-ARCA.md).

## Publicarlo en Hostinger

Hostinger necesita que el proyecto esté en **tu propio** repo de GitHub. Pegale esto a tu IA:

---

Quiero publicar este proyecto en Hostinger como Node.js Web App. Guiame paso a paso, con palabras simples:

1. Ayudame a crear un repo en mi cuenta de GitHub y subir esta carpeta (verificá antes que `.env` y la carpeta `certs/` NO se suban).
2. Decime qué tocar en hPanel: **Websites → Add Website → Node.js Web App → Deploy from GitHub**, elegir el repo, versión de Node 20 o más, comando de inicio `npm start`.
3. Decime qué variables de entorno cargar en hPanel (`DEMO`, `CUIT`, `PUNTO_VENTA`, `PRODUCTION` y, si facturo de verdad, `CERT` y `KEY` con el contenido PEM en una sola línea usando `\n`). Generame vos ese texto de una línea a partir de mis archivos de `certs/`.
4. Cuando termine el deploy, revisá que la URL responda en `/api/estado`.

Las contraseñas y el login de GitHub/Hostinger los pongo yo.

---
