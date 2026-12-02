CREATE TYPE "public"."ai_tipo" AS ENUM('texto', 'fotos');--> statement-breakpoint
CREATE TYPE "public"."assinatura_status" AS ENUM('pendente', 'ativa', 'inadimplente', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."aviso_canal" AS ENUM('whatsapp', 'email', 'push');--> statement-breakpoint
CREATE TYPE "public"."aviso_status" AS ENUM('pendente', 'enviado', 'entregue', 'falhou');--> statement-breakpoint
CREATE TYPE "public"."cobertura_status" AS ENUM('fila', 'gerando', 'publicado', 'erro');--> statement-breakpoint
CREATE TYPE "public"."cobranca_ciclo" AS ENUM('mensal', 'anual');--> statement-breakpoint
CREATE TYPE "public"."comodo" AS ENUM('fachada', 'sala', 'cozinha', 'quarto', 'suite', 'banheiro', 'varanda', 'area_gourmet', 'area_servico', 'escritorio', 'garagem', 'quintal', 'piscina', 'area_lazer', 'vista', 'planta', 'outro');--> statement-breakpoint
CREATE TYPE "public"."consentimento_finalidade" AS ENUM('contato', 'marketing', 'aviso_whatsapp', 'termos', 'dpa');--> statement-breakpoint
CREATE TYPE "public"."convite_status" AS ENUM('pending', 'accepted', 'rejected', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."creci_decisao" AS ENUM('aprovado', 'recusado');--> statement-breakpoint
CREATE TYPE "public"."creci_tipo" AS ENUM('F', 'J');--> statement-breakpoint
CREATE TYPE "public"."denuncia_motivo" AS ENUM('indisponivel', 'informacao_errada', 'suspeita_golpe');--> statement-breakpoint
CREATE TYPE "public"."denuncia_status" AS ENUM('aberta', 'resolvida', 'arquivada');--> statement-breakpoint
CREATE TYPE "public"."dominio_status" AS ENUM('pendente', 'verificando', 'ativo', 'erro');--> statement-breakpoint
CREATE TYPE "public"."dominio_tipo" AS ENUM('subdominio', 'proprio');--> statement-breakpoint
CREATE TYPE "public"."evento_uso" AS ENUM('vitrine_view', 'listing_open', 'contact_click', 'share');--> statement-breakpoint
CREATE TYPE "public"."export_tipo" AS ENUM('completa', 'feed');--> statement-breakpoint
CREATE TYPE "public"."fatura_status" AS ENUM('pendente', 'paga', 'vencida', 'cancelada', 'estornada');--> statement-breakpoint
CREATE TYPE "public"."feed_formato" AS ENUM('vrsync');--> statement-breakpoint
CREATE TYPE "public"."finalidade" AS ENUM('venda', 'locacao');--> statement-breakpoint
CREATE TYPE "public"."forma_pagamento" AS ENUM('pix', 'boleto', 'cartao');--> statement-breakpoint
CREATE TYPE "public"."foto_status" AS ENUM('enviando', 'processando', 'pronta', 'erro');--> statement-breakpoint
CREATE TYPE "public"."imovel_tipo" AS ENUM('apartamento', 'casa', 'sobrado', 'terreno', 'comercial');--> statement-breakpoint
CREATE TYPE "public"."import_item_status" AS ENUM('importado', 'aviso', 'erro');--> statement-breakpoint
CREATE TYPE "public"."import_origem" AS ENUM('xml', 'url', 'csv');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('pendente', 'processando', 'concluido', 'erro');--> statement-breakpoint
CREATE TYPE "public"."lead_evento_tipo" AS ENUM('criacao', 'status', 'nota', 'atribuicao', 'aviso', 'visita', 'desbloqueio');--> statement-breakpoint
CREATE TYPE "public"."lead_origem" AS ENUM('whatsapp', 'visita', 'localizacao');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('novo', 'em_atendimento', 'visita_marcada', 'perdido', 'fechado');--> statement-breakpoint
CREATE TYPE "public"."listing_status" AS ENUM('rascunho', 'publicado', 'pausado', 'reservado', 'vendido', 'alugado');--> statement-breakpoint
CREATE TYPE "public"."nivel_localizacao" AS ENUM('exata', 'rua', 'aproximada');--> statement-breakpoint
CREATE TYPE "public"."org_tipo" AS ENUM('autonomo', 'imobiliaria');--> statement-breakpoint
CREATE TYPE "public"."papel" AS ENUM('owner', 'admin', 'corretor', 'assistente');--> statement-breakpoint
CREATE TYPE "public"."pedido_titular_status" AS ENUM('aguardando_verificacao', 'aberto', 'resolvido', 'recusado');--> statement-breakpoint
CREATE TYPE "public"."pedido_titular_tipo" AS ENUM('acesso', 'correcao', 'exclusao', 'portabilidade');--> statement-breakpoint
CREATE TYPE "public"."plano" AS ENUM('corretor', 'imobiliaria');--> statement-breakpoint
CREATE TYPE "public"."poi_categoria" AS ENUM('estacao', 'escola', 'saude', 'mercado', 'parque', 'shopping');--> statement-breakpoint
CREATE TYPE "public"."regra_leads" AS ENUM('responsavel', 'rodizio');--> statement-breakpoint
CREATE TYPE "public"."status_conta" AS ENUM('em_validacao', 'teste', 'ativa', 'inadimplente', 'cancelada', 'suspensa');--> statement-breakpoint
CREATE TYPE "public"."titular_tipo" AS ENUM('lead', 'usuario', 'org');--> statement-breakpoint
CREATE TYPE "public"."visita_periodo" AS ENUM('manha', 'tarde', 'noite');--> statement-breakpoint
CREATE TYPE "public"."visita_status" AS ENUM('solicitada', 'agendada', 'confirmada', 'cancelada', 'realizada');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"email" text NOT NULL,
	"papel" "papel" DEFAULT 'corretor' NOT NULL,
	"token" text,
	"status" "convite_status" DEFAULT 'pending' NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"convidado_por" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "membership" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"papel" "papel" DEFAULT 'corretor' NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"rodizio" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"tipo" "org_tipo" DEFAULT 'autonomo' NOT NULL,
	"nome" text NOT NULL,
	"nome_vitrine" text,
	"slug" text NOT NULL,
	"creci_numero" text,
	"creci_uf" text,
	"creci_tipo" "creci_tipo",
	"creci_validado_em" timestamp with time zone,
	"logo" text,
	"marca_dagua" boolean DEFAULT false NOT NULL,
	"regra_leads" "regra_leads" DEFAULT 'responsavel' NOT NULL,
	"corretor_ve_carteira" boolean DEFAULT false NOT NULL,
	"beta" boolean DEFAULT false NOT NULL,
	"plano_id" text,
	"status_conta" "status_conta" DEFAULT 'em_validacao' NOT NULL,
	"teste_termina_em" timestamp with time zone,
	"import_feed_url" text,
	"metadata" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"active_organization_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "two_factor" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"failed_verification_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"email_verificado" boolean DEFAULT false NOT NULL,
	"avatar" text,
	"telefone" text,
	"creci" text,
	"creci_uf" text,
	"bio" text,
	"bairros_atendidos" text[] DEFAULT '{}'::text[] NOT NULL,
	"redes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"aviso_whatsapp_optin" boolean DEFAULT false NOT NULL,
	"preferencias_notificacao" jsonb,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"admin_plataforma" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_bio_tamanho" CHECK (char_length("user"."bio") <= 280)
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cep_cache" (
	"chave" text PRIMARY KEY NOT NULL,
	"resultado" jsonb NOT NULL,
	"fonte" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "geocode_cache" (
	"chave" text PRIMARY KEY NOT NULL,
	"resultado" jsonb NOT NULL,
	"fonte" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipality_coverage" (
	"codigo_ibge" text PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"uf" text NOT NULL,
	"status" "cobertura_status" DEFAULT 'fila' NOT NULL,
	"versao" text,
	"erro" text,
	"publicado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "neighborhood" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nome" text NOT NULL,
	"cidade" text NOT NULL,
	"codigo_ibge" text NOT NULL,
	"geom" geometry(Geometry,4326) NOT NULL,
	"versao" text,
	CONSTRAINT "neighborhood_geom_tipo" CHECK (GeometryType("neighborhood"."geom") IN ('POINT', 'MULTIPOLYGON'))
);
--> statement-breakpoint
CREATE TABLE "poi" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"categoria" "poi_categoria" NOT NULL,
	"nome" text NOT NULL,
	"geom" geometry(Point,4326) NOT NULL,
	"fonte" text NOT NULL,
	"versao" text NOT NULL,
	"codigo_ibge" text
);
--> statement-breakpoint
CREATE TABLE "street_segment" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"nome" text NOT NULL,
	"classe" text NOT NULL,
	"geom" geometry(LineString,4326) NOT NULL,
	"codigo_ibge" text NOT NULL,
	"versao" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"responsavel_id" text NOT NULL,
	"codigo" text NOT NULL,
	"slug" text DEFAULT 'imovel' NOT NULL,
	"status" "listing_status" DEFAULT 'rascunho' NOT NULL,
	"finalidade" "finalidade",
	"tipo" "imovel_tipo",
	"titulo" text,
	"descricao" text,
	"preco" numeric(15, 2),
	"condominio" numeric(15, 2),
	"iptu_anual" numeric(15, 2),
	"area_util" numeric(12, 2),
	"area_total" numeric(12, 2),
	"quartos" smallint,
	"suites" smallint,
	"banheiros" smallint,
	"vagas" smallint,
	"andar" smallint,
	"pavimentos" smallint,
	"ano" smallint,
	"aceita_pet" boolean,
	"mobiliado" boolean,
	"caracteristicas" text[] DEFAULT '{}'::text[] NOT NULL,
	"tour_url" text,
	"cep" text,
	"rua" text,
	"numero" text,
	"complemento" text,
	"bairro" text,
	"cidade" text,
	"codigo_ibge" text,
	"geom" geometry(Point,4326),
	"nivel_localizacao" "nivel_localizacao" DEFAULT 'aproximada' NOT NULL,
	"geom_publica" geometry(Point,4326),
	"localizacao_confirmada_em" timestamp with time zone,
	"building_ref" text,
	"import_fonte" "import_origem",
	"import_id_externo" text,
	"publicado_em" timestamp with time zone,
	"confirmado_em" timestamp with time zone,
	"alerta_disponibilidade_em" timestamp with time zone,
	"vendido_em" timestamp with time zone,
	"excluido_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"busca" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('portuguese'::regconfig, public.f_unaccent(coalesce(titulo, ''))), 'A') || setweight(to_tsvector('portuguese'::regconfig, public.f_unaccent(coalesce(bairro, '') || ' ' || coalesce(cidade, ''))), 'B') || setweight(to_tsvector('portuguese'::regconfig, public.f_unaccent(coalesce(descricao, ''))), 'C')) STORED,
	CONSTRAINT "listing_id_org_uq" UNIQUE("id","org_id"),
	CONSTRAINT "listing_org_codigo_uq" UNIQUE("org_id","codigo"),
	CONSTRAINT "listing_org_import_uq" UNIQUE("org_id","import_fonte","import_id_externo"),
	CONSTRAINT "listing_codigo_formato" CHECK ("listing"."codigo" ~ '^[A-Z0-9]{1,16}$'),
	CONSTRAINT "listing_origem_import_completa" CHECK (("listing"."import_fonte" IS NULL) = ("listing"."import_id_externo" IS NULL)),
	CONSTRAINT "listing_preco_positivo" CHECK ("listing"."preco" > 0),
	CONSTRAINT "listing_valores_nao_negativos" CHECK ("listing"."condominio" >= 0 AND "listing"."iptu_anual" >= 0),
	CONSTRAINT "listing_areas_positivas" CHECK ("listing"."area_util" > 0 AND "listing"."area_total" > 0),
	CONSTRAINT "listing_comodos_nao_negativos" CHECK ("listing"."quartos" >= 0 AND "listing"."suites" >= 0 AND "listing"."banheiros" >= 0 AND "listing"."vagas" >= 0)
);
--> statement-breakpoint
CREATE TABLE "listing_nearby" (
	"org_id" text NOT NULL,
	"listing_id" text NOT NULL,
	"categoria" "poi_categoria" NOT NULL,
	"poi_id" text NOT NULL,
	"distancia_m" integer NOT NULL,
	"versao_poi" text NOT NULL,
	"calculado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listing_nearby_pk" PRIMARY KEY("listing_id","categoria"),
	CONSTRAINT "listing_nearby_distancia_nao_negativa" CHECK ("listing_nearby"."distancia_m" >= 0)
);
--> statement-breakpoint
CREATE TABLE "listing_photo" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"listing_id" text NOT NULL,
	"r2_key" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"capa" boolean DEFAULT false NOT NULL,
	"largura" integer,
	"altura" integer,
	"bytes" integer,
	"tipo_mime" text,
	"phash" text,
	"comodo_ia" "comodo",
	"comodo_editado" "comodo",
	"qualidade_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "foto_status" DEFAULT 'enviando' NOT NULL,
	"erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listing_photo_r2_key_unique" UNIQUE("r2_key"),
	CONSTRAINT "listing_photo_ordem_nao_negativa" CHECK ("listing_photo"."ordem" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lead" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"listing_id" text NOT NULL,
	"nome" text,
	"telefone" text,
	"email" text,
	"origem" "lead_origem" NOT NULL,
	"utm" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"consentimento_marketing" boolean DEFAULT false NOT NULL,
	"consentimento_texto_versao" text,
	"ip_hash" text,
	"status" "lead_status" DEFAULT 'novo' NOT NULL,
	"atribuido_a" text,
	"ultimo_contato_em" timestamp with time zone DEFAULT now() NOT NULL,
	"anonimizado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_id_org_uq" UNIQUE("id","org_id")
);
--> statement-breakpoint
CREATE TABLE "lead_event" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"tipo" "lead_evento_tipo" NOT NULL,
	"autor_id" text,
	"nota" text,
	"dados" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "location_unlock" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"listing_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"sessao_hash" text NOT NULL,
	"ip_hash" text,
	"liberado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"listing_id" text,
	"motivo" "denuncia_motivo" NOT NULL,
	"detalhe" text,
	"status" "denuncia_status" DEFAULT 'aberta' NOT NULL,
	"resolucao" text,
	"resolvido_por" text,
	"ip_hash" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"resolvido_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "visit" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"lead_id" text NOT NULL,
	"listing_id" text NOT NULL,
	"data" date NOT NULL,
	"periodo" "visita_periodo" NOT NULL,
	"horario" time,
	"status" "visita_status" DEFAULT 'solicitada' NOT NULL,
	"token_confirmacao" text,
	"confirmado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visit_token_confirmacao_unique" UNIQUE("token_confirmacao")
);
--> statement-breakpoint
CREATE TABLE "ai_job" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text,
	"listing_id" text,
	"tipo" "ai_tipo" NOT NULL,
	"modelo" text NOT NULL,
	"prompt_versao" text,
	"tokens_entrada" integer DEFAULT 0 NOT NULL,
	"tokens_saida" integer DEFAULT 0 NOT NULL,
	"custo_estimado" numeric(12, 6) DEFAULT 0 NOT NULL,
	"status" "job_status" DEFAULT 'pendente' NOT NULL,
	"resultado" jsonb,
	"erro" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluido_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text,
	"ator_id" text,
	"acao" text NOT NULL,
	"alvo" text,
	"dados" jsonb,
	"ip_hash" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text,
	"titular_tipo" "titular_tipo" NOT NULL,
	"titular_id" text NOT NULL,
	"finalidade" "consentimento_finalidade" NOT NULL,
	"texto_versao" text NOT NULL,
	"concedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"revogado_em" timestamp with time zone,
	"ip_hash" text
);
--> statement-breakpoint
CREATE TABLE "creci_review" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"revisor_id" text,
	"decisao" "creci_decisao" NOT NULL,
	"motivo" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "domain" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"host" text NOT NULL,
	"tipo" "dominio_tipo" NOT NULL,
	"status_ssl" "dominio_status" DEFAULT 'pendente' NOT NULL,
	"erro_motivo" text,
	"cf_hostname_id" text,
	"verificacao" jsonb,
	"verificado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "domain_host_unique" UNIQUE("host")
);
--> statement-breakpoint
CREATE TABLE "export_job" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"criado_por" text,
	"tipo" "export_tipo" NOT NULL,
	"status" "job_status" DEFAULT 'pendente' NOT NULL,
	"r2_key" text,
	"erro" text,
	"expira_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluido_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "feature_flag" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"chave" text NOT NULL,
	"org_id" text,
	"valor" jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feature_flag_uq" UNIQUE NULLS NOT DISTINCT("chave","org_id")
);
--> statement-breakpoint
CREATE TABLE "feed_export" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"formato" "feed_formato" DEFAULT 'vrsync' NOT NULL,
	"token" text NOT NULL,
	"ultima_geracao" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_export_token_unique" UNIQUE("token"),
	CONSTRAINT "feed_export_org_formato_uq" UNIQUE("org_id","formato")
);
--> statement-breakpoint
CREATE TABLE "import_item" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"job_id" text NOT NULL,
	"listing_id" text,
	"id_externo" text,
	"linha" integer,
	"status" "import_item_status" NOT NULL,
	"erros" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_job" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"criado_por" text,
	"origem" "import_origem" NOT NULL,
	"status" "job_status" DEFAULT 'pendente' NOT NULL,
	"url" text,
	"r2_key" text,
	"total" integer DEFAULT 0 NOT NULL,
	"importados" integer DEFAULT 0 NOT NULL,
	"erros" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"concluido_em" timestamp with time zone,
	CONSTRAINT "import_job_id_org_uq" UNIQUE("id","org_id")
);
--> statement-breakpoint
CREATE TABLE "invoice" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"subscription_id" text NOT NULL,
	"asaas_id" text,
	"status" "fatura_status" DEFAULT 'pendente' NOT NULL,
	"valor" numeric(12, 2) NOT NULL,
	"vencimento" date NOT NULL,
	"pago_em" timestamp with time zone,
	"url_fatura" text,
	"url_nfse" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoice_asaas_id_unique" UNIQUE("asaas_id")
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text,
	"user_id" text,
	"lead_id" text,
	"canal" "aviso_canal" NOT NULL,
	"tipo" text NOT NULL,
	"status" "aviso_status" DEFAULT 'pendente' NOT NULL,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"erro" text,
	"externo_id" text,
	"dados" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"enviado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "privacy_request" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text,
	"contato_hash" text NOT NULL,
	"tipo" "pedido_titular_tipo" NOT NULL,
	"status" "pedido_titular_status" DEFAULT 'aguardando_verificacao' NOT NULL,
	"codigo_hash" text,
	"codigo_expira_em" timestamp with time zone,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"prazo_em" timestamp with time zone,
	"resolvido_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscription" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"user_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"chaves" jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscription_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "subscription" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"asaas_id" text,
	"asaas_cliente_id" text,
	"plano" "plano" NOT NULL,
	"ciclo" "cobranca_ciclo" DEFAULT 'mensal' NOT NULL,
	"forma_pagamento" "forma_pagamento",
	"assentos" integer DEFAULT 1 NOT NULL,
	"status" "assinatura_status" DEFAULT 'pendente' NOT NULL,
	"valor" numeric(12, 2) NOT NULL,
	"vencimento" date,
	"periodo_fim" timestamp with time zone,
	"cancelado_em" timestamp with time zone,
	"cancelamento_motivo" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_asaas_id_unique" UNIQUE("asaas_id"),
	CONSTRAINT "subscription_id_org_uq" UNIQUE("id","org_id")
);
--> statement-breakpoint
CREATE TABLE "support_grant" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"concedido_por" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_daily" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"org_id" text NOT NULL,
	"listing_id" text,
	"dia" date NOT NULL,
	"evento" "evento_uso" NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_daily_uq" UNIQUE NULLS NOT DISTINCT("org_id","listing_id","dia","evento")
);
--> statement-breakpoint
CREATE TABLE "webhook_event" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"fonte" text NOT NULL,
	"evento_id" text NOT NULL,
	"recebido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"processado_em" timestamp with time zone,
	CONSTRAINT "webhook_event_uq" UNIQUE("fonte","evento_id")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_convidado_por_user_id_fk" FOREIGN KEY ("convidado_por") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_responsavel_id_user_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_nearby" ADD CONSTRAINT "listing_nearby_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_nearby" ADD CONSTRAINT "listing_nearby_poi_id_poi_id_fk" FOREIGN KEY ("poi_id") REFERENCES "public"."poi"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_nearby" ADD CONSTRAINT "listing_nearby_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_photo" ADD CONSTRAINT "listing_photo_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_photo" ADD CONSTRAINT "listing_photo_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_atribuido_a_user_id_fk" FOREIGN KEY ("atribuido_a") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_event" ADD CONSTRAINT "lead_event_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_event" ADD CONSTRAINT "lead_event_autor_id_user_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_event" ADD CONSTRAINT "lead_event_lead_fk" FOREIGN KEY ("lead_id","org_id") REFERENCES "public"."lead"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_unlock" ADD CONSTRAINT "location_unlock_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_unlock" ADD CONSTRAINT "location_unlock_lead_fk" FOREIGN KEY ("lead_id","org_id") REFERENCES "public"."lead"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_unlock" ADD CONSTRAINT "location_unlock_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_resolvido_por_user_id_fk" FOREIGN KEY ("resolvido_por") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE set null ("listing_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit" ADD CONSTRAINT "visit_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit" ADD CONSTRAINT "visit_lead_fk" FOREIGN KEY ("lead_id","org_id") REFERENCES "public"."lead"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit" ADD CONSTRAINT "visit_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_job" ADD CONSTRAINT "ai_job_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_job" ADD CONSTRAINT "ai_job_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_job" ADD CONSTRAINT "ai_job_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE set null ("listing_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent" ADD CONSTRAINT "consent_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creci_review" ADD CONSTRAINT "creci_review_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creci_review" ADD CONSTRAINT "creci_review_revisor_id_user_id_fk" FOREIGN KEY ("revisor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "domain" ADD CONSTRAINT "domain_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job" ADD CONSTRAINT "export_job_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_job" ADD CONSTRAINT "export_job_criado_por_user_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_flag" ADD CONSTRAINT "feature_flag_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_export" ADD CONSTRAINT "feed_export_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_item" ADD CONSTRAINT "import_item_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_item" ADD CONSTRAINT "import_item_job_fk" FOREIGN KEY ("job_id","org_id") REFERENCES "public"."import_job"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_item" ADD CONSTRAINT "import_item_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE set null ("listing_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_job" ADD CONSTRAINT "import_job_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_job" ADD CONSTRAINT "import_job_criado_por_user_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_subscription_fk" FOREIGN KEY ("subscription_id","org_id") REFERENCES "public"."subscription"("id","org_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_lead_fk" FOREIGN KEY ("lead_id","org_id") REFERENCES "public"."lead"("id","org_id") ON DELETE set null ("lead_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request" ADD CONSTRAINT "privacy_request_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscription" ADD CONSTRAINT "push_subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_grant" ADD CONSTRAINT "support_grant_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_grant" ADD CONSTRAINT "support_grant_concedido_por_user_id_fk" FOREIGN KEY ("concedido_por") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_daily" ADD CONSTRAINT "usage_daily_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_daily" ADD CONSTRAINT "usage_daily_listing_fk" FOREIGN KEY ("listing_id","org_id") REFERENCES "public"."listing"("id","org_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "account_provedor_uq" ON "account" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "invitation_org_idx" ON "invitation" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "invitation_email_idx" ON "invitation" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_org_user_uq" ON "membership" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "membership_user_idx" ON "membership" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_user_idx" ON "two_factor" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_secret_idx" ON "two_factor" USING btree ("secret");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "municipality_coverage_status_idx" ON "municipality_coverage" USING btree ("status","criado_em");--> statement-breakpoint
CREATE INDEX "neighborhood_geom_gist" ON "neighborhood" USING gist ("geom");--> statement-breakpoint
CREATE INDEX "neighborhood_municipio_idx" ON "neighborhood" USING btree ("codigo_ibge");--> statement-breakpoint
CREATE INDEX "neighborhood_nome_trgm" ON "neighborhood" USING gin (public.f_unaccent("nome") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "poi_geom_gist" ON "poi" USING gist ("geom");--> statement-breakpoint
CREATE INDEX "poi_categoria_idx" ON "poi" USING btree ("categoria");--> statement-breakpoint
CREATE INDEX "poi_municipio_idx" ON "poi" USING btree ("codigo_ibge","versao");--> statement-breakpoint
CREATE INDEX "street_segment_geom_gist" ON "street_segment" USING gist ("geom");--> statement-breakpoint
CREATE INDEX "street_segment_municipio_idx" ON "street_segment" USING btree ("codigo_ibge","versao");--> statement-breakpoint
CREATE INDEX "street_segment_nome_trgm" ON "street_segment" USING gin (public.f_unaccent("nome") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "listing_geom_gist" ON "listing" USING gist ("geom");--> statement-breakpoint
CREATE INDEX "listing_geom_publica_gist" ON "listing" USING gist ("geom_publica");--> statement-breakpoint
CREATE INDEX "listing_filtros_idx" ON "listing" USING btree ("org_id","status","finalidade","tipo","preco");--> statement-breakpoint
CREATE INDEX "listing_responsavel_idx" ON "listing" USING btree ("responsavel_id");--> statement-breakpoint
CREATE INDEX "listing_municipio_idx" ON "listing" USING btree ("codigo_ibge");--> statement-breakpoint
CREATE INDEX "listing_ciclo_idx" ON "listing" USING btree ("status","confirmado_em");--> statement-breakpoint
CREATE INDEX "listing_busca_gin" ON "listing" USING gin ("busca");--> statement-breakpoint
CREATE INDEX "listing_bairro_trgm" ON "listing" USING gin (public.f_unaccent("bairro") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "listing_rua_trgm" ON "listing" USING gin (public.f_unaccent("rua") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "listing_nearby_poi_idx" ON "listing_nearby" USING btree ("poi_id");--> statement-breakpoint
CREATE INDEX "listing_photo_ordem_idx" ON "listing_photo" USING btree ("listing_id","ordem");--> statement-breakpoint
CREATE UNIQUE INDEX "listing_photo_capa_uq" ON "listing_photo" USING btree ("listing_id") WHERE "listing_photo"."capa";--> statement-breakpoint
CREATE INDEX "lead_org_criado_idx" ON "lead" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "lead_org_status_idx" ON "lead" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "lead_listing_idx" ON "lead" USING btree ("listing_id");--> statement-breakpoint
CREATE INDEX "lead_atribuido_idx" ON "lead" USING btree ("atribuido_a");--> statement-breakpoint
CREATE INDEX "lead_retencao_idx" ON "lead" USING btree ("ultimo_contato_em");--> statement-breakpoint
CREATE INDEX "lead_event_lead_idx" ON "lead_event" USING btree ("lead_id","criado_em");--> statement-breakpoint
CREATE INDEX "location_unlock_sessao_idx" ON "location_unlock" USING btree ("listing_id","sessao_hash");--> statement-breakpoint
CREATE INDEX "location_unlock_lead_idx" ON "location_unlock" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "location_unlock_ip_idx" ON "location_unlock" USING btree ("ip_hash","liberado_em");--> statement-breakpoint
CREATE INDEX "report_status_idx" ON "report" USING btree ("status","criado_em");--> statement-breakpoint
CREATE INDEX "report_org_idx" ON "report" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "report_listing_idx" ON "report" USING btree ("listing_id") WHERE "report"."listing_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "visit_org_data_idx" ON "visit" USING btree ("org_id","data");--> statement-breakpoint
CREATE INDEX "visit_lead_idx" ON "visit" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "ai_job_org_idx" ON "ai_job" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "ai_job_listing_idx" ON "ai_job" USING btree ("listing_id");--> statement-breakpoint
CREATE INDEX "audit_log_org_idx" ON "audit_log" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "consent_titular_idx" ON "consent" USING btree ("titular_tipo","titular_id");--> statement-breakpoint
CREATE INDEX "consent_org_idx" ON "consent" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "creci_review_org_idx" ON "creci_review" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "domain_org_idx" ON "domain" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domain_proprio_uq" ON "domain" USING btree ("org_id") WHERE "domain"."tipo" = 'proprio';--> statement-breakpoint
CREATE INDEX "export_job_org_idx" ON "export_job" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "import_item_job_idx" ON "import_item" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "import_job_org_idx" ON "import_job" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "invoice_org_idx" ON "invoice" USING btree ("org_id","vencimento");--> statement-breakpoint
CREATE INDEX "notification_org_idx" ON "notification" USING btree ("org_id","criado_em");--> statement-breakpoint
CREATE INDEX "notification_user_idx" ON "notification" USING btree ("user_id","criado_em");--> statement-breakpoint
CREATE INDEX "notification_status_idx" ON "notification" USING btree ("status");--> statement-breakpoint
CREATE INDEX "notification_externo_idx" ON "notification" USING btree ("externo_id");--> statement-breakpoint
CREATE INDEX "privacy_request_contato_idx" ON "privacy_request" USING btree ("contato_hash");--> statement-breakpoint
CREATE INDEX "privacy_request_org_idx" ON "privacy_request" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX "push_subscription_user_idx" ON "push_subscription" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "subscription_org_idx" ON "subscription" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "support_grant_org_idx" ON "support_grant" USING btree ("org_id","expira_em");
