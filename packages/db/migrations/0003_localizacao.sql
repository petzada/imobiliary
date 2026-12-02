-- Localização pública por nível (E02-04, D3, RF-33, RF-53, RNF-20, PRD §9.5).
-- Dono da view pública: papel sem BYPASSRLS, para o RLS valer também por trás dela.
DO $$
BEGIN
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'imobiliary_vitrine') THEN
      CREATE ROLE imobiliary_vitrine NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    END IF;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN
    NULL; -- outro banco criou ao mesmo tempo
  END;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'imobiliary_vitrine' AND (rolsuper OR rolbypassrls OR rolcanlogin OR rolcreaterole)
  ) OR EXISTS (
    SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member JOIN pg_roles g ON g.oid = m.roleid
    WHERE r.rolname = 'imobiliary_vitrine' AND g.rolname NOT LIKE 'imobiliary\_%'
  ) THEN
    RAISE EXCEPTION 'O papel imobiliary_vitrine já existe com privilégios incompatíveis com o RLS';
  END IF;
  -- O dono do banco precisa poder passar a posse da view a este papel, sem herdar nada dele.
  BEGIN
    IF NOT pg_has_role(current_user, 'imobiliary_vitrine', 'SET') THEN
      EXECUTE format('GRANT imobiliary_vitrine TO %I WITH INHERIT FALSE, SET TRUE', current_user);
    END IF;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN
    NULL;
  END;
