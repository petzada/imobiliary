-- Desfaz o que é deste banco. Os papéis são do servidor (outros bancos os usam) e ficam, sem
-- nenhum privilégio aqui.
DROP TRIGGER user_admin_plataforma ON public."user";
DO $$
DECLARE
  p record;
BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
  FOR p IN SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relrowsecurity LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', p.relname);
  END LOOP;
  -- Tabela a tabela: as do PostGIS não são nossas.
  FOR p IN SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e') LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM imobiliary_app, imobiliary_public, imobiliary_auth, '
      'imobiliary_jobs, imobiliary_admin', p.relname);
  END LOOP;
END $$;
DROP FUNCTION app.protege_admin_plataforma(), app.suporte_org(), app.admin_ativo(),
  app.iniciar_suporte(text, text, text, text), app.iniciar_admin(text, text, text, text, jsonb, text),
  app.auditar(text, text, text, text, jsonb, text), app.organizacoes(), app.org_por_host(text, text),
  app.membros(boolean), app.escopo_global(), app.user_id(), app.org_id();
DROP SCHEMA app;
