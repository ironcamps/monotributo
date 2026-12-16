-- Emisión desde el sitio: solicitudes y tickets de ARCA. Requiere el esquema monotributo existente.
-- Solo la función monotributo-facturar (service_role) accede. Sin permisos para anon ni authenticated.
BEGIN;
CREATE TABLE monotributo.arca_solicitudes (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{8,80}$'),
  creada timestamptz NOT NULL DEFAULT now(),
  ambiente text NOT NULL CHECK (ambiente IN ('homologacion','produccion')),
  emisor int NOT NULL,
  cuit text NOT NULL CHECK (cuit ~ '^[0-9]{11}$'),
  pv int NOT NULL CHECK (pv BETWEEN 1 AND 99999),
  tipo int NOT NULL CHECK (tipo IN (11,211)),
  numero int NOT NULL CHECK (numero BETWEEN 1 AND 99999999),
  datos jsonb NOT NULL,
  huella text NOT NULL,
  estado text NOT NULL CHECK (estado IN ('pendiente','rechazada','autorizada','autorizada_homologacion')),
  resultado jsonb,
  cerrada timestamptz
);
-- Un número por serie y una sola solicitud pendiente por serie y ambiente.
CREATE UNIQUE INDEX arca_serie ON monotributo.arca_solicitudes (ambiente,cuit,pv,tipo,numero) WHERE estado <> 'rechazada';
CREATE UNIQUE INDEX arca_pendiente ON monotributo.arca_solicitudes (ambiente,cuit,pv,tipo) WHERE estado = 'pendiente';
-- Una vez cerrada, la solicitud no se modifica.
CREATE FUNCTION monotributo.arca_inmutable() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $f$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'Solicitud cerrada' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER arca_inmutable BEFORE UPDATE OR DELETE ON monotributo.arca_solicitudes
  FOR EACH ROW EXECUTE FUNCTION monotributo.arca_inmutable();

-- Ticket de acceso WSAA por ambiente y certificado (huella SHA-256). Vale hasta 12 horas.
CREATE TABLE monotributo.arca_tickets (
  ambiente text NOT NULL CHECK (ambiente IN ('homologacion','produccion')),
  huella text NOT NULL CHECK (huella ~ '^[0-9a-f]{64}$'),
  token text NOT NULL, sign text NOT NULL, vence timestamptz NOT NULL,
  PRIMARY KEY (ambiente, huella)
);
ALTER TABLE monotributo.arca_solicitudes ENABLE ROW LEVEL SECURITY;
ALTER TABLE monotributo.arca_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON monotributo.arca_solicitudes, monotributo.arca_tickets FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.arca_solicitud(p_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT to_jsonb(s) FROM monotributo.arca_solicitudes s WHERE s.id = p_id
$f$;

CREATE FUNCTION public.arca_pendiente(p_ambiente text, p_cuit text, p_pv int, p_tipo int) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT id FROM monotributo.arca_solicitudes
  WHERE ambiente = p_ambiente AND cuit = p_cuit AND pv = p_pv AND tipo = p_tipo AND estado = 'pendiente'
$f$;

-- Devuelve false si la clave o el número ya existen (la función lo informa como conflicto).
CREATE FUNCTION public.arca_reservar(p jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  INSERT INTO monotributo.arca_solicitudes (id,ambiente,emisor,cuit,pv,tipo,numero,datos,huella,estado)
  VALUES (p->>'id', p->>'ambiente', (p->>'emisor')::int, p->>'cuit', (p->>'pv')::int, (p->>'tipo')::int,
          (p->>'numero')::int, p->'datos', p->>'huella', 'pendiente');
  RETURN true;
EXCEPTION WHEN unique_violation THEN
  RETURN false;
END $f$;

CREATE FUNCTION public.arca_cerrar(p_id text, p_estado text, p_resultado jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$
  UPDATE monotributo.arca_solicitudes SET estado = p_estado, resultado = p_resultado, cerrada = now()
  WHERE id = p_id AND estado = 'pendiente'
$f$;

CREATE FUNCTION public.arca_ticket(p_ambiente text, p_huella text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT jsonb_build_object('token',token,'sign',sign,'vence',vence)
  FROM monotributo.arca_tickets WHERE ambiente = p_ambiente AND huella = p_huella
$f$;

CREATE FUNCTION public.arca_guardar_ticket(p_ambiente text, p_huella text, p_token text, p_sign text, p_vence timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$
  INSERT INTO monotributo.arca_tickets VALUES (p_ambiente,p_huella,p_token,p_sign,p_vence)
  ON CONFLICT (ambiente,huella) DO UPDATE SET token = EXCLUDED.token, sign = EXCLUDED.sign, vence = EXCLUDED.vence
$f$;

DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['arca_solicitud(text)','arca_pendiente(text,text,int,int)','arca_reservar(jsonb)',
    'arca_cerrar(text,text,jsonb)','arca_ticket(text,text)','arca_guardar_ticket(text,text,text,text,timestamptz)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION public.' || f || ' FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.' || f || ' TO service_role';
  END LOOP;
END $g$;
NOTIFY pgrst, 'reload schema';
COMMIT;
