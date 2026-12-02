// Passo final do cadastro: a organização (autônomo ou imobiliária). Vem depois do e-mail
// confirmado e da primeira entrada, para ninguém reservar endereço com e-mail alheio.
import { zodResolver } from '@hookform/resolvers/zod';
import { Uf } from '@imobiliary/shared/contracts';
import { Field, Input, SegmentedControl, Select } from '@imobiliary/ui';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { DESTINOS, destinoSeguro } from '../../../server/auth/regras';
import { NovaOrganizacao } from '../../../server/org/entradas';
import { criarMinhaOrganizacao } from '../../../server/org/funcoes';
import { cabecalho } from '../-auth/cabecalho';
import { titulosOrg } from '../-titulos';
import { Enviar, Erro, Tela } from '../-auth/Tela';
import { textos } from '../-auth/textos';
import { textosOrg } from '../-org/textos';
import { useFuncao } from '../-org/useFuncao';
import { sair } from '../-pwa/sair';

export const Route = createFileRoute('/(painel)/cadastro/organizacao')({
  validateSearch: (busca: Record<string, unknown>): { redirecionar?: string } => ({
    ...(typeof busca.redirecionar === 'string' && { redirecionar: busca.redirecionar }),
  }),
  head: cabecalho(titulosOrg.criarTitulo),
  component: CriarOrganizacao,
});

const TIPOS = [
  { value: 'autonomo', label: textosOrg.autonomo },
  { value: 'imobiliaria', label: textosOrg.imobiliaria },
] as const;
const UFS = [...Uf.options].sort().map((uf) => ({ value: uf, label: uf }));

function CriarOrganizacao() {
  const { redirecionar } = Route.useSearch();
  const { painel } = Route.useRouteContext();
  const { erro, enviando, chamar } = useFuncao();
  const { register, handleSubmit, control, formState } = useForm({
    resolver: zodResolver(NovaOrganizacao),
    defaultValues: {
      tipo: 'autonomo',
      nome: painel?.sessao.nome.slice(0, 80) ?? '',
      creciNumero: '',
    },
  });
  const tipo = useWatch({ control, name: 'tipo' });
  const { errors } = formState;

  // Conta nova segue para o onboarding (E09-03); quem vinha de um endereço específico volta a ele.
  const pedido = destinoSeguro(redirecionar);
  const destino = pedido === DESTINOS.painel ? '/onboarding' : pedido;
  const criar = handleSubmit((data) => chamar(() => criarMinhaOrganizacao({ data }), destino));

  return (
    <Tela titulo={textosOrg.criarTitulo}>
      <form method="post" noValidate onSubmit={(e) => void criar(e)}>
        <Controller
          control={control}
          name="tipo"
          render={({ field }) => (
            <SegmentedControl
              label={textosOrg.tipo}
              options={TIPOS}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        />
        <Field
          label={tipo === 'imobiliaria' ? textosOrg.nomeImobiliaria : textosOrg.nomeAutonomo}
          error={errors.nome?.message}
        >
          <Input autoComplete="organization" {...register('nome')} />
        </Field>
        <Field label={textosOrg.creci} error={errors.creciNumero?.message}>
          <Input inputMode="numeric" {...register('creciNumero')} />
        </Field>
        <Field label={textosOrg.uf} error={errors.creciUf?.message}>
          <Controller
            control={control}
            name="creciUf"
            render={({ field }) => (
              <Select
                options={UFS}
                placeholder={textosOrg.escolhaUf}
                value={field.value ?? ''}
                onValueChange={field.onChange}
              />
            )}
          />
        </Field>
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{textosOrg.continuar}</Enviar>
      </form>
      <nav className="auth-links">
        {painel?.atual && <Link to="/painel">{textos.voltar}</Link>}
        <button type="button" className="auth-elo" onClick={() => void sair()}>
          {textos.sair}
        </button>
      </nav>
    </Tela>
  );
}
