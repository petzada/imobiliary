-- Correções da localização pública achadas na revisão de segurança (D3, RF-33, RNF-20).
--
-- (a) Com a semente no id do imóvel, vários imóveis no mesmo ponto ganhavam deslocamentos
-- diferentes, e a média deles revelava o ponto real. A semente passa a ser o local: o primeiro
-- ponto deslocado numa região vira a âncora, e todo imóvel a até 80 m dela (ou no mesmo prédio, a
-- até 300 m) soma o mesmo deslocamento. Âncora, e não grade: pontos quase iguais não caem em
-- células vizinhas. É por organização de propósito: se valesse entre organizações, qualquer conta
-- gravaria um imóvel num ponto escolhido e compararia o resultado com o anúncio alheio.
CREATE TABLE app.ancora_localizacao (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id text NOT NULL REFERENCES public.organization (id) ON DELETE CASCADE,
  geom public.geometry(Point, 4326) NOT NULL,
  building_ref text
);--> statement-breakpoint
CREATE INDEX ancora_localizacao_geom_gist ON app.ancora_localizacao USING gist (geom);--> statement-breakpoint
CREATE INDEX ancora_localizacao_predio_idx ON app.ancora_localizacao (org_id, building_ref);--> statement-breakpoint
-- A âncora mais antiga que cobre o local: como âncoras só são acrescentadas, a resposta de um
-- imóvel não muda depois. 0,001 grau cobre os 80 m em qualquer latitude do país.
CREATE FUNCTION app.ancora_do_local(p_org text, p_geom public.geometry, p_predio text)
  RETURNS public.geometry LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT c.geom FROM (
      SELECT a.id, a.geom FROM app.ancora_localizacao a
      WHERE a.org_id = p_org AND a.geom && ST_Expand(p_geom, 0.001)
        AND ST_DWithin(a.geom::geography, p_geom::geography, 80)
      UNION ALL
      SELECT a.id, a.geom FROM app.ancora_localizacao a
      WHERE a.org_id = p_org AND a.building_ref = p_predio
        AND ST_DWithin(a.geom::geography, p_geom::geography, 300)
    ) c ORDER BY c.id LIMIT 1
  $$;--> statement-breakpoint
DROP TRIGGER listing_geom_publica ON public.listing;--> statement-breakpoint
DROP FUNCTION app.geom_publica(text, public.geometry, public.nivel_localizacao),
  app.deslocar_ponto(text, public.geometry);--> statement-breakpoint
-- 155 a 395 m a partir do ponto real, com rumo e distância tirados do segredo do banco, da
-- organização e da âncora. Cria a âncora quando o local ainda não tem uma.
CREATE FUNCTION app.deslocar_ponto(p_org text, p_geom public.geometry, p_predio text)
  RETURNS public.geometry LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, public, pg_temp
  AS $$
    DECLARE
      v_ancora public.geometry := app.ancora_do_local(p_org, p_geom, p_predio);
      v_hex text;
    BEGIN
      IF v_ancora IS NULL THEN
        -- Duas gravações ao mesmo tempo não criam duas âncoras. Em 64 grupos, para uma carga com
        -- milhares de organizações numa transação não esgotar a tabela de bloqueios.
        PERFORM pg_advisory_xact_lock(hashtext('imobiliary:ancora'), hashtext(p_org) & 63);
        v_ancora := app.ancora_do_local(p_org, p_geom, p_predio);
        IF v_ancora IS NULL THEN
          INSERT INTO app.ancora_localizacao (org_id, geom, building_ref)
            VALUES (p_org, ST_SnapToGrid(p_geom, 0.000001), p_predio)
            RETURNING geom INTO v_ancora;
        END IF;
      END IF;
      SELECT encode(sha256(s.sal || convert_to(p_org || ' ' || ST_AsText(v_ancora, 6), 'UTF8')), 'hex')
        INTO STRICT v_hex FROM app.sal_localizacao s;
      RETURN ST_SnapToGrid(
        ST_Project(
          p_geom::geography,
          155 + 240 * (('x' || substr(v_hex, 9, 8))::bit(32)::bigint / 4294967296.0),
          2 * pi() * (('x' || substr(v_hex, 1, 8))::bit(32)::bigint / 4294967296.0)
        )::geometry,
        0.000001);
    END
  $$;--> statement-breakpoint
-- (b) Num trecho curto, o meio podia cair quase em frente ao imóvel. O ponto do nível "rua" fica a
-- pelo menos 60 m: o meio do trecho mais próximo; se estiver perto demais, o meio de outro trecho
-- da mesma rua, depois um quarto ou uma ponta (estes a até 400 m). Sem nenhum, vale o
-- deslocamento.
CREATE OR REPLACE FUNCTION app.ponto_da_rua(p_geom public.geometry) RETURNS public.geometry
  LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp
  AS $$
    WITH perto AS (
      SELECT c.id, c.nome, c.geom, ST_Distance(c.geom::geography, p_geom::geography) AS metros
      FROM (SELECT id, nome, geom FROM public.street_segment ORDER BY geom <-> p_geom LIMIT 50) c
      WHERE ST_DWithin(c.geom::geography, p_geom::geography, 300)
    ), primeiro AS (
      SELECT id, nome FROM perto ORDER BY metros, id LIMIT 1
    ), candidatos AS (
      SELECT s.id, f.ordem, s.id = r.id AND f.ordem = 0 AS meio_do_primeiro,
        ST_SnapToGrid(ST_LineInterpolatePoint(s.geom, f.fracao), 0.000001) AS ponto
      FROM perto s JOIN primeiro r ON s.nome = r.nome
      CROSS JOIN (VALUES (0.5::float8, 0), (0.25, 1), (0.75, 1), (0, 2), (1, 2)) f (fracao, ordem)
    ), afastados AS (
      SELECT c.*, ST_Distance(c.ponto::geography, p_geom::geography) AS metros FROM candidatos c
    )
    SELECT ponto FROM afastados
    WHERE metros >= 60 AND (meio_do_primeiro OR metros <= 400)
    ORDER BY meio_do_primeiro DESC, ordem, metros, id
    LIMIT 1
  $$;--> statement-breakpoint
