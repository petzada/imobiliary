# E20 — Qualidade, revisões e beta

Milestone: transversal (gates em todos os milestones) · Trilha: **E (Plataforma)** · Área de código: `tests/`, `.github/workflows/quality-*.yml`, `docs/revisoes/`
Referências no PRD: §8.1, §9.7, §9.8, §9.9, §19.5, RNF-01, RNF-20 a RNF-22, RNF-51, RNF-52

**Objetivo:** garantir que velocidade de entrega não custe qualidade: performance, realismo, usabilidade e segurança verificados a cada milestone, não só no fim.
**Escopo:** testes ponta a ponta, teste visual do mapa, telemetria de performance real, laboratório de aparelhos, revisões obrigatórias (performance, realismo, UX, segurança), beta.
**Entrega esperada:** cada milestone fecha com os relatórios de revisão em `docs/revisoes/M{n}-*.md` aprovados; beta com 10 corretores concluído.
**Não fazer:** adiar revisões para o fim; aprovar milestone com item crítico aberto.

---

### E20-01 Testes ponta a ponta
- **Objetivo:** fluxos críticos sempre funcionando.
- **Escopo:** Playwright para os fluxos 7.1, 7.2, 7.3, 7.4, 7.5, 7.6 e 7.7 em desktop e viewport de celular, nos motores Chromium, Firefox e WebKit (matriz do RNF-70), rodando contra o preview do PR com seed.
- **Entrega esperada:** suíte obrigatória no CI a partir do M3 (fluxos disponíveis até ali) e completa no M6.
- **Não fazer:** testes que dependem de serviços externos reais (usar sandbox/mocks).
- **Depende de:** E01-03 · **RF/RNF:** RNF-51 · **Tamanho:** M

### E20-02 Teste visual do mapa
- **Objetivo:** pegar regressão visual de estilo e imersão.
- **Escopo:** capturas de referência de 10 enquadramentos (ABC, imóvel exato, aproximado, celular, foco com sombras) com WebGL por software no CI; tolerância de diferença; atualização de referência só com aprovação da revisão de realismo.
- **Entrega esperada:** PR que muda o estilo mostra as diferenças lado a lado.
- **Não fazer:** comparar pixels de animações.
- **Depende de:** E05-03 · **RF/RNF:** RNF-51 · **Tamanho:** S

### E20-03 Telemetria de performance real
- **Objetivo:** medir no aparelho do usuário, não só no laboratório.
- **Escopo:** Web Vitals (LCP, INP, CLS) e métricas do mapa (tempo até interativo, fps médio amostrado, perfil de qualidade escolhido, memória quando disponível) enviadas sem dados pessoais ao PostHog; painel com p75 por tipo de aparelho.
- **Entrega esperada:** métricas visíveis a partir do M1.
- **Não fazer:** gravação de sessão de visitantes.
- **Depende de:** E01-04, E05-02 · **RF/RNF:** RNF-01, RNF-72 · **Tamanho:** S

### E20-04 Laboratório de aparelhos
- **Objetivo:** referência fixa para as metas da §9.7.
- **Escopo:** 3 aparelhos de referência documentados: notebook com gráfico integrado (classe Intel Iris Xe), Android intermediário (4 GB de RAM, chip classe Snapdragon 6xx), iPhone de 3 gerações atrás; roteiro de medição repetível (abrir vitrine, navegar 60 s, abrir ficha, foco com imersão) e planilha de resultados.
- **Entrega esperada:** primeira medição no gate do M0 (E05-01).
- **Não fazer:** medir só em máquina de desenvolvimento.
- **Depende de:** — · **RF/RNF:** RNF-52 · **Tamanho:** S

