-- Isolamento por organização (E02-02, RNF-21, PRD §11.3).
-- Papéis são do servidor (globais) e compartilhados por todos os bancos: a criação é idempotente,
-- também sob concorrência. Nenhum tem login nem senha: quem conecta é um usuário membro (docs/db.md).
DO $$
DECLARE
  nome text;
BEGIN
  FOREACH nome IN ARRAY ARRAY['imobiliary_app', 'imobiliary_public', 'imobiliary_auth', 'imobiliary_jobs', 'imobiliary_admin'] LOOP
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = nome) THEN
        EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', nome);
      END IF;
    EXCEPTION WHEN duplicate_object OR unique_violation THEN
      NULL; -- outro banco criou ao mesmo tempo
    END;
    -- Papel que já existia com poderes a mais (criado pelo console do Neon, por exemplo) anula o RLS.
    IF EXISTS (
      SELECT 1 FROM pg_roles WHERE rolname = nome AND (rolsuper OR rolbypassrls OR rolcanlogin OR rolcreaterole)
    ) OR EXISTS (
      SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member JOIN pg_roles g ON g.oid = m.roleid
      WHERE r.rolname = nome AND g.rolname NOT LIKE 'imobiliary\_%'
    ) THEN
      RAISE EXCEPTION 'O papel % já existe com privilégios incompatíveis com o RLS', nome;
    END IF;
  END LOOP;
  -- A aplicação pode baixar para o papel público dentro da transação, sem herdar as políticas dele.
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_auth_members
      WHERE roleid = 'imobiliary_public'::regrole AND member = 'imobiliary_app'::regrole
    ) THEN
      GRANT imobiliary_public TO imobiliary_app WITH INHERIT FALSE, SET TRUE;
    END IF;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN
    NULL;
  END;
END $$;--> statement-breakpoint
CREATE SCHEMA app;--> statement-breakpoint
-- Contexto da transação (`set_config(..., true)`). Sem contexto, tudo é nulo e o RLS nega.
CREATE FUNCTION app.org_id() RETURNS text LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.org_id', true), '') $$;--> statement-breakpoint
CREATE FUNCTION app.user_id() RETURNS text LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;--> statement-breakpoint
CREATE FUNCTION app.escopo_global() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT coalesce(current_setting('app.escopo', true), '') = 'global' AND app.org_id() IS NULL $$;--> statement-breakpoint
CREATE FUNCTION app.membros(p_so_ativos boolean DEFAULT false) RETURNS SETOF text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$ SELECT user_id FROM public.membership WHERE org_id = app.org_id() AND (ativo OR NOT p_so_ativos) $$;--> statement-breakpoint
-- Única consulta sem contexto da vitrine: qual organização atende este host (§10.3).
CREATE FUNCTION app.org_por_host(p_host text, p_dominio_base text)
  RETURNS TABLE (org_id text, slug text, status_conta public.status_conta, creci_validado boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    WITH h AS (
      SELECT lower(rtrim(split_part(p_host, ':', 1), '.')) AS host, '.' || lower(p_dominio_base) AS sufixo
    ), alvo AS (
      SELECT o.id FROM h JOIN public.organization o
        ON right(h.host, length(h.sufixo)) = h.sufixo AND o.slug = left(h.host, -length(h.sufixo))
      UNION ALL
      -- Domínio próprio nunca sob o domínio base: ninguém toma o subdomínio de outra organização.
      SELECT d.org_id FROM h JOIN public.domain d ON d.host = h.host
      WHERE d.tipo = 'proprio' AND d.status_ssl = 'ativo'
        AND '.' || h.host <> h.sufixo AND right(h.host, length(h.sufixo)) <> h.sufixo
    )
    SELECT o.id, o.slug, o.status_conta, o.creci_validado_em IS NOT NULL
    FROM alvo JOIN public.organization o ON o.id = alvo.id
    LIMIT 1
  $$;--> statement-breakpoint
-- Jobs de varredura (cron) listam as organizações e processam uma de cada vez, no escopo dela.
CREATE FUNCTION app.organizacoes() RETURNS TABLE (org_id text, status_conta public.status_conta)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$ SELECT id, status_conta FROM public.organization WHERE app.escopo_global() ORDER BY id $$;--> statement-breakpoint
-- Administração da plataforma: o acesso só abre depois de gravado em `audit_log`, na mesma
-- transação. O papel admin não insere na tabela, então não há como forjar o registro.
CREATE FUNCTION app.auditar(p_ator text, p_org text, p_acao text, p_alvo text, p_dados jsonb, p_ip_hash text)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    DECLARE
      v_id text;
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM public."user" WHERE id = p_ator AND admin_plataforma) THEN
        RAISE EXCEPTION 'Acesso de administrador negado' USING ERRCODE = 'insufficient_privilege';
      END IF;
      INSERT INTO public.audit_log (org_id, ator_id, acao, alvo, dados, ip_hash)
      VALUES (p_org, p_ator, p_acao, p_alvo,
              coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('tx', pg_current_xact_id()::text), p_ip_hash)
      RETURNING id INTO v_id;
      PERFORM set_config('app.auditoria', v_id, true);
      RETURN v_id;
    END
  $$;--> statement-breakpoint
