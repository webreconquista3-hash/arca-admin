# Facturar de verdad con tu CUIT

Todo se hace desde la app: **Configuración → Conectar con ARCA para facturar de verdad**. No hace falta terminal, OpenSSL ni archivos `.env`.

Necesitás tu **clave fiscal nivel 3** y entrar a https://auth.afip.gob.ar con tu CUIT.

## Paso 1 — En la app: generá el pedido

Poné tu CUIT, un nombre para el certificado (alias, sin espacios, ej. `minegocio`) y el número de punto de venta que vas a usar. Tocá **Generar pedido**: se descarga un archivo `.csr`.

> La clave privada queda guardada en la app (carpeta de datos). Nunca sale de ahí.

## Paso 2 — En ARCA (con tu clave fiscal)

1. **Administración de Certificados Digitales** (si no aparece, adherilo en *Administrador de Relaciones → Adherir servicio → ARCA → Servicios interactivos*).
   - *Agregar alias* → escribí el mismo alias → *Seleccionar archivo*: el `.csr` → *Agregar alias*.
   - Tocá *Ver* en ese alias y **descargá el certificado** (`.crt`).
2. **Administrador de Relaciones de Clave Fiscal** → *Nueva relación* → *Buscar* → **ARCA → WebServices → Facturación Electrónica** → en *Representante* elegí tu certificado (el alias) → *Confirmar*.
3. **Administración de puntos de venta y domicilios** → *A/B/M de puntos de venta* → *Agregar*:
   - Monotributo: sistema **Factura Electrónica - Monotributo - Web Services**.
   - Responsable Inscripto: **RECE para aplicativo y web services**.
   - Usá un número que no tengas (ej. 2) y que coincida con el de la app. El punto de venta de "Factura en línea" **no sirve** para esto.

## Paso 3 — En la app: subí el certificado

Tocá **Subir certificado (.crt)** y elegí el archivo que descargaste. La app verifica que coincida con tu pedido y con tu CUIT, y se conecta con ARCA. Si dice **Conectado · Producción**, ya facturás de verdad.

Cada factura real pide confirmación antes de enviarse.

## Si algo falla

| Mensaje | Qué hacer |
|---|---|
| "no autorizado" / "computador no autorizado" | Falta el paso 2.2 (relación con Facturación Electrónica). |
| "punto de venta" | Revisá el paso 2.3 y tocá **Cambiar punto de venta** en la app. |
| "Ese certificado no corresponde al último pedido" | Subiste un `.crt` de otro pedido. Volvé a generar el pedido y repetí el paso 2.1. |
| "Certificado bloqueado" / de otro ambiente | El certificado no es de producción. Generalo desde *Administración de Certificados Digitales* (no desde WSASS, que es de pruebas). |

## Importante

- El certificado dura 2 años. Para renovarlo: **Configuración → Renovar certificado** y repetís los 3 pasos.
- **Descargá el respaldo** (Configuración → Respaldo): incluye tus datos, el certificado y la clave. Guardalo en un lugar seguro y no lo compartas.
- Las ventas **sin factura** no se informan a ARCA: son comprobantes internos que igual suman a caja y reportes. Tus obligaciones fiscales son tuyas.