### E20-05 Revisão de performance (gate de cada milestone)
- **Objetivo:** cumprir o orçamento da §9.7 e as regras da §9.9.
- **Escopo:** checklist da §9.9 aplicado ao que o milestone entregou; medição no laboratório; Lighthouse CI com orçamentos de JS e LCP; relatório com itens críticos (bloqueiam) e melhorias (viram issue).
- **Entrega esperada:** `docs/revisoes/M{n}-performance.md` aprovado.
- **Não fazer:** aprovar com meta da §9.7 estourada sem plano e prazo.
- **Depende de:** E20-04 · **Tamanho:** S por milestone

### E20-06 Revisão de realismo e imersão (gate do M1 e do M5)
- **Objetivo:** cumprir a especificação da §9.8.
- **Escopo:** checklist da §9.8; teste de reconhecimento com 5 moradores/corretores do ABC (identificar 4 locais sem rótulos: meta 3 de 4); gravação de tela de navegação aprovada; capturas de referência atualizadas (E20-02).
- **Entrega esperada:** `docs/revisoes/M{n}-realismo.md` aprovado.
- **Não fazer:** aceitar "parece jogo/cartoon" (DESIGN.md).
- **Depende de:** E05-03 (M1), E06 (M5) · **Tamanho:** S por gate

### E20-07 Revisão de UX (gate de cada milestone com telas)
- **Objetivo:** cumprir os princípios da §8.1.
- **Escopo:** checklist da §8.1; teste de usabilidade com 5 pessoas por público (visitante: achar imóvel e chamar no WhatsApp; corretor: cadastrar imóvel); tempo das tarefas (≤ 5 min cadastro; ≤ 3 toques até o contato); revisão de acessibilidade (axe + teclado + leitor de tela na lista/ficha).
- **Entrega esperada:** `docs/revisoes/M{n}-ux.md` aprovado.
- **Não fazer:** testar só com a equipe.
- **Depende de:** telas do milestone · **RF/RNF:** RNF-40, RNF-41 · **Tamanho:** S por gate

### E20-08 Revisão de segurança e privacidade
- **Objetivo:** nada vaza.
- **Escopo:** testes automáticos de RNF-20 (varredura de HTML/JSON/tiles públicos por coordenada exata e número), RNF-21 (isolamento), RNF-22 (robôs e limite de taxa), RNF-24 (EXIF); revisão manual de autorização das server functions; segredos fora do repositório.
- **Entrega esperada:** `docs/revisoes/M{n}-seguranca.md` a partir do M3; nenhum crítico aberto no M6.
- **Não fazer:** teste de invasão terceirizado no MVP (avaliar após o beta).
- **Depende de:** E02-02, E02-04 · **Tamanho:** S por gate

### E20-09 Beta com 10 corretores
- **Objetivo:** validar com uso real antes de abrir as vendas.
- **Escopo:** 10 corretores do ABC (tarefa P6) com carteira real por 2 semanas; acompanhamento semanal; NPS; registro de problemas como issues; critério de saída abaixo.
- **Entrega esperada:** NPS ≥ 40; ≥ 8 de 10 com ≥ 5 imóveis publicados; nenhum bug crítico aberto; metas da §9.7 cumpridas em p75 real (E20-03).
- **Não fazer:** cobrar durante o beta.
- **Depende de:** M6 · **Tamanho:** M

### E20-10 Teste de carga (milestone M4)
- **Objetivo:** provar que a arquitetura aguenta 10× a meta do ano 1 sem trocar de stack (RNF-04).
- **Escopo:** k6 contra o preview com fixture ampliada (3 mil organizações, 150 mil imóveis): carteira GeoJSON, ficha, entorno, lead, tiles; medir p95, erros, custo projetado; identificar o primeiro gargalo.
- **Entrega esperada:** relatório `docs/revisoes/M4-carga.md` com p95 dentro das metas da §9.9 e custo projetado por mês.
- **Não fazer:** teste de carga contra produção.
- **Depende de:** E07-09, E11-01, E02-05 · **RF/RNF:** RNF-04 · **Tamanho:** S
