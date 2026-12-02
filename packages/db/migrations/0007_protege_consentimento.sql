-- Prova de consentimento (E18-01, RNF-31): a data é a do banco e o registrado não se reescreve.
-- Depois de gravado, só dá para revogar (uma vez) e apagar o `ip_hash` (anonimização). O dono do
-- banco (migrações, seed, restauração) fica de fora.
ALTER TABLE "consent" ADD CONSTRAINT "consent_ip_hash_chk" CHECK ("consent"."ip_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
CREATE FUNCTION app.protege_consentimento() RETURNS trigger LANGUAGE plpgsql
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    BEGIN
      IF pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
        RETURN NEW;
      END IF;
      IF TG_OP = 'INSERT' THEN
        IF NEW.revogado_em IS NOT NULL THEN
          RAISE EXCEPTION 'Consentimento não nasce revogado' USING ERRCODE = 'insufficient_privilege';
        END IF;
        NEW.concedido_em := now();
        RETURN NEW;
      END IF;
      IF to_jsonb(NEW) - '{revogado_em,ip_hash}'::text[] IS DISTINCT FROM to_jsonb(OLD) - '{revogado_em,ip_hash}'::text[]
         OR (NEW.ip_hash IS NOT NULL AND NEW.ip_hash IS DISTINCT FROM OLD.ip_hash)
         OR (OLD.revogado_em IS NOT NULL AND NEW.revogado_em IS DISTINCT FROM OLD.revogado_em) THEN
        RAISE EXCEPTION 'Consentimento registrado não se altera' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF OLD.revogado_em IS NULL AND NEW.revogado_em IS NOT NULL THEN
        NEW.revogado_em := now();
      END IF;
      RETURN NEW;
    END
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.protege_consentimento() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER consent_prova BEFORE INSERT OR UPDATE ON public.consent
  FOR EACH ROW EXECUTE FUNCTION app.protege_consentimento();
