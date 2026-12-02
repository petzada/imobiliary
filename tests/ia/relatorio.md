# Avaliação da IA — IA gravada

Gerado por `pnpm --filter @imobiliary/tests ia:avaliar` (`ia:avaliar:real` chama o modelo). Não edite.

A IA gravada devolve as respostas de referência do conjunto: prova o pedido, a leitura e os avaliadores, não a qualidade do modelo. PR que troca prompt ou modelo anexa também o relatório do modelo real.

| Medida | Valor |
|---|---|
| Prompt do texto | texto-v1 |
| Modelo | claude-haiku-5-5 |
| Impressão (prompt, modelos e conjunto) | 4c755f65e2338d87 |

## Texto do anúncio

| Medida | Valor |
|---|---|
| Imóveis | 50 |
| Respondidos | 50 |
| Sem nenhum achado | 50 (100,0%) |
| Números fora dos dados | 0 |
| Distâncias, tempos e proximidade | 0 |
| Superlativos | 0 |
| Fora do tamanho | 0 |
| Resultado (0 número ou distância fora; ≥ 90% sem achado) | APROVADO |

### Casos com problema

Nenhum.

## Fotos inteligentes

O prompt das fotos é da E14-03. Por ora a resposta é o próprio gabarito: mede o avaliador, não um modelo.

| Medida | Valor |
|---|---|
| Imóveis com fotos | 46 |
| Fotos de exemplo distintas | 32 |
| Fotos classificadas | 225 |
| Acerto de cômodo | 100,0% |
| Sinalizações achadas | 11 de 11 |
| Sinalizações a mais | 0 |
| Resultado do autoteste | APROVADO |
