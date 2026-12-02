// Confirmação de uma decisão. O CRECI mostrado aqui vai junto: se ele mudou no banco, nada é
// gravado e a fila é relida.
import { zodResolver } from '@hookform/resolvers/zod';
import type { FnOutput } from '@imobiliary/shared/contracts';
import { formatCreci } from '@imobiliary/shared/format';
import { Button, Field, Modal, Textarea } from '@imobiliary/ui';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { isApiFailure } from '../../../api-error';
import { decidirCreciNaFila } from '../../../server/admin/creci-funcoes';
import { SEM_CONEXAO } from '../../(painel)/-auth/textos';
import { textosDaFila as t } from './textos';

export type Item = FnOutput<'admin.creciQueue'>['itens'][number];
export type Tipo = 'aprovado' | 'recusado';

/** `rever`: houve tentativa sem confirmação, então a fila precisa ser relida. */
export type Fim = { aviso: string } | 'rever' | 'desistiu';

const FORMULARIOS = {
  aprovado: z.object({ motivo: z.string() }),
  recusado: z.object({ motivo: z.string().trim().min(1, t.semMotivo).max(500, t.motivoLongo) }),
};

export function Decisao({
  item,
  tipo,
  aoFechar,
}: {
  item: Item;
  tipo: Tipo;
  aoFechar: (fim: Fim) => void;
}) {
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(FORMULARIOS[tipo]),
    defaultValues: { motivo: '' },
  });
  const [erro, setErro] = useState<string>();
  const [enviando, setEnviando] = useState(false);
  const tentou = useRef(false);
  const aprovar = tipo === 'aprovado';
  const { orgId, nome, creci } = item;

  const decidir = handleSubmit(async ({ motivo }) => {
    setErro(undefined);
    setEnviando(true);
    tentou.current = true;
    try {
      await decidirCreciNaFila({
        data: {
          visto: creci,
          decisao: aprovar
            ? { orgId, decisao: 'aprovado' }
            : { orgId, decisao: 'recusado', motivo },
        },
      });
      aoFechar({ aviso: aprovar ? t.aprovado(nome) : t.recusado(nome) });
    } catch (falha) {
      // O que estava na tela não vale mais (CRECI trocado, já aprovado): relê a fila.
      if (isApiFailure(falha) && falha.body.code === 'conflito') {
        aoFechar({ aviso: falha.body.message });
        return;
      }
      // Fila de avisos fora do ar: repetir a mesma decisão só reenvia o aviso.
      setErro(isApiFailure(falha) ? falha.body.message : SEM_CONEXAO);
      setEnviando(false);
    }
  });

  return (
    <Modal
      open
      onOpenChange={(aberto) => {
        if (!aberto && !enviando) aoFechar(tentou.current ? 'rever' : 'desistiu');
      }}
      title={aprovar ? t.aprovarTitulo : t.recusarTitulo}
    >
      <form className="admin-decisao" method="post" noValidate onSubmit={(e) => void decidir(e)}>
        <p>
          {nome}
          <br />
          <strong className="ui-num">{formatCreci(creci)}</strong>
        </p>
        {!aprovar && (
          <Field label={t.motivo} error={formState.errors.motivo?.message}>
            <Textarea maxLength={500} {...register('motivo')} />
          </Field>
        )}
        {erro && (
          <p className="ui-error" role="alert">
            {erro}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={enviando}>
          {enviando ? t.aguarde : aprovar ? t.aprovar : t.recusar}
        </Button>
      </form>
    </Modal>
  );
}
