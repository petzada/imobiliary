# E14 — Inteligência artificial

Milestone: **M2** · Trilha: **C (Painel)** · Área de código: `apps/jobs/src/ai`, `packages/shared/src/ai`, botões no wizard (`apps/web/src/features/listing-wizard/ai`)
Referências no PRD: §14, D10, D27, RF-75, RF-76, tarefa P4

**Objetivo:** texto do anúncio e fotos organizados em segundos, sem inventar nada e sem estourar o custo.
**Escopo:** cliente de IA com fila e teto de gasto, geração de texto com checagens, fotos inteligentes, conjunto de avaliação.
**Entrega esperada:** "Gerar texto" em < 10 s p95; fotos classificadas e ordenadas em < 30 s após o upload; zero números inventados no conjunto de avaliação; teto de US$ 3/organização/mês respeitado.
**Não fazer:** busca em linguagem natural (V2); decoração virtual (V2); enviar dados pessoais de leads para a IA; publicar texto sem revisão do corretor.

---

### E14-01 Cliente de IA, fila e teto de custo
- **Objetivo:** infraestrutura comum e controlada.
- **Escopo:** cliente da API Anthropic (modelo Haiku por padrão; Sonnet só quando configurado); filas `ai.text` e `ai.photos`; registro em `ai_job` (modelo, tokens, custo estimado); limites D27 (100 textos/mês por assento; teto US$ 3/organização/mês; alerta interno a 80%); mensagens claras quando o limite chega; prompts versionados em arquivo.
- **Entrega esperada:** teste de limite e de teto; custo visível no admin.
- **Não fazer:** chamar a IA direto do navegador.
- **Depende de:** E02-06 · **RF/RNF:** D27 · **Tamanho:** M

### E14-02 Gerar texto do anúncio
- **Objetivo:** título (≤ 100) e descrição (≤ 600) fiéis aos dados.
- **Escopo:** entrada: dados estruturados, entorno calculado (E07-04), legendas das fotos, tom (padrão "direto"); regras: só fatos dos dados, sem superlativos não verificáveis, sem distâncias além das calculadas; checagem automática de números e distâncias do texto contra os dados (falha → regenera ou avisa); corretor edita e aprova no wizard.
- **Entrega esperada:** no conjunto de 50 imóveis, 0 número inventado e ≥ 90% aprovados sem edição grande (edição grande = mais de 30% dos caracteres alterados).
- **Não fazer:** gerar texto em outros idiomas.
- **Depende de:** E14-01, E14-04, E10-03, E07-04 · **RF/RNF:** RF-75 · **Tamanho:** M

### E14-03 Fotos inteligentes
- **Objetivo:** galeria bem montada sem esforço.
- **Escopo:** ao `photo.ready`, variante 800 px vai à IA com visão: cômodo, qualidade (escura, tremida, torta), duplicatas (hash perceptual local antes da IA); sugestão de ordem (fachada/sala primeiro) e capa; aviso de menos de 5 fotos; corretor aceita tudo com 1 clique ou ajusta.
- **Entrega esperada:** acerto de cômodo ≥ 85% no conjunto de avaliação.
- **Não fazer:** editar ou "melhorar" a foto.
- **Depende de:** E14-01, E10-05 · **RF/RNF:** RF-76, RF-30 · **Tamanho:** M

### E14-04 Conjunto de avaliação
- **Objetivo:** trocar modelo ou prompt sem regressão.
- **Escopo:** 50 imóveis anonimizados (dados + fotos de exemplo) com respostas esperadas; script que roda texto e fotos e gera relatório; obrigatório no PR que mexe em prompt ou modelo.
- **Entrega esperada:** relatório anexado ao PR automaticamente.
- **Não fazer:** usar dados de clientes reais no conjunto.
- **Depende de:** E14-01 · **RF/RNF:** §14 · **Tamanho:** S
