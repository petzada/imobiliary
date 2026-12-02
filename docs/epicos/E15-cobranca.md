# E15 — Cobrança e conta

Milestone: **M4** · Trilha: **D (Conversão e negócio)** · Área de código: `apps/web/src/routes/(painel)/plano`, `apps/web/src/server/billing`, `apps/web/src/routes/api/webhooks/asaas`
Referências no PRD: §6.10, §17, D9, D12, D17, RF-80 a RF-83

**Objetivo:** cobrar de forma simples, transparente e sem surpresa, atacando as reclamações do setor (cobrança indevida, cancelamento difícil).
**Escopo:** integração Asaas, teste grátis a partir da aprovação do CRECI, plano anual, inadimplência, tela de plano, cancelamento e assentos.
**Entrega esperada:** ciclo completo em sandbox: teste → assinatura (Pix, boleto, cartão) → renovação → inadimplência → reativação → cancelamento → exportação.
**Não fazer:** cupons e indicação (Depois); cobrança de extras (V2); fidelidade, multa ou taxa de implantação (D9).

---

### E15-01 Integração Asaas
- **Objetivo:** assinaturas e notas automáticas.
- **Escopo:** cliente Asaas; criação de cliente e assinatura (mensal R$ 149 / R$ 109 × assentos; anual com 2 meses grátis); Pix, boleto e cartão; NFS-e automática; webhooks idempotentes (assinatura por token, deduplicação por id de evento) atualizando `subscription`/`invoice`; ambiente sandbox no preview.
- **Entrega esperada:** testes de webhook repetido e fora de ordem.
- **Não fazer:** guardar dados de cartão (ficam no Asaas).
- **Depende de:** E09-02 · **RF/RNF:** RF-81, D12, D17 · **Tamanho:** M

### E15-02 Teste grátis e conversão
- **Objetivo:** 14 dias para provar valor.
- **Escopo:** teste começa na aprovação do CRECI (evento do E16-01); avisos em D10 e D13 (e-mail e WhatsApp da plataforma); escolha de forma de pagamento sem sair do painel; fim do teste sem pagamento → vitrine pausada com dados preservados (estado tratado pelo E07-11); organizações marcadas `beta` (E16, `admin.setBeta`) não entram em teste nem são pausadas durante o beta.
- **Entrega esperada:** testes com tempo simulado.
- **Não fazer:** exigir cartão para começar.
- **Depende de:** E15-01, E16-01, E11-04 · **RF/RNF:** RF-80 · **Tamanho:** S

### E15-03 Inadimplência e reativação
- **Objetivo:** regra clara e reversível.
- **Escopo:** avisos D+1 e D+5; vitrine pausada D+10 (painel segue acessível para pagar e exportar); pagamento reativa na hora.
- **Entrega esperada:** testes com tempo simulado.
- **Não fazer:** apagar dados por inadimplência.
- **Depende de:** E15-01 · **RF/RNF:** RF-83 · **Tamanho:** S

### E15-04 Tela de plano e cancelamento
- **Objetivo:** transparência total.
- **Escopo:** plano atual, próximos valores, extrato, segunda via, notas fiscais, trocar forma de pagamento, mudar para anual; cancelar em 2 cliques (motivo opcional) — vitrine até o fim do período pago, exportação (E13-06) por 90 dias; aviso de reajuste anual (IPCA) com 30 dias.
- **Entrega esperada:** cancelamento concluído em ≤ 2 cliques após abrir a tela (teste).
- **Não fazer:** tela de "tem certeza?" com ofertas que atrapalham o cancelamento.
- **Depende de:** E15-01 · **RF/RNF:** RF-81, RF-82 · **Tamanho:** M

### E15-05 Assentos da imobiliária
- **Objetivo:** cobrança acompanha a equipe.
- **Escopo:** adicionar/remover assento atualiza a assinatura (pró-rata no próximo ciclo); mínimo 2; extrato mostra assentos.
- **Entrega esperada:** testes de mudança de assentos no meio do ciclo.
- **Não fazer:** cobrança por imóvel.
- **Depende de:** E15-01, E12-01 · **RF/RNF:** RF-70, D17 · **Tamanho:** S