END $$;--> statement-breakpoint
-- O deslocamento do nível aproximado precisa de um segredo: o código é público e o id também,
-- então só com o id qualquer um desfaria a conta. Nasce aleatório em cada banco e vai no backup.
CREATE TABLE app.sal_localizacao (
  unico boolean PRIMARY KEY DEFAULT true CHECK (unico),
  sal bytea NOT NULL
);--> statement-breakpoint
INSERT INTO app.sal_localizacao (sal)
  VALUES (sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')));--> statement-breakpoint
-- 155 a 395 m (folga para o arredondamento dentro de 150 a 400), sempre igual para o mesmo id.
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
  $$;--> statement-breakpoint
-- Meio do trecho de rua mais próximo, a até 300 m. Os candidatos saem do índice (em graus) e a
-- ordem final é em metros.
CREATE FUNCTION app.ponto_da_rua(p_geom public.geometry) RETURNS public.geometry
  LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT ST_SnapToGrid(ST_LineInterpolatePoint(c.geom, 0.5), 0.000001)
    FROM (SELECT id, geom FROM public.street_segment ORDER BY geom <-> p_geom LIMIT 50) c
    WHERE ST_DWithin(c.geom::geography, p_geom::geography, 300)
    ORDER BY ST_Distance(c.geom::geography, p_geom::geography), c.id
    LIMIT 1
  $$;--> statement-breakpoint
-- Sem rua carregada por perto, o nível "rua" cai no deslocamento: nunca no ponto real.
CREATE FUNCTION app.geom_publica(p_id text, p_geom public.geometry, p_nivel public.nivel_localizacao)
  RETURNS public.geometry LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT CASE
      WHEN p_geom IS NULL THEN NULL
      WHEN p_nivel = 'exata' THEN p_geom
      WHEN p_nivel = 'rua' THEN coalesce(app.ponto_da_rua(p_geom), app.deslocar_ponto(p_id, p_geom))
      ELSE app.deslocar_ponto(p_id, p_geom)
    END
  $$;--> statement-breakpoint
-- `geom_publica` é sempre calculada pelo banco: valor enviado pela aplicação é ignorado.
CREATE FUNCTION app.definir_geom_publica() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    BEGIN
      NEW.geom_publica := app.geom_publica(NEW.id, NEW.geom, NEW.nivel_localizacao);
      RETURN NEW;
    END
  $$;--> statement-breakpoint
CREATE TRIGGER listing_geom_publica BEFORE INSERT OR UPDATE OF geom, nivel_localizacao, geom_publica
  ON public.listing FOR EACH ROW EXECUTE FUNCTION app.definir_geom_publica();--> statement-breakpoint
UPDATE public.listing SET geom_publica = NULL;--> statement-breakpoint
-- Mesma regra de número na rua dos contratos (`hasHouseNumber`).
CREATE FUNCTION app.rua_sem_numero(p_rua text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT nullif(btrim(regexp_replace(p_rua, '\s*(,|\mn[º°.]|\mn[uú]mero)\s*\d.*$', '', 'i')), '') $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.deslocar_ponto(text, public.geometry), app.ponto_da_rua(public.geometry),
  app.geom_publica(text, public.geometry, public.nivel_localizacao), app.definir_geom_publica(),
  app.rua_sem_numero(text) FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO imobiliary_vitrine;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.org_id() TO imobiliary_vitrine;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.rua_sem_numero(text) TO imobiliary_app, imobiliary_public, imobiliary_vitrine;--> statement-breakpoint
-- O que o dono da view alcança: sem número, complemento nem CEP.
GRANT SELECT (id, org_id, responsavel_id, codigo, slug, status, finalidade, tipo, titulo, descricao, preco, condominio,
  iptu_anual, area_util, area_total, quartos, suites, banheiros, vagas, andar, pavimentos, ano, aceita_pet, mobiliado,
  caracteristicas, tour_url, rua, bairro, cidade, codigo_ibge, geom, nivel_localizacao, geom_publica, building_ref,
  publicado_em, vendido_em, excluido_em, atualizado_em, busca) ON public.listing TO imobiliary_vitrine;--> statement-breakpoint
GRANT SELECT (id, status_conta, creci_validado_em) ON public.organization TO imobiliary_vitrine;--> statement-breakpoint
GRANT SELECT (listing_id, org_id, sessao_hash) ON public.location_unlock TO imobiliary_vitrine;--> statement-breakpoint
CREATE POLICY vitrine_ler ON public.listing FOR SELECT TO imobiliary_vitrine USING (org_id = app.org_id());--> statement-breakpoint
CREATE POLICY vitrine_ler ON public.organization FOR SELECT TO imobiliary_vitrine USING (id = app.org_id());--> statement-breakpoint
CREATE POLICY vitrine_ler ON public.location_unlock FOR SELECT TO imobiliary_vitrine USING (org_id = app.org_id());--> statement-breakpoint
CREATE SCHEMA vitrine;--> statement-breakpoint
GRANT USAGE ON SCHEMA vitrine TO imobiliary_app, imobiliary_public;--> statement-breakpoint
GRANT USAGE, CREATE ON SCHEMA vitrine TO imobiliary_vitrine;--> statement-breakpoint
-- O que é público (D21, RF-01, RF-45): publicado ou reservado, e vendido/alugado por 30 dias sem
-- valores; só de organização com CRECI validado e conta no ar.
CREATE VIEW vitrine.listing_public WITH (security_barrier = true) AS
  SELECT l.id, l.responsavel_id, l.codigo, l.slug, l.status, l.finalidade, l.tipo, l.titulo, l.descricao,
    CASE WHEN l.status NOT IN ('vendido', 'alugado') THEN l.preco END AS preco,
    CASE WHEN l.status NOT IN ('vendido', 'alugado') THEN l.condominio END AS condominio,
    CASE WHEN l.status NOT IN ('vendido', 'alugado') THEN l.iptu_anual END AS iptu_anual,
    l.area_util, l.area_total, l.quartos, l.suites, l.banheiros, l.vagas, l.andar, l.pavimentos, l.ano,
    l.aceita_pet, l.mobiliado, l.caracteristicas, l.tour_url, l.bairro, l.cidade, l.codigo_ibge,
    l.nivel_localizacao,
    CASE WHEN l.nivel_localizacao IN ('exata', 'rua') THEN app.rua_sem_numero(l.rua) END AS rua,
    CASE WHEN l.nivel_localizacao = 'exata' THEN l.building_ref END AS building_ref,
    l.geom_publica, l.publicado_em, l.atualizado_em, l.busca
  FROM public.listing l
  JOIN public.organization o ON o.id = l.org_id
  WHERE l.org_id = app.org_id()
    AND o.creci_validado_em IS NOT NULL AND o.status_conta IN ('teste', 'ativa', 'inadimplente')
    AND l.excluido_em IS NULL AND l.publicado_em IS NOT NULL AND l.geom_publica IS NOT NULL
    AND (l.status IN ('publicado', 'reservado')
      OR (l.status IN ('vendido', 'alugado') AND l.vendido_em > now() - interval '30 days'));--> statement-breakpoint
GRANT SELECT ON vitrine.listing_public TO imobiliary_app, imobiliary_public;--> statement-breakpoint
-- Única saída pública da coordenada exata: exige o registro do contato (RF-53) para este imóvel
-- e esta sessão, e imóvel ainda com contato aberto.
CREATE FUNCTION vitrine.localizacao_desbloqueada(p_listing_id text, p_sessao_hash text)
  RETURNS TABLE (lat double precision, lon double precision)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT ST_Y(l.geom), ST_X(l.geom)
    FROM vitrine.listing_public p JOIN public.listing l ON l.id = p.id
    WHERE p.id = p_listing_id AND p.status IN ('publicado', 'reservado')
      AND EXISTS (
        SELECT 1 FROM public.location_unlock u WHERE u.listing_id = l.id AND u.sessao_hash = p_sessao_hash
      )
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION vitrine.localizacao_desbloqueada(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION vitrine.localizacao_desbloqueada(text, text) TO imobiliary_app, imobiliary_public;--> statement-breakpoint
ALTER VIEW vitrine.listing_public OWNER TO imobiliary_vitrine;--> statement-breakpoint
ALTER FUNCTION vitrine.localizacao_desbloqueada(text, text) OWNER TO imobiliary_vitrine;--> statement-breakpoint
REVOKE CREATE ON SCHEMA vitrine FROM imobiliary_vitrine;--> statement-breakpoint
-- Fotos na leitura pública: só as processadas, de imóveis visíveis.
GRANT SELECT (id, org_id, listing_id, r2_key, ordem, capa, largura, altura, comodo_ia, comodo_editado, status)
  ON public.listing_photo TO imobiliary_public;--> statement-breakpoint
CREATE POLICY publico_ver ON public.listing_photo FOR SELECT TO imobiliary_public
  USING (org_id = app.org_id() AND status = 'pronta' AND listing_id IN (SELECT id FROM vitrine.listing_public));
