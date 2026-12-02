// Equipe da imobiliária (E12-01): assentos, convites e remoção com reatribuição.
import { zodResolver } from '@hookform/resolvers/zod';
import { teamFns, type Invitation, type OrgDetail } from '@imobiliary/shared/contracts';
import { formatDate } from '@imobiliary/shared/format';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  NoPermission,
  OfflineBanner,
  SegmentedControl,
  Select,
  Spinner,
  userIcon,
} from '@imobiliary/ui';
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { ehGestor, ehPapelAtivo } from '../../../server/org/papeis';
import { contarAssentos } from '../../../server/team/assentos';
import { teamInvite, teamRemove } from '../../../server/team/functions';
import { cabecalho } from '../-auth/cabecalho';
import { useHidratado } from '../-auth/Tela';
import equipeCss from './-equipe.css?url';
import { textosEquipe as t } from './-textos';
import { useAcao } from './-useAcao';

const base = cabecalho(t.titulo);

export const Route = createFileRoute('/(painel)/equipe/')({
  loader: async () => {
    const detalhe = await (await import('../../../server/org/functions')).orgGet({ data: {} });
    // A hora vem do carregamento: servidor e navegador marcam os mesmos convites como vencidos.
    return { ...detalhe, agora: new Date().toISOString() };
  },
  head: () => {
    const { meta, links } = base();
    return { meta, links: [...links, { rel: 'stylesheet', href: equipeCss }] };
  },
  pendingComponent: () => (
    <Pagina>
      <Spinner label={t.carregando} />
    </Pagina>
  ),
  errorComponent: Falha,
  component: Equipe,
});

function Pagina({ children }: { children: ReactNode }) {
  const hidratado = useHidratado();
  return (
    <main className="equipe" data-ok="painel/equipe" data-pronto={hidratado || undefined}>
      <OfflineBanner />
      {children}
    </main>
  );
}

function Falha() {
  const router = useRouter();
  return (
    <Pagina>
      <ErrorState size="page" headingLevel={1} onRetry={() => void router.invalidate()} />
    </Pagina>
  );
}

type Pessoa = OrgDetail['membros'][number];

