-- Domínio ativo e cobrança são da plataforma (achado da revisão de segurança). Quem grava são os
-- jobs (verificação do domínio, webhooks do Asaas) e a administração auditada: nem por bug a
-- aplicação ativa o próprio domínio, que passaria a atender a vitrine, ou mexe no que deve.
REVOKE INSERT, UPDATE ON public.subscription, public.invoice FROM imobiliary_app;--> statement-breakpoint
-- A aplicação cadastra (sempre pendente), pede nova verificação e remove. Trocar de endereço é
-- apagar e cadastrar de novo, para o estado nunca passar de um host a outro.
CREATE FUNCTION app.protege_dominio() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    DECLARE
      v_forjado boolean;
    BEGIN
      IF NOT pg_has_role(current_user, 'imobiliary_app', 'USAGE')
         OR pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
        RETURN NEW;
      END IF;
      IF TG_OP = 'INSERT' THEN
        v_forjado := NEW.status_ssl <> 'pendente' OR NEW.verificado_em IS NOT NULL;
      ELSE
        v_forjado := NEW.host IS DISTINCT FROM OLD.host OR NEW.tipo IS DISTINCT FROM OLD.tipo
          OR (NEW.status_ssl IS DISTINCT FROM OLD.status_ssl
              AND NEW.status_ssl NOT IN ('pendente', 'verificando'))
          OR (NEW.verificado_em IS NOT NULL AND NEW.verificado_em IS DISTINCT FROM OLD.verificado_em);
      END IF;
      IF v_forjado THEN
        RAISE EXCEPTION 'O estado do domínio não pode ser definido por este papel'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.protege_dominio() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER domain_campos_plataforma BEFORE INSERT OR UPDATE ON public.domain
  FOR EACH ROW EXECUTE FUNCTION app.protege_dominio();
