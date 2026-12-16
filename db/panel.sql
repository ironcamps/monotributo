-- Sustituir el marcador por el SHA-256 hexadecimal de la clave de lectura.
-- La clave permanece en el servidor del sitio.
BEGIN;
CREATE FUNCTION public.monotributo_panel_v1(clave text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $panel$
DECLARE
    resultado jsonb;
BEGIN
    IF clave IS NULL OR length(clave) <> 64 OR
       encode(sha256(convert_to(clave,'UTF8')),'hex') <> '__SHA256__' THEN
      RAISE EXCEPTION 'Acceso denegado' USING ERRCODE='42501';
    END IF;
    WITH actual AS (
        SELECT lote, corte, filas FROM monotributo.importaciones
        ORDER BY creado DESC,lote DESC LIMIT 1
    ), docs AS (
        SELECT c.*, jsonb_build_array(c.emisor,c.tipo,
           lpad(c.punto::text,5,'0')||'-'||lpad(c.numero::text,8,'0'),
           c.fecha,c.centavos,c.estado) AS ficha
        FROM monotributo.comprobantes c JOIN actual USING (lote)
    ), topes_vigentes AS (
        SELECT * FROM monotributo.topes
        WHERE desde=(SELECT max(desde) FROM monotributo.topes
                     WHERE desde <= (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date)
    )
    SELECT jsonb_build_object(
       'date',(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date,
       'loaded',a.corte,'raw',a.filas,
       'rates',(SELECT jsonb_object_agg(categoria,centavos) FROM topes_vigentes),
       'since',(SELECT max(desde) FROM topes_vigentes),
       'people',(SELECT jsonb_agg(jsonb_build_array(nombre,categoria) ORDER BY id) FROM monotributo.emisores),
       'bills',COALESCE((SELECT jsonb_agg(ficha ORDER BY fecha DESC,emisor,numero DESC)
                          FROM docs WHERE estado <> 'importe'),'[]'::jsonb),
       'issues',COALESCE((SELECT jsonb_agg(d.ficha || jsonb_build_array((
           SELECT jsonb_agg(jsonb_build_array(o.fecha,o.centavos,o.hoja,o.fila) ORDER BY o.hoja DESC,o.fila)
           FROM monotributo.origenes o
           WHERE (o.lote,o.emisor,o.tipo,o.punto,o.numero)=(d.lote,d.emisor,d.tipo,d.punto,d.numero)
         )) ORDER BY d.fecha DESC,d.emisor,d.numero DESC)
         FROM docs d WHERE d.estado <> 'ok'),'[]'::jsonb)
    ) INTO resultado FROM actual a;
    RETURN resultado;
END;
$panel$;
REVOKE ALL ON FUNCTION public.monotributo_panel_v1(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.monotributo_panel_v1(text) TO anon;
NOTIFY pgrst, 'reload schema';
COMMIT;
