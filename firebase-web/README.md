# Versión para Firebase Hosting

La app estática sirve la pantalla de ingreso. Firebase Authentication maneja el acceso con Google mediante una ventana emergente y conserva la sesión en la pestaña. El servidor comprueba el token de Firebase con las claves públicas de Google, el proyecto, el proveedor y la cuenta habilitada antes de solicitar los datos. La importación de facturas permanece separada.

## Preparación

1. Usar un sitio dedicado con una aplicación web registrada en el proyecto de Firebase. Habilitar el proveedor Google y confirmar los dominios autorizados del sitio. La configuración pública se obtiene de /__/firebase/init.json.
2. Generar una clave de lectura independiente con 32 bytes aleatorios representados en hexadecimal. Para crear la función de consulta usar la plantilla db/panel.sql con el nombre monotributo_panel_google_v1 en lugar de monotributo_panel_v1 y el resumen hexadecimal SHA-256 de la cadena en lugar del marcador. Mantener la clave fuera del repositorio.
3. Configurar en Supabase las variables MONO_FIREBASE_PROJECT (ID de proyecto), MONO_FIREBASE_SITE (nombre del sitio sin dominio), MONO_GOOGLE_EMAIL (correo habilitado) y MONO_FIREBASE_READER (clave de lectura). La función monotributo-panel valida el JWT de Google directamente. Publicar solo esa función en el proyecto de Supabase de monotributo.
4. Ejecutar npm test y npm run build:firebase. El directorio público es dist/firebase. Para el sitio principal de un proyecto dedicado, publicar con firebase deploy --only hosting --project ID_DEL_PROYECTO. Si el proyecto aloja otras aplicaciones, elegir explícitamente un sitio de Hosting diferente en la configuración de despliegue. No sobrescribir un sitio existente.

## Verificación

Probar en una ventana privada que se solicite la sesión, comprobar que un usuario sin permiso no obtenga datos y luego comparar la cuenta habilitada con los totales en Supabase. Las pruebas de interfaz usan datos ficticios. La prueba del proveedor real requiere la sesión del titular.
