# Facturar con mi ARCA

Hay dos partes: lo que solo podés hacer vos en la web de ARCA, y lo que le delegás a tu IA.

## Parte 1: lo que hacés vos

1. Entrá a https://www.afip.gob.ar/wsass/ con tu **CUIT** y **clave fiscal nivel 2 o más** (necesitás el token o la app de ARCA).
2. Elegí **Solicitar certificado** y seleccioná el servicio **WSFE – Facturación Electrónica**.
3. Pedí primero el certificado de **homologación** (para probar). Después pedirás el de **producción**.
4. Cuando WSASS te pida el **CSR**, pedíselo a tu IA (prompt de abajo), pegalo en la web y descargá el archivo `.crt`.
5. En ARCA confirmá que tengás habilitado un **punto de venta** para emitir.

## Parte 2: lo que le pegás a tu IA

Con el `.crt` descargado dentro de la carpeta del proyecto, copiá y pegá esto:

---

Actuá como mi asistente. En la carpeta está el proyecto ARCA Admin. Hacé todo vos, sin pedirme comandos:

1. Generá una clave privada y un CSR con openssl (RSA 2048) para mi CUIT `<TU_CUIT>`. Mostrame el CSR para pegarlo en WSASS.
2. Cuando te pase el certificado `.crt`, copiá `.env.example` a `.env` y completá:
   - `DEMO=false`
   - `CUIT=<TU_CUIT>`
   - `CERT=` el contenido PEM del certificado
   - `KEY=` el contenido PEM de la clave privada
   - `PRODUCTION=false`
   - `PUNTO_VENTA=<TU_PUNTO_DE_VENTA>`
3. Arrancá el servidor y emití una factura de prueba en **homologación**. Mostrame el CAE y cualquier error que devuelva ARCA.
4. Si funciona, explicame en palabras simples cómo pasar a producción.

No subas el archivo `.env` a GitHub (ya está en `.gitignore`).

---

## Pasar a producción

Cuando la prueba en homologación salga bien, repetí el trámite en WSASS pidiendo el certificado de **producción** y decile a tu IA:

---

Cambiá `PRODUCTION=true` en `.env`, reiniciá el servidor y verificá que la app siga emitiendo. No subas `.env` a GitHub.

---

Si vas a publicar en Hostinger, cargá `DEMO`, `CUIT`, `CERT`, `KEY`, `PRODUCTION` y `PUNTO_VENTA` como **variables de entorno en hPanel**, no dentro del repo.
