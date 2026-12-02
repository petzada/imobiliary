DROP TRIGGER domain_campos_plataforma ON public.domain;
DROP FUNCTION app.protege_dominio();
GRANT INSERT, UPDATE ON public.subscription, public.invoice TO imobiliary_app;
