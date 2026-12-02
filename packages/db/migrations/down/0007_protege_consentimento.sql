DROP TRIGGER consent_prova ON public.consent;
DROP FUNCTION app.protege_consentimento();
ALTER TABLE "consent" DROP CONSTRAINT "consent_ip_hash_chk";
