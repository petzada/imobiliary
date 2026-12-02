-- Validação do CRECI, estado da conta, plano e teste são da plataforma (jobs, admin), como o
-- `admin_plataforma` do usuário: nem a aplicação nem o Better Auth os definem, nem por bug.
-- Sem isso a organização se publicaria sem CRECI validado ou sairia de uma suspensão sozinha.
CREATE FUNCTION app.protege_organizacao() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    DECLARE
      v_forjado boolean;
    BEGIN
      IF NOT (pg_has_role(current_user, 'imobiliary_app', 'USAGE') OR pg_has_role(current_user, 'imobiliary_auth', 'USAGE'))
         OR pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
        RETURN NEW;
      END IF;
      IF TG_OP = 'INSERT' THEN
        v_forjado := NEW.creci_validado_em IS NOT NULL OR NEW.status_conta <> 'em_validacao'
          OR NEW.plano_id IS NOT NULL OR NEW.teste_termina_em IS NOT NULL OR NEW.beta;
      ELSE
        -- Apagar a validação (CRECI corrigido volta para a fila) é permitido.
        v_forjado := (NEW.creci_validado_em IS NOT NULL AND NEW.creci_validado_em IS DISTINCT FROM OLD.creci_validado_em)
          OR NEW.status_conta IS DISTINCT FROM OLD.status_conta OR NEW.plano_id IS DISTINCT FROM OLD.plano_id
          OR NEW.teste_termina_em IS DISTINCT FROM OLD.teste_termina_em OR NEW.beta IS DISTINCT FROM OLD.beta;
      END IF;
      IF v_forjado THEN
        RAISE EXCEPTION 'Validação, estado da conta e plano não podem ser alterados por este papel'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.protege_organizacao() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER organization_campos_plataforma BEFORE INSERT OR UPDATE ON public.organization
  FOR EACH ROW EXECUTE FUNCTION app.protege_organizacao();
