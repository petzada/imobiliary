# E10 — Painel: imóveis e fotos

Milestone: **M2** · Trilha: **C (Painel)** · Área de código: `apps/web/src/routes/(painel)/imoveis`, `apps/web/src/server/listings`, `apps/jobs/src/photos`
Referências no PRD: §6.5, §7.4, D3, D14, D19, D21, RF-40 a RF-49, RF-62, RNF-24

**Objetivo:** cadastrar um imóvel completo em ≤ 5 minutos, inclusive pelo celular, e manter a carteira sempre verdadeira.
**Escopo:** lista de imóveis, cadastro em etapas (local, dados, fotos, revisão), processamento de fotos, ciclo de vida, publicação, estatísticas.
**Entrega esperada:** fluxo 7.4 em ≤ 5 min medido com 3 pessoas; anúncios velhos pausados automaticamente; fotos públicas sem EXIF de localização.
**Não fazer:** IA (E14, que pluga botões nestas telas); importação (E13); empreendimentos (V2, D23); upload de vídeo (V2).

---

### E10-01 Lista de imóveis
- **Objetivo:** visão da carteira e ações rápidas.
- **Escopo:** tabela (desktop) / lista (celular) com capa, título, status, preço, atualização, leads 30 dias; filtros por status/finalidade/cidade; ações: editar, duplicar, pausar, marcar vendido/alugado, excluir; ações em lote; fila "precisa de localização".
- **Entrega esperada:** 500 imóveis renderizam sem travar (virtualização).
- **Não fazer:** edição inline de campos complexos.
- **Depende de:** E09-02, E03-02 · **RF/RNF:** RF-46 · **Tamanho:** M

### E10-02 Etapa 1: localização
- **Objetivo:** ponto certo e privacidade escolhida.
- **Escopo:** busca por CEP via `geo.cep` (BrasilAPI → ViaCEP → manual, com `cep_cache`) preenchendo rua/bairro/cidade; seletor no mapa (E05-10) com encaixe no prédio; número/complemento (privados); nível de exibição (padrão aproximada) com explicação curta; pavimentos e andar; cidade fora da cobertura → aviso "3D em até 24 h".
- **Entrega esperada:** coordenada salva em `geom` e `geom_publica` gerada (E02-04).
- **Não fazer:** geocodificação em lote (E13-04).
- **Depende de:** E05-10, E02-04 · **RF/RNF:** RF-41, D3, D19 · **Tamanho:** M

### E10-03 Etapa 2: dados
- **Objetivo:** ficha completa e válida.
- **Escopo:** formulário com os campos do RF-32; validações do RF-42 (contratos E02-03); rascunho salvo automaticamente a cada etapa; link de tour/vídeo; características padronizadas.
- **Entrega esperada:** fechar a aba e voltar não perde nada.
- **Não fazer:** campos livres sem padrão para características.
- **Depende de:** E02-03, E09-06 (a etapa de localização é encaixada no wizard quando ficar pronta, na S4) · **RF/RNF:** RF-32, RF-36, RF-40, RF-42 · **Tamanho:** M

### E10-04 Etapa 3: upload de fotos
- **Objetivo:** subir 40 fotos do celular sem frustração.
- **Escopo:** URL assinada para R2 (multipart, retomável), até 40 fotos de até 20 MB (JPG/PNG/HEIC/WebP); status por foto; reordenar arrastando (e por toque); escolher capa; câmera do celular.
- **Entrega esperada:** 20 fotos em 4G sobem com retomada após queda de conexão (teste com rede simulada).
- **Não fazer:** processar a imagem no navegador além da miniatura de prévia.
- **Depende de:** E10-03 · **RF/RNF:** RF-43, RF-44 · **Tamanho:** M

### E10-05 Processamento de fotos
- **Objetivo:** fotos seguras, leves e bonitas.
- **Escopo:** consumidor `photo.process`: checa tipo real (magic bytes), converte HEIC, remove EXIF, gera variantes 320/800/1600 (AVIF/WebP) via Cloudflare Images, aplica marca d'água opcional (RF-49) só nas variantes públicas, dispara `photo.ready` (que alimenta o E14-03).
- **Entrega esperada:** foto pronta em < 10 s p95; arquivo público sem EXIF de GPS (teste).
- **Não fazer:** alterar a original.
- **Depende de:** E10-04, E01-02 (Queues) · **RF/RNF:** RF-49, RNF-24, RNF-05, D14 · **Tamanho:** M

### E10-06 Ciclo de vida e anúncio sempre verdadeiro
- **Objetivo:** acabar com o anúncio-isca.
- **Escopo:** status rascunho/publicado/pausado/reservado/vendido/alugado; vendido/alugado: selo 30 dias sem preço e contato, depois sai (job diário); alerta aos 60 dias sem atualização via `notify.send` ("confirme se está disponível", com link assinado de um clique `GET /api/v1/listings/available/{token}`); pausa automática aos 90 dias; lixeira 30 dias; cada mudança emite `listing.changed`.
- **Entrega esperada:** testes de tempo simulado para 30/60/90 dias.
- **Não fazer:** excluir definitivamente antes de 30 dias.
- **Depende de:** E10-01 · **RF/RNF:** RF-45, RF-46, D21 · **Tamanho:** M

### E10-07 Etapa 4: revisão e publicação
- **Objetivo:** publicar com confiança.
- **Escopo:** prévia idêntica à ficha pública; checklist (≥ 5 fotos para portais, texto, localização); bloqueio se CRECI não aprovado; ao publicar: emite `listing.published` (os consumidores recalculam entorno, limpam cache e verificam cobertura — RF-94 é decidido pelo E04-09); link pronto para copiar.
- **Entrega esperada:** publicação reflete na vitrine em < 30 s.
- **Não fazer:** publicar sem passar pela revisão.
- **Depende de:** E10-03, E10-05, E07-03 · **RF/RNF:** RF-40, RF-42, RF-94 · **Tamanho:** S

### E10-08 Estatísticas do corretor
- **Objetivo:** mostrar valor ao corretor.
- **Escopo:** início do painel (T9) e por imóvel: visitas na vitrine, fichas abertas, cliques de contato, leads (30 dias), a partir dos agregados do E07-10.
- **Entrega esperada:** números conferem com eventos de teste.
- **Não fazer:** relatórios avançados (V2).
- **Depende de:** E07-10 · **RF/RNF:** RF-62 · **Tamanho:** S