CREATE FUNCTION app.iniciar_admin(p_ator text, p_acao text, p_org text, p_alvo text, p_dados jsonb, p_ip_hash text)
  RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$ SELECT app.auditar(p_ator, p_org, 'admin.' || p_acao, p_alvo, p_dados, p_ip_hash) $$;--> statement-breakpoint
CREATE FUNCTION app.iniciar_suporte(p_ator text, p_org text, p_motivo text, p_ip_hash text)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    DECLARE
      v_consentimento text;
    BEGIN
      SELECT id INTO v_consentimento FROM public.support_grant
      WHERE org_id = p_org AND revogado_em IS NULL AND expira_em > now()
      ORDER BY expira_em DESC LIMIT 1;
      IF v_consentimento IS NULL OR coalesce(btrim(p_motivo), '') = '' THEN
        RAISE EXCEPTION 'Suporte exige consentimento vigente e motivo' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN app.auditar(p_ator, p_org, 'suporte.acesso', v_consentimento,
                         jsonb_build_object('motivo', p_motivo), p_ip_hash);
    END
  $$;--> statement-breakpoint
CREATE FUNCTION app.admin_ativo() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.audit_log
      WHERE id = current_setting('app.auditoria', true) AND starts_with(acao, 'admin.')
        AND dados->>'tx' = pg_current_xact_id_if_assigned()::text
    )
  $$;--> statement-breakpoint
CREATE FUNCTION app.suporte_org() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp
  AS $$
    SELECT a.org_id FROM public.audit_log a
    JOIN public.support_grant g ON g.id = a.alvo AND g.org_id = a.org_id
    WHERE a.id = current_setting('app.auditoria', true) AND a.acao = 'suporte.acesso'
      AND a.dados->>'tx' = pg_current_xact_id_if_assigned()::text
      AND g.revogado_em IS NULL AND g.expira_em > now()
  $$;--> statement-breakpoint
-- Só o dono do banco concede `admin_plataforma`: nem a aplicação nem o Better Auth.
CREATE FUNCTION app.protege_admin_plataforma() RETURNS trigger LANGUAGE plpgsql
  AS $$
    BEGIN
      IF NEW.admin_plataforma AND (TG_OP = 'INSERT' OR NOT OLD.admin_plataforma)
         AND NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
        RAISE EXCEPTION 'admin_plataforma não pode ser concedido por este papel' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END
  $$;--> statement-breakpoint
CREATE TRIGGER user_admin_plataforma BEFORE INSERT OR UPDATE ON public."user"
  FOR EACH ROW EXECUTE FUNCTION app.protege_admin_plataforma();--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO imobiliary_app, imobiliary_public, imobiliary_jobs, imobiliary_admin;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.org_id(), app.user_id(), app.escopo_global() TO imobiliary_app, imobiliary_public, imobiliary_jobs;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.membros(boolean) TO imobiliary_app, imobiliary_public, imobiliary_jobs;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.org_por_host(text, text) TO imobiliary_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.organizacoes() TO imobiliary_jobs;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.iniciar_admin(text, text, text, text, jsonb, text), app.iniciar_suporte(text, text, text, text),
  app.admin_ativo(), app.suporte_org() TO imobiliary_admin;--> statement-breakpoint
