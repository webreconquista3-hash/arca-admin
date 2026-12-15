# Para alumnos: no escribas comandos

Descargá el repo (botón verde **Code → Download ZIP**, y descomprimilo) y abrí esa carpeta con tu IA (Claude Code, Codex, Gemini CLI, Cursor, etc.). Copiá y pegá exactamente este texto:

---

Actuá como mi asistente técnico. En la carpeta actual hay un proyecto Node.js llamado ARCA Admin. Hacé todo vos, sin pedirme que escriba comandos ni que entienda terminal:

1. Verificá si Node.js 20 o más está instalado (`node -v`). Si no está, instalalo (en Windows con `winget install OpenJS.NodeJS.LTS`, en Mac con `brew install node`) o, si no podés, decime exactamente qué botón tocar en https://nodejs.org.
2. Ejecutá `npm install`.
3. Arrancá el servidor con `npm start` en segundo plano. Fijate en la dirección que imprime (normalmente http://localhost:3000; si ese puerto está ocupado usa el siguiente libre).
4. Comprobá que responda la ruta `/api/sesion` en esa dirección.
5. Abrí la dirección en el navegador. La primera vez aparece un asistente de 3 pasos (nombre del negocio, rubro y usuario/contraseña): decime que lo complete yo, o completalo vos con datos de prueba si te lo pido, marcando "Cargar datos de ejemplo".
6. Si lo completaste vos, hacé una venta de prueba desde "Nueva venta" y mostrame el CAE (en modo demo no tiene valor fiscal).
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
3. No hacen falta variables de entorno. Solo recomendame cargar `DATA_DIR` con una carpeta fuera del proyecto (ej. `/home/MI_USUARIO/datos-gestion`) para que un redeploy no borre mis datos ni mi certificado. No cargues `DEMO`, `CERT` ni `KEY`: ARCA se conecta desde la app.
4. Cuando termine el deploy, revisá que la URL responda en `/api/sesion` y decime que entre enseguida a completar el asistente.
5. Después decime que vaya a **Configuración → Conectar con ARCA** y siga los 3 pasos de la pantalla (y, si quiero, que configure el mail con mi correo de Hostinger).
6. Si quiero tienda online: **Configuración → Tienda online → Tienda abierta** y publicar productos con 🌐. Avisame que desde ese momento mi dominio muestra la tienda y el sistema se abre en `mi-dominio.com/admin` (que lo guarde en favoritos). Las fotos se guardan en `DATA_DIR/fotos`, por eso `DATA_DIR` es importante.

Las contraseñas y el login de GitHub/Hostinger los pongo yo.

---
