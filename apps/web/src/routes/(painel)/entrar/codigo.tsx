import { zodResolver } from '@hookform/resolvers/zod';
import { Field, Input } from '@imobiliary/ui';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { continuarEm } from '../../../server/auth/regras';
import { authClient, useEnvio } from '../-auth/cliente';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Enviar, Erro, Tela } from '../-auth/Tela';
import { textos, validacao } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/entrar/codigo')({
  validateSearch: (busca: Record<string, unknown>): { redirecionar?: string } => ({
    ...(typeof busca.redirecionar === 'string' && { redirecionar: busca.redirecionar }),
  }),
  head: cabecalho(titulos.codigoTitulo),
  component: Codigo,
});

const DoAplicativo = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, validacao.codigo),
});
const DeReserva = z.object({ code: z.string().trim().min(1, validacao.reserva) });

function Codigo() {
  const { redirecionar } = Route.useSearch();
  const { erro, enviando, enviar } = useEnvio();
  const [reserva, setReserva] = useState(false);
  const { register, handleSubmit, reset, formState } = useForm({
    resolver: zodResolver(reserva ? DeReserva : DoAplicativo),
    defaultValues: { code: '' },
  });

  const confirmar = handleSubmit(({ code }) =>
    enviar(
      () =>
        reserva
          ? authClient.twoFactor.verifyBackupCode({ code })
          : authClient.twoFactor.verifyTotp({ code }),
      () => window.location.assign(continuarEm(redirecionar)),
    ),
  );

  return (
    <Tela titulo={textos.codigoTitulo}>
      <form method="post" noValidate onSubmit={(e) => void confirmar(e)}>
        <Field
          label={reserva ? textos.codigoReserva : textos.codigo}
          error={formState.errors.code?.message}
        >
          <Input
            inputMode={reserva ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            {...register('code')}
          />
        </Field>
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{textos.confirmar}</Enviar>
      </form>
      <div className="auth-links">
        <button
          type="button"
          className="auth-elo"
          onClick={() => {
            reset();
            setReserva(!reserva);
          }}
        >
          {reserva ? textos.usarAplicativo : textos.usarReserva}
        </button>
        <Link to="/entrar">{textos.voltar}</Link>
      </div>
    </Tela>
  );
}