-- Privilégios: tabela nova nasce sem acesso para estes papéis (falha fechada).
-- Aplicação (vitrine e painel), sempre no escopo de uma organização.
GRANT SELECT, INSERT, UPDATE, DELETE ON invitation, listing, listing_photo, listing_nearby, lead, lead_event, visit,
  domain, import_job, import_item, feed_export, push_subscription TO imobiliary_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON export_job, ai_job, subscription, invoice, notification, privacy_request, consent,
  support_grant, usage_daily, webhook_event, cep_cache, geocode_cache TO imobiliary_app;--> statement-breakpoint
-- Prova de apresentação, denúncia e auditoria: a aplicação grava, não reescreve.
GRANT SELECT, INSERT ON location_unlock, report, audit_log TO imobiliary_app;--> statement-breakpoint
-- Vínculo novo só nasce pelo Better Auth (convite aceito).
GRANT SELECT, UPDATE, DELETE ON membership TO imobiliary_app;--> statement-breakpoint
GRANT SELECT, UPDATE ON organization TO imobiliary_app;--> statement-breakpoint
GRANT SELECT ON "user", creci_review, feature_flag, municipality_coverage, poi, street_segment, neighborhood TO imobiliary_app;--> statement-breakpoint
GRANT UPDATE (nome, avatar, telefone, creci, creci_uf, bio, bairros_atendidos, redes, aviso_whatsapp_optin,
  preferencias_notificacao, atualizado_em) ON "user" TO imobiliary_app;--> statement-breakpoint
-- Leitura pública: só o que a vitrine mostra. Imóveis entram pela view da E02-04.
GRANT SELECT (id, tipo, nome, nome_vitrine, slug, creci_numero, creci_uf, creci_tipo, logo, marca_dagua)
  ON organization TO imobiliary_public;--> statement-breakpoint
GRANT SELECT (id, nome, avatar, creci, creci_uf, bio, bairros_atendidos, redes) ON "user" TO imobiliary_public;--> statement-breakpoint
-- Better Auth (D11): contas e vínculos, e nada do negócio.
GRANT SELECT, INSERT, UPDATE, DELETE ON "user", session, account, verification, two_factor, rate_limit,
  organization, membership, invitation TO imobiliary_auth;--> statement-breakpoint
-- Jobs (filas e cron).
GRANT SELECT, INSERT, UPDATE, DELETE ON listing, listing_photo, listing_nearby, lead_event, export_job, import_item,
  usage_daily, cep_cache, geocode_cache, poi, street_segment, neighborhood TO imobiliary_jobs;--> statement-breakpoint
GRANT SELECT, UPDATE, DELETE ON lead, visit, invitation, privacy_request TO imobiliary_jobs;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON import_job, ai_job, subscription, invoice, notification, consent, webhook_event,
  municipality_coverage TO imobiliary_jobs;--> statement-breakpoint
GRANT SELECT, UPDATE ON organization, domain, feed_export TO imobiliary_jobs;--> statement-breakpoint
GRANT SELECT, DELETE ON push_subscription TO imobiliary_jobs;--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO imobiliary_jobs;--> statement-breakpoint
GRANT SELECT ON "user", membership, location_unlock, report, creci_review, support_grant, feature_flag TO imobiliary_jobs;--> statement-breakpoint
-- Administração da plataforma (sempre auditada).
GRANT SELECT ON organization, "user", membership, invitation, listing, listing_photo, listing_nearby, lead, lead_event,
  visit, location_unlock, report, creci_review, domain, import_job, import_item, export_job, feed_export, subscription,
  invoice, ai_job, usage_daily, support_grant, notification, feature_flag, audit_log, consent, privacy_request,
  webhook_event, municipality_coverage, poi, street_segment, neighborhood TO imobiliary_admin;--> statement-breakpoint
