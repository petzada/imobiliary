# E19 — Site de vendas do Imobiliary

Milestone: **M6** · Trilha: **B (Vitrine)** · Área de código: `apps/web/src/routes/(site)` (exceto páginas legais, que são do E18)
Referências no PRD: RF-08, T0, D16, D17

**Objetivo:** converter corretores do ABC: mostrar o produto funcionando e o preço sem rodeios.
**Escopo:** página inicial com demonstração real, preços, cadastro.
**Entrega esperada:** página publicada em `imobiliary.com.br` com LCP ≤ 2 s e caminho até o cadastro em 1 clique.
**Não fazer:** blog, depoimentos inventados, comparativos nominais com concorrentes, chat de vendas.

---

### E19-01 Página inicial
- **Objetivo:** explicar e provar em segundos.
- **Escopo:** título grande (estilo Samara), vitrine de demonstração (E07-07) em destaque e clicável, 3 benefícios (vitrine 3D com entorno real, leads no WhatsApp, sem fidelidade), preços (R$ 149 / R$ 109 por assento, anual com 2 meses grátis), perguntas frequentes curtas, cadastro.
- **Entrega esperada:** página aprovada na revisão de UX; Lighthouse ≥ 95 em performance e acessibilidade.
- **Não fazer:** carregar o mapa 3D antes de o usuário rolar ou clicar (o mapa entra como ilha sob demanda).
- **Depende de:** E07-07, E03-04 · **RF/RNF:** RF-08 · **Tamanho:** M
