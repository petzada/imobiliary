// Passo 2: CRECI. F ou J sai do tipo da conta. Depois de uma recusa, mostra o motivo; gravar
// devolve a conta para a fila. Já aprovado, avisa que a troca pede nova validação.
import { zodResolver } from '@hookform/resolvers/zod';
import { Creci as EsquemaDoCreci, Uf } from '@imobiliary/shared/contracts';
import { Field, Input, Select } from '@imobiliary/ui';
import { Controller, useForm } from 'react-hook-form';

import { orgUpdate } from '../../../../server/org/functions';
import { Enviar, Erro } from '../../-auth/Tela';
import { useFuncao } from '../../-org/useFuncao';
import { textosOnboarding as t } from '../-textos';
import type { PropsDoPasso } from './Onboarding';
import { Passo } from './Passo';

const Dados = EsquemaDoCreci.pick({ numero: true, uf: true });
const UFS = [...Uf.options].sort().map((uf) => ({ value: uf, label: uf }));

export function Creci({ estado, seguinte, ...passo }: PropsDoPasso) {
  const { erro, enviando, chamar } = useFuncao();
  const { numero, uf, tipo } = estado.creci;
  const { register, handleSubmit, control, formState } = useForm({
    resolver: zodResolver(Dados),
    defaultValues: { numero, uf },
  });

  const salvar = handleSubmit((dados) =>
    chamar(() => orgUpdate({ data: { creci: { ...dados, tipo } } }), seguinte),
  );

  return (
    <Passo titulo={t.creci} {...passo}>
      {estado.situacao.estado === 'recusado' && (
        <p className="onboarding-recusa">{t.recusa(estado.situacao.motivo)}</p>
      )}
      {estado.situacao.estado === 'aprovado' && <p className="onboarding-recusa">{t.trocaPausa}</p>}
      <form method="post" noValidate onSubmit={(e) => void salvar(e)}>
        <Field label={t.creciDoTipo(tipo)} error={formState.errors.numero?.message}>
          <Input inputMode="numeric" {...register('numero')} />
        </Field>
        <Field label={t.uf} error={formState.errors.uf?.message}>
          <Controller
            control={control}
            name="uf"
            render={({ field }) => (
              <Select options={UFS} value={field.value} onValueChange={field.onChange} />
            )}
          />
        </Field>
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{t.continuar}</Enviar>
      </form>
    </Passo>
  );
}