GRANT UPDATE ON organization, report, domain, privacy_request, municipality_coverage TO imobiliary_admin;--> statement-breakpoint
GRANT UPDATE (status, atualizado_em) ON listing TO imobiliary_admin;--> statement-breakpoint
GRANT INSERT ON creci_review, notification, municipality_coverage TO imobiliary_admin;--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON feature_flag TO imobiliary_admin;--> statement-breakpoint
-- Políticas.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['organization', 'user', 'push_subscription', 'membership', 'invitation', 'listing',
    'listing_photo', 'listing_nearby', 'lead', 'lead_event', 'visit', 'location_unlock', 'report', 'domain', 'import_job',
    'import_item', 'feed_export', 'export_job', 'ai_job', 'subscription', 'invoice', 'creci_review', 'support_grant',
    'usage_daily', 'notification', 'consent', 'privacy_request', 'feature_flag', 'audit_log'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  -- `org_id` obrigatório: aplicação e jobs só enxergam e gravam a organização do contexto.
  FOREACH t IN ARRAY ARRAY['membership', 'invitation', 'listing', 'listing_photo', 'listing_nearby', 'lead',
    'lead_event', 'visit', 'location_unlock', 'report', 'domain', 'import_job', 'import_item', 'feed_export',
    'export_job', 'ai_job', 'subscription', 'invoice', 'creci_review', 'support_grant', 'usage_daily'] LOOP
    EXECUTE format('CREATE POLICY org_do_contexto ON public.%I TO imobiliary_app, imobiliary_jobs '
      'USING (org_id = app.org_id()) WITH CHECK (org_id = app.org_id())', t);
  END LOOP;
  -- Better Auth opera entre organizações (lista as do usuário, aceita convite).
  FOREACH t IN ARRAY ARRAY['organization', 'user', 'membership', 'invitation'] LOOP
    EXECUTE format('CREATE POLICY auth_total ON public.%I TO imobiliary_auth USING (true) WITH CHECK (true)', t);
  END LOOP;
  -- Administração com acesso registrado: toda a plataforma.
  FOREACH t IN ARRAY ARRAY['membership', 'listing', 'listing_photo', 'report', 'creci_review', 'domain',
    'subscription', 'invoice', 'ai_job', 'usage_daily', 'support_grant', 'notification', 'feature_flag', 'audit_log'] LOOP
    EXECUTE format('CREATE POLICY admin_plataforma ON public.%I TO imobiliary_admin '
      'USING ((SELECT app.admin_ativo())) WITH CHECK ((SELECT app.admin_ativo()))', t);
  END LOOP;
  -- Suporte com consentimento (RF-91): leitura, só da organização que consentiu. Leads, visitas e
  -- demais dados pessoais não abrem de outro jeito.
  FOREACH t IN ARRAY ARRAY['membership', 'invitation', 'listing', 'listing_photo', 'listing_nearby', 'lead',
    'lead_event', 'visit', 'location_unlock', 'report', 'creci_review', 'domain', 'import_job', 'import_item',
    'feed_export', 'export_job', 'ai_job', 'subscription', 'invoice', 'usage_daily', 'support_grant', 'notification',
    'consent', 'privacy_request', 'feature_flag', 'audit_log'] LOOP
    EXECUTE format('CREATE POLICY admin_suporte ON public.%I FOR SELECT TO imobiliary_admin '
      'USING (org_id = (SELECT app.suporte_org()))', t);
  END LOOP;
END $$;--> statement-breakpoint
CREATE POLICY org_do_contexto ON organization TO imobiliary_app, imobiliary_jobs, imobiliary_public
  USING (id = app.org_id()) WITH CHECK (id = app.org_id());--> statement-breakpoint
CREATE POLICY admin_plataforma ON organization TO imobiliary_admin
  USING ((SELECT app.admin_ativo())) WITH CHECK ((SELECT app.admin_ativo()));--> statement-breakpoint
CREATE POLICY admin_suporte ON organization FOR SELECT TO imobiliary_admin USING (id = (SELECT app.suporte_org()));--> statement-breakpoint
-- Pessoas: a própria conta e quem é da organização do contexto.
CREATE POLICY app_ver ON "user" FOR SELECT TO imobiliary_app
  USING (id = app.user_id() OR id IN (SELECT app.membros()));--> statement-breakpoint
CREATE POLICY app_editar ON "user" FOR UPDATE TO imobiliary_app
  USING (id = app.user_id()) WITH CHECK (id = app.user_id());--> statement-breakpoint
CREATE POLICY publico_ver ON "user" FOR SELECT TO imobiliary_public USING (id IN (SELECT app.membros(true)));--> statement-breakpoint
CREATE POLICY jobs_ver ON "user" FOR SELECT TO imobiliary_jobs
  USING (id IN (SELECT app.membros()) OR (app.escopo_global() AND admin_plataforma));--> statement-breakpoint
CREATE POLICY admin_ver ON "user" FOR SELECT TO imobiliary_admin
  USING ((SELECT app.admin_ativo()) OR id IN (SELECT user_id FROM membership WHERE org_id = (SELECT app.suporte_org())));--> statement-breakpoint
CREATE POLICY app_proprio ON push_subscription TO imobiliary_app
  USING (user_id = app.user_id()) WITH CHECK (user_id = app.user_id());--> statement-breakpoint
CREATE POLICY jobs_membros ON push_subscription TO imobiliary_jobs USING (user_id IN (SELECT app.membros(true)));--> statement-breakpoint
-- `org_id` opcional: linhas sem organização são da plataforma.
CREATE POLICY org_do_contexto ON privacy_request TO imobiliary_app
  USING (org_id = app.org_id()) WITH CHECK (org_id = app.org_id());--> statement-breakpoint
CREATE POLICY org_do_contexto ON notification TO imobiliary_app
  USING (org_id = app.org_id()) WITH CHECK (org_id = app.org_id());--> statement-breakpoint
CREATE POLICY avisos_da_conta ON notification FOR SELECT TO imobiliary_app
  USING (org_id IS NULL AND user_id = app.user_id());--> statement-breakpoint
CREATE POLICY org_do_contexto ON consent TO imobiliary_app
  USING (org_id = app.org_id() OR (org_id IS NULL AND titular_tipo = 'usuario' AND titular_id = app.user_id()))
  WITH CHECK (org_id = app.org_id() OR (org_id IS NULL AND titular_tipo = 'usuario' AND titular_id = app.user_id()));--> statement-breakpoint
CREATE POLICY escopo_jobs ON privacy_request TO imobiliary_jobs
  USING (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()))
  WITH CHECK (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()));--> statement-breakpoint