CREATE FUNCTION app.geom_publica(p_org text, p_geom public.geometry, p_nivel public.nivel_localizacao, p_predio text)
  RETURNS public.geometry LANGUAGE sql VOLATILE SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT CASE
      WHEN p_geom IS NULL THEN NULL
      WHEN p_nivel = 'exata' THEN p_geom
      WHEN p_nivel = 'rua' THEN coalesce(app.ponto_da_rua(p_geom), app.deslocar_ponto(p_org, p_geom, p_predio))
      ELSE app.deslocar_ponto(p_org, p_geom, p_predio)
    END
  $$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.definir_geom_publica() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    BEGIN
      NEW.geom_publica := app.geom_publica(NEW.org_id, NEW.geom, NEW.nivel_localizacao, nullif(NEW.building_ref, ''));
      RETURN NEW;
    END
  $$;--> statement-breakpoint
CREATE TRIGGER listing_geom_publica BEFORE INSERT OR UPDATE OF org_id, geom, nivel_localizacao, building_ref, geom_publica
  ON public.listing FOR EACH ROW EXECUTE FUNCTION app.definir_geom_publica();--> statement-breakpoint
-- (c) O número também sai quando vem sem vírgula ("Av. Brasil 1500"). Número que faz parte do
-- nome fica: logo depois do tipo ("Rua 7", "Quadra 104"), código de rodovia ("Rodovia SP 122") e
-- datas ou expressões ("Rua 7 de Setembro", "Praça dos 3 Poderes"). Na dúvida, corta.
CREATE OR REPLACE FUNCTION app.rua_sem_numero(p_rua text) RETURNS text
  LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE STRICT SET search_path = pg_catalog, pg_temp
  AS $$
    DECLARE
      c_tipo constant text := '^(rua|r|avenida|av|alameda|al|travessa|trav|tv|estrada|estr|est|rodovia|rod|pra[cç]a|p[cç]a|viela|passagem|via|vicinal|linha|quadra|qd|setor|servid[aã]o|largo|beco|ladeira|marginal)\.?( (projetada|particular|p[uú]blica|municipal|estadual|vicinal|quadra|qd|setor))*$';
      c_rodovia constant text := '^((rodovia|rod\.?|estrada|estr\.?|via|vicinal) )?(br|ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)$';
      c_numero constant text := '^[-–—/#(]*(\d{1,3}(\.\d{3})+|\d+)(-?[a-z])?([-–—/,;().].*)?$';
      c_artigo constant text := '^(de|do|da|dos|das)$';
      c_sobra constant text := '^([-–—/#(;.]+|n|no|n[º°]|num|km|apto?\.?|apartamento|bloco|bl\.?|casa|cs|sala|sl|loja|lj|andar|torre|conj\.?|cj\.?|fundos|lote|lt|unidade)$';
      -- Primeiro, a regra dos contratos: vírgula, "nº" ou "número" antes de um dígito.
      v text := btrim(regexp_replace(p_rua, '\s*(,|\mn[º°.]|\mn[uú]mero)\s*\d.*$', '', 'i'));
      partes text[] := regexp_split_to_array(v, '\s+');
      total int;
    BEGIN
      IF v ~ '^\d+$' THEN
        RETURN NULL;
      END IF;
      FOR i IN 2 .. cardinality(partes) LOOP
        CONTINUE WHEN partes[i] !~* c_numero;
        CONTINUE WHEN lower(array_to_string(partes[1:i - 1], ' ')) ~ c_tipo
          OR lower(array_to_string(partes[1:i - 1], ' ')) ~ c_rodovia;
        CONTINUE WHEN partes[i] ~ '^\d{1,2}$' AND lower(partes[i + 1]) ~ '^(de|do|da|dos|das|bis)$';
        CONTINUE WHEN lower(partes[i - 1]) ~ c_artigo AND partes[i + 1] ~ '^[[:alpha:]]+$';
        total := i - 1;
        -- O que anunciava o número ("-", "km", "apto") sai junto, sem deixar só o tipo.
        WHILE total > 1 AND lower(partes[total]) ~ c_sobra
          AND lower(array_to_string(partes[1:total - 1], ' ')) !~ c_tipo
          AND lower(partes[total - 1]) !~ c_artigo LOOP
          total := total - 1;
        END LOOP;
        v := array_to_string(partes[1:total], ' ');
        EXIT;
      END LOOP;
      RETURN nullif(btrim(v), '');
    END
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.ancora_do_local(text, public.geometry, text),
  app.deslocar_ponto(text, public.geometry, text),
  app.geom_publica(text, public.geometry, public.nivel_localizacao, text) FROM PUBLIC;--> statement-breakpoint
-- Recalcula o que já estava publicado.
UPDATE public.listing SET geom_publica = NULL WHERE geom IS NOT NULL;