function Equipe() {
  const { organizacao, membros, convites, agora } = Route.useLoaderData();
  const { painel } = Route.useRouteContext();
  const navigate = useNavigate();
  const router = useRouter();
  const hidratado = useHidratado();
  const reenvio = useAcao();
  const [aviso, setAviso] = useState('');
  const [convidando, setConvidando] = useState(false);
  const [saindo, setSaindo] = useState<Pessoa>();

  if (!painel?.atual || !ehGestor(painel.atual.papel)) {
    const voltar = { label: t.inicio, onClick: () => void navigate({ to: '/painel' }) };
    return (
      <Pagina>
        <NoPermission size="page" headingLevel={1} title={t.semPermissao} action={voltar} />
      </Pagina>
    );
  }
  if (organizacao.tipo !== 'imobiliaria') {
    const criar = {
      label: t.criarImobiliaria,
      onClick: () => void navigate({ to: '/cadastro/organizacao' }),
    };
    return (
      <Pagina>
        <EmptyState
          size="page"
          headingLevel={1}
          icon={userIcon}
          title={t.soImobiliaria}
          action={criar}
        />
      </Pagina>
    );
  }

  const ativos = membros.filter((m) => m.vinculo.ativo && ehPapelAtivo(m.vinculo.papel));
  const assentos = contarAssentos(membros.map((m) => m.vinculo));
  const concluir = async (mensagem: string) => {
    setAviso(mensagem);
    await router.invalidate();
  };
  const reenviar = async ({ email, papel }: Invitation) => {
    setAviso('');
    const data = { email, papel: papel === 'admin' ? ('admin' as const) : ('corretor' as const) };
    if (await reenvio.executar(() => teamInvite({ data }))) await concluir(t.conviteEnviado(email));
  };

  return (
    <Pagina>
      <div className="equipe-topo">
        <h1 className="ui-text-subheading">{t.titulo}</h1>
        <Button variant="primary" disabled={!hidratado} onClick={() => setConvidando(true)}>
          {t.convidar}
        </Button>
      </div>
      <p>
        {t.assentos(assentos.cobrados)} · {t.emUso(assentos.ativos)}
      </p>
      <p className="equipe-aviso" role="status">
        {aviso}
      </p>
      {reenvio.erro && (
        <p className="ui-error" role="alert">
          {reenvio.erro}
        </p>
      )}

      <h2 className="ui-text-body-lg">{t.pessoas}</h2>
      <ul>
        {ativos.map((m) => (
          <li key={m.vinculo.userId}>
            <Card className="equipe-item">
              <div className="equipe-pessoa">
                <strong>{m.nome}</strong>
                <span className="ui-text-caption">{m.email}</span>
                <span className="ui-text-caption">{t.papeis[m.vinculo.papel]}</span>
              </div>
              {m.vinculo.papel !== 'owner' && m.vinculo.userId !== painel.sessao.userId && (
                <Button
                  aria-label={t.removerQuem(m.nome)}
                  disabled={!hidratado}
                  onClick={() => setSaindo(m)}
                >
                  {t.remover}
                </Button>
              )}
            </Card>
          </li>
        ))}
      </ul>

      {convites.length > 0 && (
        <>
          <h2 className="ui-text-body-lg">{t.convites}</h2>
          <ul>
            {convites.map((c) => (
              <li key={c.id}>
                <Card className="equipe-item">
                  <div className="equipe-pessoa">
                    <strong>{c.email}</strong>
                    <span className="ui-text-caption">{t.papeis[c.papel]}</span>
                    <span className="ui-text-caption">
                      {Date.parse(c.expiraEm) <= Date.parse(agora)
                        ? t.vencido
                        : t.vence(formatDate(c.expiraEm))}
                    </span>
                  </div>
                  <Button
                    aria-label={`${t.reenviar}: ${c.email}`}
                    disabled={!hidratado || reenvio.enviando}
                    onClick={() => void reenviar(c)}
                  >
                    {t.reenviar}
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      <Modal open={convidando} onOpenChange={setConvidando} title={t.convidar}>
        <Convidar
          aoEnviar={(email) => {
            setConvidando(false);
            void concluir(t.conviteEnviado(email));
          }}
        />
      </Modal>
      <Modal
        open={Boolean(saindo)}
        onOpenChange={(aberto) => !aberto && setSaindo(undefined)}
        title={saindo ? t.removerQuem(saindo.nome) : t.remover}
      >
        {saindo && (
          <Remover
            pessoa={saindo}
            outras={ativos.filter((m) => m.vinculo.userId !== saindo.vinculo.userId)}
            aoRemover={(imoveis) => {
              setSaindo(undefined);
              void concluir(t.removida(saindo.nome, imoveis));
            }}
          />
        )}
      </Modal>
    </Pagina>
  );
}

const PAPEIS = [
  { value: 'corretor', label: t.papeis.corretor },
  { value: 'admin', label: t.papeis.admin },
] as const;

function Convidar({ aoEnviar }: { aoEnviar: (email: string) => void }) {
  const acao = useAcao();
  const { register, control, handleSubmit, formState } = useForm({
    resolver: zodResolver(teamFns.invite.input),
    defaultValues: { email: '', papel: 'corretor' as const },
  });

  const enviar = handleSubmit(async (data) => {
    if (await acao.executar(() => teamInvite({ data }))) aoEnviar(data.email.toLowerCase());
  });

  return (
    <form className="equipe-form" noValidate onSubmit={(e) => void enviar(e)}>
      <Field label={t.email} error={formState.errors.email?.message}>
        <Input type="email" autoComplete="off" {...register('email')} />
      </Field>
      <Controller
        control={control}
        name="papel"
        render={({ field }) => (
          <SegmentedControl
            label={t.papel}
            options={PAPEIS}
            value={field.value}
            onValueChange={field.onChange}
          />
        )}
      />
      {acao.erro && (
        <p className="ui-error" role="alert">
          {acao.erro}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={acao.enviando}>
        {t.enviarConvite}
      </Button>
    </form>
  );
}

function Remover({
  pessoa,
  outras,
  aoRemover,
}: {
  pessoa: Pessoa;
  outras: Pessoa[];
  aoRemover: (imoveis: number) => void;
}) {
  const acao = useAcao();
  const [novo, setNovo] = useState('');
  const [faltou, setFaltou] = useState(false);

  const remover = async () => {
    if (!novo) return setFaltou(true);
    const data = { userId: pessoa.vinculo.userId, novoResponsavelId: novo };
    let imoveis = 0;
    const ok = await acao.executar(async () => {
      imoveis = (await teamRemove({ data })).imoveisReatribuidos;
    });
    if (ok) aoRemover(imoveis);
  };

  return (
    <form
      className="equipe-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void remover();
      }}
    >
      <Field label={t.novoResponsavel} error={faltou && !novo ? t.escolhaAlguem : undefined}>
        <Select
          options={outras.map((m) => ({ value: m.vinculo.userId, label: m.nome }))}
          placeholder={t.escolha}
          value={novo}
          onValueChange={setNovo}
        />
      </Field>
      {acao.erro && (
        <p className="ui-error" role="alert">
          {acao.erro}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={acao.enviando}>
        {t.remover}
      </Button>
    </form>
  );
}