CREATE POLICY escopo_jobs ON notification TO imobiliary_jobs
  USING (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()))
  WITH CHECK (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()));--> statement-breakpoint
CREATE POLICY escopo_jobs ON consent TO imobiliary_jobs
  USING (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()))
  WITH CHECK (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()));--> statement-breakpoint
CREATE POLICY ver ON feature_flag FOR SELECT TO imobiliary_app, imobiliary_jobs
  USING (org_id = app.org_id() OR org_id IS NULL);--> statement-breakpoint
CREATE POLICY app_ver ON audit_log FOR SELECT TO imobiliary_app USING (org_id = app.org_id());--> statement-breakpoint
CREATE POLICY app_gravar ON audit_log FOR INSERT TO imobiliary_app
  WITH CHECK (org_id = app.org_id() AND acao !~ '^(admin|suporte)\.');--> statement-breakpoint
CREATE POLICY jobs_ver ON audit_log FOR SELECT TO imobiliary_jobs
  USING (org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global()));--> statement-breakpoint
CREATE POLICY jobs_gravar ON audit_log FOR INSERT TO imobiliary_jobs
  WITH CHECK ((org_id = app.org_id() OR (org_id IS NULL AND app.escopo_global())) AND acao !~ '^(admin|suporte)\.');--> statement-breakpoint
-- Pedidos do titular sem organização são tratados pela plataforma (E18-02).
CREATE POLICY admin_plataforma ON privacy_request TO imobiliary_admin
  USING (org_id IS NULL AND (SELECT app.admin_ativo()))
  WITH CHECK (org_id IS NULL AND (SELECT app.admin_ativo()));
