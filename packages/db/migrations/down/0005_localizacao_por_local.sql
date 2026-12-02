-- Volta às funções da 0003 e recalcula os pontos publicados com elas.
DROP TRIGGER listing_geom_publica ON public.listing;
DROP FUNCTION app.geom_publica(text, public.geometry, public.nivel_localizacao, text),
  app.deslocar_ponto(text, public.geometry, text), app.ancora_do_local(text, public.geometry, text);
DROP TABLE app.ancora_localizacao;
CREATE FUNCTION app.deslocar_ponto(p_id text, p_geom public.geometry) RETURNS public.geometry
  LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT ST_SnapToGrid(
      ST_Project(p_geom::geography, 155 + 240 * (n.distancia / 4294967296.0), 2 * pi() * (n.rumo / 4294967296.0))::geometry,
      0.000001)
    FROM (
      SELECT ('x' || substr(h.hex, 1, 8))::bit(32)::bigint AS rumo,
             ('x' || substr(h.hex, 9, 8))::bit(32)::bigint AS distancia
      FROM (SELECT encode(sha256(s.sal || convert_to(p_id, 'UTF8')), 'hex') AS hex FROM app.sal_localizacao s) h
    ) n
  $$;
CREATE OR REPLACE FUNCTION app.ponto_da_rua(p_geom public.geometry) RETURNS public.geometry
  LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT ST_SnapToGrid(ST_LineInterpolatePoint(c.geom, 0.5), 0.000001)
    FROM (SELECT id, geom FROM public.street_segment ORDER BY geom <-> p_geom LIMIT 50) c
    WHERE ST_DWithin(c.geom::geography, p_geom::geography, 300)
    ORDER BY ST_Distance(c.geom::geography, p_geom::geography), c.id
    LIMIT 1
  $$;
CREATE FUNCTION app.geom_publica(p_id text, p_geom public.geometry, p_nivel public.nivel_localizacao)
  RETURNS public.geometry LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT CASE
      WHEN p_geom IS NULL THEN NULL
      WHEN p_nivel = 'exata' THEN p_geom
      WHEN p_nivel = 'rua' THEN coalesce(app.ponto_da_rua(p_geom), app.deslocar_ponto(p_id, p_geom))
      ELSE app.deslocar_ponto(p_id, p_geom)
    END
  $$;
CREATE OR REPLACE FUNCTION app.definir_geom_publica() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    BEGIN
      NEW.geom_publica := app.geom_publica(NEW.id, NEW.geom, NEW.nivel_localizacao);
      RETURN NEW;
    END
  $$;
CREATE OR REPLACE FUNCTION app.rua_sem_numero(p_rua text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT nullif(btrim(regexp_replace(p_rua, '\s*(,|\mn[º°.]|\mn[uú]mero)\s*\d.*$', '', 'i')), '') $$;
REVOKE ALL ON FUNCTION app.deslocar_ponto(text, public.geometry),
  app.geom_publica(text, public.geometry, public.nivel_localizacao) FROM PUBLIC;
CREATE TRIGGER listing_geom_publica BEFORE INSERT OR UPDATE OF geom, nivel_localizacao, geom_publica
  ON public.listing FOR EACH ROW EXECUTE FUNCTION app.definir_geom_publica();
UPDATE public.listing SET geom_publica = NULL WHERE geom IS NOT NULL;
