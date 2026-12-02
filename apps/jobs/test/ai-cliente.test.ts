// O cliente real com um `fetch` falso: nada sai pela rede e nada é cobrado.
import { FalhaDaIa, pedidoDeTexto } from '@imobiliary/shared/ai';
import { describe, expect, it, vi } from 'vitest';
import { clienteDoAmbiente, modeloDoAmbiente } from '../src/ai/ambiente';
import { clienteAnthropic } from '../src/ai/anthropic';

const mensagem = (extra: object = {}) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-haiku-5-5',
  content: [
    { type: 'thinking', thinking: '', signature: 's' },
    { type: 'text', text: '{"titulo":"T","descricao":"D"}' },
  ],
  stop_reason: 'end_turn',
  usage: { input_tokens: 700, output_tokens: 90 },
  ...extra,
});

function api(status: number, corpo: object) {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify(corpo), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  return { fetch, cliente: clienteAnthropic('chave-de-teste', { fetch }) };
}

const enviado = (fetch: ReturnType<typeof api>['fetch']) => {
  const [url, init] = fetch.mock.calls[0]!;
  return {
    url: url as string,
    headers: new Headers(init?.headers),
    corpo: JSON.parse(init?.body as string) as Record<string, unknown>,
  };
};

const pedido = (modelo: 'claude-haiku-5-5' | 'claude-sonnet-5-5' = 'claude-haiku-5-5') =>
  pedidoDeTexto({ tipo: 'casa', quartos: 3 }, 'direto', modelo);

describe('cliente da Anthropic', () => {
  it('pede ao Haiku com saída estruturada e lê texto e tokens', async () => {
    const { fetch, cliente } = api(200, mensagem());
    const resposta = await cliente.gerar(pedido());

    expect(resposta).toEqual({
      texto: '{"titulo":"T","descricao":"D"}',
      parada: 'fim',
      usos: [
        {
          modelo: 'claude-haiku-5-5',
          entrada: 700,
          saida: 90,
          escritaDeCache: 0,
          leituraDeCache: 0,
        },
      ],
    });
    const { url, corpo } = enviado(fetch);
    expect(url).toContain('/v1/messages');
    expect(corpo).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 3000,
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    for (const proibido of ['temperature', 'top_p', 'thinking', 'fallbacks']) {
      expect(corpo).not.toHaveProperty(proibido);
    }
  });

  it('no Sonnet, pede repetição em recusa e soma o uso dos dois modelos', async () => {
    const iteracao = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    const { fetch, cliente } = api(
      200,
      mensagem({
        model: 'claude-sonnet-5',
        content: [
          { type: 'text', text: 'resposta pela metade' },
          {
            type: 'fallback',
            from: { model: 'claude-sonnet-5-5' },
            to: { model: 'claude-sonnet-5' },
          },
          { type: 'text', text: '{"ok":true}' },
        ],
        usage: {
          input_tokens: 700,
          output_tokens: 90,
          iterations: [
            {
              type: 'message',
              model: 'claude-sonnet-5-5',
              input_tokens: 700,
              output_tokens: 10,
              ...iteracao,
            },
            {
              type: 'fallback_message',
              model: 'claude-sonnet-5',
              input_tokens: 700,
              output_tokens: 90,
              ...iteracao,
            },
          ],
        },
      }),
    );
    const resposta = await cliente.gerar(pedido('claude-sonnet-5-5'));
    expect(resposta.texto).toBe('{"ok":true}');
    expect(resposta.usos.map((u) => [u.modelo, u.saida])).toEqual([
      ['claude-sonnet-5-5', 10],
      ['claude-sonnet-5', 90],
    ]);
    const { headers, corpo } = enviado(fetch);
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(corpo.fallbacks).toEqual([{ model: 'claude-sonnet-5' }]);
  });

  it.each([
    ['refusal', 'recusa'],
    ['max_tokens', 'limite'],
  ])('parada %s vira %s', async (stop_reason, parada) => {
    const { cliente } = api(200, mensagem({ stop_reason }));
    expect(await cliente.gerar(pedido())).toMatchObject({ parada });
  });

  it.each([
    [400, 'nao', false],
    [401, 'nao', false],
    [429, 'nao', true],
    [529, 'nao', true],
    [504, 'talvez', true],
  ])(
    'HTTP %i: cobrança %s, temporária %s, uma só tentativa',
    async (status, cobranca, temporaria) => {
      const erro = { type: 'error', error: { type: 'x', message: 'eco do pedido: Santo André' } };
      const { fetch, cliente } = api(status, erro);
      const falha = await cliente.gerar(pedido()).catch((e: unknown) => e);
      expect(falha).toBeInstanceOf(FalhaDaIa);
      expect(falha).toMatchObject({ cobranca, temporaria });
      expect((falha as Error).message).not.toContain('eco');
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('queda de rede pode ter sido cobrada', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.reject(new TypeError('rede')));
    const cliente = clienteAnthropic('chave-de-teste', { fetch });
    await expect(cliente.gerar(pedido())).rejects.toMatchObject({
      cobranca: 'talvez',
      temporaria: true,
    });
  });
});

describe('configuração', () => {
  it('sem chave e sem permissão para o gravado, não há cliente', async () => {
    expect(clienteDoAmbiente({})).toBeUndefined();
    const gravado = clienteDoAmbiente({ AI_SEM_CHAVE: 'gravado' });
    await expect(gravado?.gerar(pedido())).resolves.toMatchObject({ parada: 'fim' });
  });

  it('Haiku por padrão; Sonnet só quando configurado; modelo sem preço é recusado', () => {
    expect(modeloDoAmbiente({}, 'texto')).toBe('claude-haiku-5-5');
    const env = { AI_MODEL_PHOTOS: 'claude-sonnet-5-5' };
    expect(modeloDoAmbiente(env, 'fotos')).toBe('claude-sonnet-5-5');
    expect(modeloDoAmbiente(env, 'texto')).toBe('claude-haiku-5-5');
    expect(() => modeloDoAmbiente({ AI_MODEL_TEXT: 'outro' }, 'texto')).toThrow('preços');
  });
});
