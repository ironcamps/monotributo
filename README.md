# Monotributo familiar

Panel de consulta y simulación. El servidor recupera en cada recarga el lote más reciente de Supabase. La planilla y el entorno de homologación de ARCA permanecen separados. La carga de nuevos lotes se realiza desde la herramienta local existente.

## Versión para Firebase Hosting

La [guía de Firebase](firebase-web/README.md) describe el ingreso con Google y la consulta mediante Supabase. Usá npm run build:firebase para preparar la interfaz. El código anterior sigue disponible para el alojamiento con ChatGPT.

## Acceso en la versión de ChatGPT

Mantener el alojamiento limitado al propietario. La plataforma autentica con ChatGPT y entrega la cabecera de identidad en el servidor. Nunca exponer directamente el Worker a Internet ni aceptar cabeceras de identidad de visitantes sin un intermediario que las verifique. La ruta /api/panel está sujeta a los mismos controles que la portada. No hay rutas de escritura.

## Desarrollo

Requiere Node.js 20 o posterior. No requiere instalar paquetes.

- Con `npm test` se comprueban sesión, lectura, validación y manejo de errores.
- Con `npm run dev` se inicia la demostración local con cifras inventadas.
- Con `npm run build` se genera el módulo Worker en dist/server/index.js.

## Despliegue privado

El esquema monotributo y la función de lectura ya están instalados en la base vinculada. La migración de referencia en db/panel.sql requiere el esquema existente. Para una instalación nueva se reemplaza el marcador por el resumen SHA-256 hexadecimal de una clave aleatoria de 32 bytes codificada en 64 caracteres hexadecimales. Solo se guarda el resumen en PostgreSQL. La clave de lectura y la clave publicable se configuran como secretos del servidor con los nombres de .env.example. La función no otorga acceso directo a las tablas. Para suspender las consultas del sitio se puede revocar a anon el permiso EXECUTE de public.monotributo_panel_v1(text).

El repositorio de GitHub es una copia privada del código web. La publicación del sitio se gestiona por separado. No se suben bases de datos, libros de cálculo, credenciales ni certificados.
