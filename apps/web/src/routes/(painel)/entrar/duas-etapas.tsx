/* eslint-disable @typescript-eslint/only-throw-error -- `throw redirect()` é a API do roteador */
// Ativação do TOTP: opcional para clientes, obrigatória para o admin da plataforma.
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input } from '@imobiliary/ui';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { renderSVG } from 'uqr';
import { z } from 'zod';

import { buscarSessao } from '../../../server/auth/funcoes';
import { DESTINOS } from '../../../server/auth/regras';
import { authClient, useEnvio, type Resposta } from '../-auth/cliente';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Enviar, Erro, Tela } from '../-auth/Tela';
import { textos, validacao } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/entrar/duas-etapas')({
  beforeLoad: async () => {
    const sessao = await buscarSessao();
    if (!sessao) {
      throw redirect({ to: '/entrar', search: { redirecionar: DESTINOS.duasEtapas } });
    }
    return { sessao };
  },
  loader: ({ context }) => context.sessao,
  head: cabecalho(titulos.duasEtapas),
  component: DuasEtapas,
});

type Passo =
  | { nome: 'senha' }
  | { nome: 'codigo'; uri: string; reserva: string[] }
  | { nome: 'reserva'; reserva: string[] }
  | { nome: 'ativada' };

function DuasEtapas() {
  const sessao = Route.useLoaderData();
  const [passo, setPasso] = useState<Passo>({ nome: sessao.doisFatores ? 'ativada' : 'senha' });

  return (
    <Tela titulo={passo.nome === 'reserva' ? textos.guardeCodigos : textos.duasEtapas}>
      {passo.nome === 'senha' && (
        <ComSenha
          acao={textos.ativar}
          pedido={(password) => authClient.twoFactor.enable({ password })}
          aoDarCerto={(dados) => {
            if (dados && 'totpURI' in dados) {
              setPasso({ nome: 'codigo', uri: dados.totpURI, reserva: dados.backupCodes });
            }
          }}
        />
      )}
      {passo.nome === 'codigo' && (
        <Confirmacao
          uri={passo.uri}
          aoDarCerto={() => setPasso({ nome: 'reserva', reserva: passo.reserva })}
        />
      )}
      {passo.nome === 'reserva' && (
        <>
          <ul className="auth-codigos ui-num">
            {passo.reserva.map((codigo) => (
              <li key={codigo}>{codigo}</li>
            ))}
          </ul>
          <a className="ui-button" data-variant="primary" href={DESTINOS.painel}>
            {textos.concluir}
          </a>
        </>
      )}
      {passo.nome === 'ativada' && (
        <>
          <p className="auth-destaque">{textos.duasEtapasAtivada}</p>
          <a className="ui-button" data-variant="primary" href={DESTINOS.painel}>
            {textos.irAoPainel}
          </a>
          {!sessao.adminPlataforma && (
            <ComSenha
              acao={textos.desativar}
              secundaria
              pedido={(password) => authClient.twoFactor.disable({ password })}
              aoDarCerto={() => setPasso({ nome: 'senha' })}
            />
          )}
        </>
      )}
      <Button
        variant="ghost"
        onClick={() => void authClient.signOut().then(() => window.location.assign('/entrar'))}
      >
        {textos.sair}
      </Button>
    </Tela>
  );
}

const Senha = z.object({ password: z.string().min(1, validacao.senhaVazia) });

function ComSenha<T>({
  acao,
  secundaria,
  pedido,
  aoDarCerto,
}: {
  acao: string;
  secundaria?: boolean;
  pedido: (senha: string) => Promise<Resposta<T>>;
  aoDarCerto: (dados: T) => void;
}) {
  const { erro, enviando, enviar } = useEnvio();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(Senha),
    defaultValues: { password: '' },
  });
  const confirmar = handleSubmit(({ password }) => enviar(() => pedido(password), aoDarCerto));

  return (
    <form method="post" noValidate onSubmit={(e) => void confirmar(e)}>
      <Field label={textos.senha} error={formState.errors.password?.message}>
        <Input type="password" autoComplete="current-password" {...register('password')} />
      </Field>
      {erro && <Erro>{erro}</Erro>}
      {secundaria ? (
        <Button type="submit" disabled={enviando}>
          {enviando ? textos.aguarde : acao}
        </Button>
      ) : (
        <Enviar enviando={enviando}>{acao}</Enviar>
      )}
    </form>
  );
}

const Totp = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, validacao.codigo),
});

function Confirmacao({ uri, aoDarCerto }: { uri: string; aoDarCerto: () => void }) {
  const { erro, enviando, enviar } = useEnvio();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(Totp),
    defaultValues: { code: '' },
  });
  const confirmar = handleSubmit(({ code }) =>
    enviar(() => authClient.twoFactor.verifyTotp({ code }), aoDarCerto),
  );
  const chave = new URL(uri).searchParams.get('secret') ?? '';

  return (
    <>
      {/* Gerado no navegador: o segredo não vai a serviço nenhum. */}
      <img
        className="auth-qr"
        width={220}
        height={220}
        alt={textos.qr}
        src={`data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(uri))}`}
      />
      <p className="auth-destaque">
        {textos.chave}: <code data-testid="chave-totp">{chave}</code>
      </p>
      <form method="post" noValidate onSubmit={(e) => void confirmar(e)}>
        <Field label={textos.codigo} error={formState.errors.code?.message}>
          <Input inputMode="numeric" autoComplete="one-time-code" {...register('code')} />
        </Field>
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{textos.confirmar}</Enviar>
      </form>
    </>
  );
}
