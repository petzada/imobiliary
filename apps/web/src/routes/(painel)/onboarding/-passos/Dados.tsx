// Passo 1: nome, WhatsApp, opt-in dos avisos (RF-57) e os aceites que faltam (E18-01).
import { zodResolver } from '@hookform/resolvers/zod';
import { consentCheckbox, type ConsentCheckbox } from '@imobiliary/shared/consent';
import { Checkbox, Field, Input } from '@imobiliary/ui';
import { Controller, useForm, type Control } from 'react-hook-form';
import type { z } from 'zod';

import { DadosPessoais } from '../../../../server/org/entradas';
import { salvarMeusDados } from '../../../../server/org/onboarding-funcoes';
import { Enviar, Erro } from '../../-auth/Tela';
import { useFuncao } from '../../-org/useFuncao';
import { textosOnboarding as t } from '../-textos';
import type { PropsDoPasso } from './Onboarding';
import { Passo } from './Passo';

type Entrada = z.input<typeof DadosPessoais>;
type Saida = z.output<typeof DadosPessoais>;

const AVISO = consentCheckbox('aviso_whatsapp');
const TERMOS = consentCheckbox('termos');
const DPA = consentCheckbox('dpa');

function Aceite({
  control,
  nome,
  caixa,
}: {
  control: Control<Entrada, unknown, Saida>;
  nome: 'avisoWhatsapp' | 'termos' | 'dpa';
  caixa: ConsentCheckbox;
}) {
  return (
    <Controller
      control={control}
      name={nome}
      render={({ field, fieldState }) => (
        <Checkbox
          required={caixa.required}
          checked={field.value !== null}
          // Guarda a versão do texto que a pessoa viu: é ela que prova o aceite.
          onCheckedChange={(marcada) => field.onChange(marcada ? caixa.textoVersao : null)}
          error={fieldState.error?.message}
        >
          {caixa.texto}
        </Checkbox>
      )}
    />
  );
}

export function Dados({ estado, seguinte, ...passo }: PropsDoPasso) {
  const { erro, enviando, chamar } = useFuncao();
  const { register, handleSubmit, control, setError, formState } = useForm<Entrada, unknown, Saida>(
    {
      resolver: zodResolver(DadosPessoais),
      defaultValues: {
        nome: estado.usuario.nome,
        telefone: estado.usuario.telefone,
        termos: null,
        dpa: null,
        avisoWhatsapp: estado.usuario.avisoWhatsapp ? AVISO.textoVersao : null,
      },
    },
  );
  const pedidos = [
    ...(estado.aceites.termos ? [] : [['termos', TERMOS] as const]),
    ...(estado.aceites.dpa ? [] : [['dpa', DPA] as const]),
  ];

  const salvar = handleSubmit((data) => {
    const faltam = pedidos.filter(([nome]) => data[nome] === null);
    for (const [nome] of faltam) setError(nome, { message: t.marque });
    if (faltam.length > 0) return undefined;
    return chamar(() => salvarMeusDados({ data }), seguinte);
  });

  return (
    <Passo titulo={t.dados} {...passo}>
      <form method="post" noValidate onSubmit={(e) => void salvar(e)}>
        <Field label={t.nome} error={formState.errors.nome?.message}>
          <Input autoComplete="name" {...register('nome')} />
        </Field>
        <Field label={t.whatsapp} error={formState.errors.telefone?.message}>
          <Input type="tel" autoComplete="tel-national" {...register('telefone')} />
        </Field>
        <Aceite control={control} nome="avisoWhatsapp" caixa={AVISO} />
        {pedidos.map(([nome, caixa]) => (
          <Aceite key={nome} control={control} nome={nome} caixa={caixa} />
        ))}
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{t.continuar}</Enviar>
      </form>
    </Passo>
  );
}
