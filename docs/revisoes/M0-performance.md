# Revisão de performance — M0 (E20-05, versão automática)

Data: 2026-12-02 · Base: `main` em `0fe84f4` · Checklist: PRD §9.7 e §9.9 · Gate: §19.1

## Decisão

**M0 não aprovado nesta data.** Há dois itens críticos do M0 abertos (C1 e C2). Fechados os dois, com a reverificação registrada neste arquivo, o M0 pode ser aprovado com ressalvas: as metas estouradas na prova ficam com o plano e o prazo da tabela de críticos, e a medição em aparelho continua pendente de uma pessoa.

A decisão técnica do E05-01 não muda: seguir com o híbrido MapLibre + three.js. No substituto, fps no notebook e tremor passam; o fps no celular passa **com ressalva**, porque a GPU não é reduzida e a emulação só reprova, nunca aprova. Nenhuma meta foi alterada.

## O que foi medido

| Fonte | O que é | Origem |
|---|---|---|
| Orçamento de JS (repetido) | Build de `apps/web` com `apps/`, `packages/`, `tests/` e `scripts/` iguais aos da `main`; soma em gzip + 400 B por arquivo, com o `scripts/orcamento-js.mjs` do [PR #63](https://github.com/petzada/imobiliary/pull/63) copiado só para a medição | esta revisão |
| Tamanho de tiles (repetido) | Leitura dos PMTiles do cache do pipeline; 1 KB = 1000 bytes, comprimidos como guardados | esta revisão |
| Mapa: tempo, fps, dados, memória, imersão | Substituto do laboratório sobre o código de prova, máquina com CPU entre 52% e 85% | [ADR 0001](https://github.com/petzada/imobiliary/blob/e05-01-prova/docs/adr/0001-prova-mapa.md) e planilha, [PR #68](https://github.com/petzada/imobiliary/pull/68) (`45c1b1c`) |
| Consultas e cache da vitrine | workerd local e Neon remoto (6 ms de ida e volta) | [PR #54](https://github.com/petzada/imobiliary/pull/54) |
| Relevo | 7 municípios do ABC | [PR #62](https://github.com/petzada/imobiliary/pull/62) |

Não repetidos (máquina carregada, 4,8 GB livres): laboratório do mapa, Lighthouse, `verify:full`. Nenhum aparelho físico (A1, A2, A3). A [ADR 0002](../adr/0002-execucao-local.md) aceita o substituto como prova local; o [laboratório](laboratorio/README.md) registra que ele não cumpre o RNF-52.

## §9.7, item a item

Faixas = menor e maior valor entre as séries válidas do ADR 0001. "Prova" é código descartável, sem o app React, a carteira nem a ficha: o produto tende a ser mais pesado.

| Métrica | Meta desktop / celular | Medido | Resultado |
|---|---|---|---|
| Mapa interativo (p75) | ≤ 3 s / ≤ 4,5 s | Desktop 1,5–2,8 s em 5 séries e 7,0 s em 1 (0,5 GB livre). Celular: `pmtiles://` 5,0 e 5,1 s; `z/x/y` 3,8 s | **Estourada** no celular com `pmtiles://` e em 1 de 6 no desktop (C4) |
| LCP da página do imóvel (p75) | ≤ 2 s / ≤ 2,5 s | Não há ficha | Sem dado; M1 |
| fps navegando | ≥ 50 (meta 60) / ≥ 30 | Desktop 53,9–59,6; celular emulado 49,5–55,3 | Passa no desktop (substituto); celular não aprovável sem aparelho (C8) |
| JS inicial da vitrine, sem mapa | ≤ 120 KB | `main`: **125,7 KB** (125.660 B; 124,1 KB no pacote principal). PR #63: 113,4 KB pela mesma soma, 112,9 KB no Lighthouse (relatado, fora da `main`) | **Estourada na `main`** (C1) |
| Biblioteca do mapa | após o HTML; three.js sob demanda só no desktop; nunca no celular | Na prova, sim. Produto ainda sem mapa | Passa na prova; confirmar no E05-02 |
| Dados antes da primeira interação | ≤ 1,5 MB / ≤ 1 MB | `pmtiles://` 4,2–4,7 / 2,6–2,7 MB; `z/x/y` 2,5 / 1,6 MB (ver ressalva do worker em C3). Esqueleto da vitrine, sem mapa: o Lighthouse não acusou (PR #38) | **Estourada** (C3) |
| Tile vetorial médio | ≤ 150 KB | Ver tabela de tiles: maior média por arquivo 105,8 KB | Passa |
| Tile de relevo médio | ≤ 60 KB | Relevo novo (E04-03): 42,8–47,9 KB por município; pior média por zoom 59,7 KB | Passa. A prova usou o PNG do E04-00 (z14: 100,9 KB) |
| Memória da aba | ≤ 600 MB / ≤ 300 MB | Desktop 453–570 MB e 637 MB em 1 série; celular 314–343 MB. Não inclui o processo de GPU | **Estourada** no celular e em 1 de 6 no desktop (C5) |
| INP (p75) | ≤ 200 ms | Sem RUM (E20-03, M1). TBT é o substituto no Lighthouse | Sem dado; M1 |
| CLS (p75) | ≤ 0,1 | Esqueleto: o Lighthouse não acusou (PR #38). Prova: não relatado | Sem dado do produto; M1 |
| Imersão visível após parar no foco | ≤ 1,5 s / — | 3,3 e 2,1 s (as duas séries válidas; os valores menores da planilha são inválidos) | **Não cumprida** (C6); entrega do M5 |
| Pacote three.js + imersão (gzip) | ≤ 180 KB | 135,0 KB, sem oclusão, árvores nem marcos | Passa na prova; folga de 45 KB para o M5 |
| JS inicial do painel (gzip) | ≤ 250 KB | `main`: `/painel` 177,6 KB; `/entrar` 217,9 KB; `/cadastro` 217,6 KB | Passa |

### Tiles (esta revisão)

| Conjunto (7 municípios, salvo m0) | Média por arquivo | Pior média por zoom | Maior tile | Acima do limite |
|---|---|---|---|---|
| Base, E04-04 (PR #66, aberto) | 3,9–9,3 KB | 12,1 KB | 50,2 KB | nenhum > 500 KB |
| Prédios, E04-04 | 16,7–105,8 KB | 110,9 KB (Diadema z15) | **445,4 KB** (Santo André z15) | nenhum > 500 KB; 196 de 1.296 > 150 KB |
| Árvores, E04-05 (PR #69, aberto) | 6,7–14,1 KB | 14,1 KB | 56,7 KB | nenhum |
| Relevo, E04-03 (`main`) | 42,8–47,9 KB | 59,7 KB | 67,5 KB | 23 de 1.179 > 60 KB (a meta é a média) |
| m0 base / prédios (E04-00) | 12,6 / 19,7 KB | 21,3 / 23,0 KB | 135,7 / 246,4 KB | passa |
| m0 relevo (E04-00, usado na prova) | 83,0 KB | 100,9 KB (z14) | 125,1 KB | **estoura**; substituído pelo E04-03 |

Base, prédios e árvores vêm do cache compartilhado, ainda em evolução: diferem em décimos da tabela do PR #66.

## §9.9 no que o M0 entregou

| # | Regra | Situação |
|---|---|---|
| 1 | Main thread livre | **Não cumprida na prova**: celular com 3–25 tarefas longas por minuto (até 150 ms); extrusão de 17–33 ms na thread principal (limite 8 ms); ativação do foco até 73 ms (C7) |
| 2 | Renderização sob demanda | Não verificada. Entra no E05-02 e no E06-08 |
| 3 | Carregamento em camadas | three.js baixado depois do mapa e só no desktop (prova). Ordem completa sem produto: E05-02 |
| 4 | Orçamentos de bundle | **Estourado na `main`** (C1). Painel dentro; zod e painel fora do pacote da vitrine (PR #63) |
| 5 | Tiles | Tamanhos passam. Cache `immutable` para nome versionado e tiles fora do banco provados no Miniflare (PR #6). As saídas do E04-03/04 não têm versão no nome: o E04-06 precisa publicar com versão. Borda real não provada |
| 6 | GPU | Prova com cerca de 35 mil triângulos; draw calls não medidos. M5 |
| 7 | Qualidade adaptativa | Fora do M0 (E05-08, E06-08) |
| 8 | Imagens | Sem fotos de produto no M0 (E10-05, E07-03) |
| 9 | Dados | Entrega do M1 já medida (PR #54, fora da `main`, [PR #60](https://github.com/petzada/imobiliary/pull/60) aberto): com cache, p95 de 30 / 24 / 66 ms para 174 / 500 / 2.000 imóveis. Sem cache, ver abaixo (C9) |
| 10 | SSR: TTFB ≤ 200 ms com cache de borda | Não medido |
| 11 | Memória e 20× montar/desmontar | Memória estourada (C5); montar/desmontar é do E05-02 |
| 12 | Medição obrigatória | Laboratório pronto (E20-04) e usado; Lighthouse no `verify:full` local, que reprova pelo C1; `verify` (pre-push) da `main` não checa o JS; RUM no M1; aparelho pendente (C8) |

### Consultas sem cache (meta: p95 ≤ 50 ms, PR #54)

| Carteira | Consulta no servidor (direta / pooler) | Transação inteira | Ficha, transação | Requisição no workerd, p50 / p95 |
|---|---|---|---|---|
| 174 | 7 / 20 ms | 63 / 71 ms | 52 / 66 ms | 257 / 571 ms |
| 500 | 34 / 11 ms | 110 / 99 ms | 53 / 56 ms | 293 / 326 ms |
| 2.000 | 106 / 33 ms | 226 / 238 ms | 68 / 54 ms | 493 / 650 ms |

A consulta isolada cumpre até 500 imóveis; a transação e a requisição não cumprem em nenhum tamanho.

## Itens críticos

### Bloqueiam o M0

| Id | Item | Plano e critério de saída | Prazo | Dona |
|---|---|---|---|---|
| C1 | JS inicial da vitrine na `main`: 125,7 KB > 120 KB; `verify:full` reprova | Integrar o PR #63 no épico E01 e o épico na `main`; rodar `pnpm verify:full` na `main` e registrar o valor aqui. Saída: ≤ 120.000 B no Lighthouse (desktop e celular) e checagem no `pnpm verify` | antes de fechar o M0 (S1) | E01-03 |
| C2 | O relatório do gate (ADR 0001, planilha, capturas) é entrega do M0 e não está na `main` | Revisar e integrar o PR #68 no épico E05 e o épico na `main`. Saída: ADR e linhas do M0 na `main` | antes de fechar o M0 (S1) | E05-01 |

### Metas estouradas ou não provadas, com plano (não bloqueiam o M0; bloqueiam o gate indicado)

Se a saída não for atingida no prazo, o gate indicado reprova.

| Id | Item | Plano e critério de saída | Prazo | Dona |
|---|---|---|---|---|
| C3 | Dados antes da interação: 2,5 / 1,6 MB no melhor caso (1,5 / 1) | (a) `z/x/y` ou deduplicação no `pmtiles://`; (b) relevo WebP do E04-03; (c) relevo e prédios densos depois da primeira interação, se (a)+(b) não bastarem; (d) incluir na conta app, carteira e glifos. Saída: ≤ 1,5 / 1 MB na vitrine real | gate do M1 (S4) | E05-02; apoio E04-04/06 e E05-08 |
| C4 | Interativo: celular 5,0–5,1 s com `pmtiles://`; desktop 7,0 s em 1 série | Decidir a rota de tiles **antes de codar o E05-02** (a issue pede `pmtiles://`; o ADR recomenda TileJSON `z/x/y`). Repetir com CPU ≤ 20%. Saída: p75 ≤ 3 / 4,5 s | decisão na S2; medição no gate do M1 | E05-02 (decisão: orquestrador) |
| C5 | Memória: celular 314–343 MB (300); desktop 637 MB em 1 série (600) | Cache de tiles, `pixelRatio`, antisserrilhado, 2D automático (§9.6); montar/desmontar 20×. O relevo não explica sozinho (321 MB sem ele). Saída: ≤ 300 / 600 MB em todas as séries | gate do M1 (S4) | E05-08 e E05-02 |
| C6 | Imersão 2,1–3,3 s (1,5) | Geometria em worker preparada durante o voo, sem fonte GeoJSON nova no foco. Medir no PR do E06-02 e com oclusão, fachadas e árvores no M5. Saída: p75 ≤ 1,5 s | parcial na S5; gate do M5 (S8) | E06-02, E06-08 |
| C7 | Tarefas longas e geometria na thread principal | Navegação sem tarefa > 50 ms no mapa real; geometria do foco em worker (≤ 8 ms na principal) | navegação: M1; foco: M5 | E05-02/E05-08; E06-02 |
| C8 | Nenhum aparelho físico; fps, tempo e memória do celular não aprováveis; sem substituto para iPhone | **Tarefa humana:** obter A1, A2 e A3 e seguir o roteiro do laboratório. Saída: linhas `fisico` na planilha. Sem os aparelhos, o gate do M1 fica sem prova do celular | gate do M1 (S4) | E20-04 (pessoa responsável) |
| C9 | Consulta sem cache: transação 52–238 ms p95 (50) | Reduzir as idas e voltas do `withPublicHost` e a segunda conexão por requisição; medir de novo com 174, 500 e 2.000. Saída: p95 ≤ 50 ms sem cache em ambiente local com a ida e volta anotada; repetir com Hyperdrive no primeiro deploy | gate do M1 (S4) | E07-09 |

### Ressalva sobre os bytes da prova (C3)

O ADR dá 268 KB de código. Comprimindo em brotli o build da prova encontrado na máquina, `maplibre-gl` (248,0 KB) + CSS, entrada e auxiliar (18,3 KB) fecham essa soma **sem o worker** (131,9 KB). É indício, não nova medição, de que o script do worker ficou fora da contagem; o total real seria cerca de 0,13 MB maior.

Estimativa para o celular em `z/x/y`, **não medida e sem valor de aprovação**: trocar o relevo pelo WebP (z14 de Santo André 100,9 → 40,4 KB em média) tiraria cerca de 0,55 MB de 1,56; somando worker (0,13) e app (cerca de 0,11) ficaria perto de 1,25 MB, antes da carteira e dos prédios Overture, mais densos que os da prova. O relevo novo sozinho não deve fechar o C3.

## Melhorias (viram issues no épico dono)

| Dona | Melhoria |
|---|---|
| E20-04 | Confirmar que `dados_ate_interativo_mb` conta o script do worker; corrigir o laboratório e repetir a base antes do M1 |
| E07 / E03-05 | Folga de JS da vitrine fica em 6,6 KB após o PR #63: integrar o [PR #67](https://github.com/petzada/imobiliary/pull/67) (ícones) e manter contratos só como tipo no cliente (`Filters` como valor soma 30 KB) |
| E04-04 | Maior tile de prédios a 445,4 KB (89% do máximo) e 15% acima de 150 KB: acompanhar no relatório e reduzir se o C3 exigir |
| E04-03 | Pior média de relevo por zoom a 59,7 KB (folga de 0,3 KB): falhar o build se passar de 60 KB |
| E04-06 | Publicar com versão no nome e conferir `immutable` nos pacotes reais |
| E05-02 | Teste de "câmera parada = nenhum quadro" e de aba oculta (§9.9 item 2) |
| E06-02 / E06-08 | Esconder a extrusão por `fill-extrusion-opacity` (altura 0 deixa 35,8% de sobra); degradação obrigatória (foco chegou a 50,0 fps com a cena simples) |
| E01-03 | Registrar em `tests/rotas` as demais telas do painel com JS alto (`/cadastro`) e, no M1, a ficha |
| E20-03 | INP, CLS e tempo do mapa em p75 real a partir do M1 |

Estas melhorias não foram abertas como issues no GitHub nesta revisão.

## Para aprovar o M0

- [ ] C1: `verify:full` verde na `main`, valor do JS anotado aqui.
- [ ] C2: ADR 0001 e planilha na `main`.
- [ ] Adendo neste arquivo com data, commit e a decisão final.

## Adendo de 2026-12-02 (pausa da execução)
- **C1 resolvido:** JS inicial de `/vitrine` na `main` em 119,6 KB gzip (teto 120,0 KB), medido pelo `pnpm verify`. A folga é de 0,4 KB.
- **C2 resolvido:** `docs/adr/0001-prova-mapa.md` e a planilha estão na `main` (PR #84).
- **Decisão:** sem os dois bloqueios, o gate do M0 passa, mantidos os planos e prazos acima para o que bloqueia M1 e M5. Aparelhos físicos continuam sem medição.
- `pnpm verify:full` na mesma `main`: LCP de `/vitrine` no celular em 2.544 ms (teto 2.500 ms), item do M1.

