# Emisión ante ARCA desde el sitio

La función `monotributo-facturar` recibe pedidos del panel publicado en Firebase, valida la misma sesión de Google que `monotributo-panel` y solicita el CAE por WSFEv1. Es un puerto de la herramienta local de homologación (`api.py` y `arca.py`): misma validación, numeración con reserva previa, clave de idempotencia por operación y conciliación con `FECompConsultar` sin pedir un segundo CAE.

## Ambiente

`ARCA_AMBIENTE` elige los endpoints. Sin un valor válido la función no emite.

| Valor | WSAA | WSFEv1 | Estado al autorizar |
| --- | --- | --- | --- |
| `homologacion` | wsaahomo.afip.gov.ar | wswhomo.afip.gov.ar | `autorizada_homologacion` |
| `produccion` | wsaa.afip.gov.ar | servicios1.afip.gov.ar | `autorizada` |

Las solicitudes y los tickets se guardan separados por ambiente. Para volver a homologación alcanza con cambiar la variable y el certificado.

## Secretos

Se cargan con `supabase secrets set --env-file privado/facturar.env` desde un archivo fuera del repositorio. Nunca en Git ni en el sitio.

| Nombre | Contenido |
| --- | --- |
| `ARCA_AMBIENTE` | `homologacion` o `produccion` |
| `ARCA_EMISORES` | JSON en el mismo orden que el panel: `[{"cuit":"20…","punto_venta":3,"cbu":"…"},{"cuit":"27…","punto_venta":2}]`. `cbu` solo para FCE. `"credencial":0` usa el certificado del primer emisor (delegación del servicio). |
| `ARCA_CERT_1`, `ARCA_KEY_1` | Certificado PEM devuelto por ARCA y clave privada PEM del primer emisor |
| `ARCA_CERT_2`, `ARCA_KEY_2` | Lo mismo para el segundo emisor, si no usa delegación |
| `MONO_FIREBASE_PROJECT`, `MONO_FIREBASE_SITE`, `MONO_GOOGLE_EMAIL` | Los mismos valores que usa `monotributo-panel` |

En el archivo `.env` los PEM van en una sola línea con `\n` literales; la función los convierte.

## Instalación

1. Aplicar `db/facturacion.sql` en la base (crea `monotributo.arca_solicitudes`, `monotributo.arca_tickets` y funciones solo para `service_role`).
2. Cargar los secretos.
3. `supabase functions deploy monotributo-facturar --no-verify-jwt`
4. `npm test && firebase deploy --only hosting --project ID_DEL_PROYECTO`

El botón **Emitir factura** aparece solo cuando la función responde para la cuenta habilitada. El diálogo muestra el ambiente, pide revisar los datos y guarda el identificador del pedido en el navegador antes de enviarlo, para poder conciliar tras un corte.

## Ticket de acceso

WSAA entrega un ticket por certificado válido por 12 horas y rechaza otro pedido mientras haya uno vigente. Por eso se guarda en `monotributo.arca_tickets` y se reutiliza entre ejecuciones y entre emisores que comparten certificado. Si se pierde, la función informa que hay que esperar el vencimiento.

## Verificación tras el despliegue

Con `{"accion":"estado"}` la función ejecuta `FEDummy` sin credenciales y devuelve el estado de los servidores de ARCA. Es la primera prueba para confirmar que Supabase llega a ARCA por TLS. Luego, con el ambiente en homologación, emitir una factura de prueba por emisor y tipo antes de pasar a producción.

## Límites

Sin PDF ni QR del comprobante, sin notas de crédito o débito y sin moneda extranjera. Los comprobantes emitidos no se suman todavía al panel, que sigue leyendo el lote importado.
