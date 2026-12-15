# Facturar con mi ARCA

Hay dos partes: lo que solo podés hacer vos en la web de ARCA, y lo que le delegás a tu IA.

## Parte 1: pedile el CSR a tu IA

Pegale esto (cambiá los datos entre `< >`):

---

En esta carpeta está el proyecto ARCA Admin. Ejecutá `npm run csr -- <TU_CUIT> "<TU RAZÓN SOCIAL>"` y mostrame el texto del CSR completo (desde `-----BEGIN CERTIFICATE REQUEST-----` hasta `-----END CERTIFICATE REQUEST-----`) para pegarlo en ARCA. No borres ni compartas `certs/clave.key`.

---

## Parte 2: lo que hacés vos en ARCA

1. Entrá a ARCA con tu **CUIT** y **clave fiscal nivel 3**.
2. **Homologación (pruebas):** adherí el servicio **WSASS – Autogestión Certificados Homologación** (en "Administrador de Relaciones de Clave Fiscal" si no lo ves). Entrá a WSASS → **Nuevo certificado**, poné un nombre (ej. `arcaadmin`), pegá el CSR y guardá. Copiá el certificado que te muestra y guardalo como `certs/certificado.crt` dentro de la carpeta del proyecto (o pasáselo a tu IA para que lo guarde).
3. En WSASS → **Crear autorización a servicio**: elegí tu certificado y el servicio **wsfe – Facturación Electrónica**.
4. En homologación el punto de venta puede ser cualquiera (ej. `1`).

## Parte 3: probar en homologación

Pegale esto a tu IA:

---

Ya guardé el certificado en `certs/certificado.crt`. Copiá `.env.example` a `.env` y completá `DEMO=false`, `CUIT=<TU_CUIT>`, `PUNTO_VENTA=1`, `PRODUCTION=false` (dejá `CERT=certs/certificado.crt` y `KEY=certs/clave.key`). Reiniciá el servidor y emití una Factura B de prueba a consumidor final (cliente sin CUIT, `"iva":"Consumidor Final"`) con un POST a `/api/facturas`. Si soy monotributista, usá Factura C. Mostrame el CAE o el error exacto que devuelva ARCA y arreglalo si es de configuración. No subas `.env` ni `certs/` a GitHub.

---

## Pasar a producción (facturas reales)

1. En ARCA: **Administrador de Relaciones** → adherí **Administración de Certificados Digitales**, creá un alias, pegá un CSR nuevo (pedíselo a tu IA igual que antes, borrando primero el `certs/clave.key` de pruebas o usando otra carpeta) y descargá el `.crt`.
2. **Administrador de Relaciones → Nueva relación**: servicio **Facturación Electrónica (wsfe)**, representante = el alias del certificado.
3. **Puntos de venta → ABM**: creá un punto de venta del tipo **"RECE para aplicativo y web services"**. Ese número va en `PUNTO_VENTA`.
4. Decile a tu IA:

---

Guardé el certificado de producción en `certs/certificado.crt`. Cambiá `PRODUCTION=true` y `PUNTO_VENTA=<TU_PUNTO>` en `.env`, reiniciá el servidor y verificá que arranque en modo PRODUCCIÓN. No emitas ninguna factura sin preguntarme: en producción son reales.

---

Si vas a publicar en Hostinger, cargá `DEMO`, `CUIT`, `CERT`, `KEY`, `PRODUCTION` y `PUNTO_VENTA` como **variables de entorno en hPanel**, nunca dentro del repo.
