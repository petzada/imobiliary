// IA falsa, com respostas gravadas por versão de prompt: testes e desenvolvimento, sem rede nem
// custo real. Prompt novo precisa da sua gravação.
import { type ClienteDeIa, FalhaDaIa, type PedidoDeIa, TEXTO_V1 } from '@imobiliary/shared/ai';

const GRAVACOES: Readonly<Record<string, { texto: string; entrada: number; saida: number }>> = {
  [TEXTO_V1.versao]: {
    texto: JSON.stringify({
      titulo: 'Texto de demonstração do anúncio',
      descricao: 'Resposta gravada para testes e desenvolvimento. Nenhuma IA foi chamada.',
    }),
    entrada: 620,
    saida: 180,
  },
};

export function clienteGravado() {
  const pedidos: PedidoDeIa[] = [];
  const cliente: ClienteDeIa = {
    gerar(pedido) {
      pedidos.push(pedido);
      const gravacao = GRAVACOES[pedido.promptVersao];
      if (!gravacao) return Promise.reject(new FalhaDaIa('nao', false));
      const { texto, entrada, saida } = gravacao;
      const usos = [{ modelo: pedido.modelo, entrada, saida }];
      return Promise.resolve({ texto, parada: 'fim' as const, usos });
    },
  };
  return { ...cliente, pedidos };
}
