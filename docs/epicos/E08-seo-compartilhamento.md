# E08 — SEO e compartilhamento

Milestone: **M3** · Trilha: **B (Vitrine)** · Área de código: `apps/web/src/routes/(vitrine)/imovel`, `apps/web/src/server/og`, `apps/web/src/server/seo`
Referências no PRD: §6.2, RF-12 a RF-16, RNF-42

**Objetivo:** cada imóvel vira um link que abre rápido, aparece bonito no WhatsApp e é encontrado no Google.
**Escopo:** página SSR por imóvel, imagem de prévia, sitemap e robots por organização, deep link, compartilhar.
**Entrega esperada:** colar o link no WhatsApp mostra capa, preço e bairro; a página é indexável sem JavaScript; o link abre a vitrine com o imóvel selecionado.
**Não fazer:** páginas de bairro/cidade (V2); cartão para Instagram (V2).

---

### E08-01 Página SSR do imóvel
- **Objetivo:** HTML completo e canônico por imóvel.
- **Escopo:** rota `/{slug}-{codigo}`; HTML com título, preço, dados, fotos (`srcset`), CRECI, corretor; JSON-LD `RealEstateListing` + `Offer`; `canonical` (domínio próprio quando existir); hidratação vira a vitrine com o imóvel aberto; respeita o nível de localização.
- **Entrega esperada:** validação do JSON-LD sem erros; LCP ≤ 2 s (desktop) / 2,5 s (celular) p75.
- **Não fazer:** carregar o mapa antes do conteúdo da página.
- **Depende de:** E07-03, E01-06 · **RF/RNF:** RF-12, RNF-42 · **Tamanho:** M

### E08-02 Imagem de prévia (OG)
- **Objetivo:** prévia atraente em WhatsApp, Instagram e Facebook.
- **Escopo:** 1200×630 gerada no Worker (satori + resvg-wasm) com capa, preço, bairro, marca do corretor; cache no R2 por versão do imóvel; tags `og:` e `twitter:`.
- **Entrega esperada:** geração ≤ 800 ms na primeira vez e servida do cache depois; validada no depurador de compartilhamento do Facebook e num envio real de WhatsApp.
- **Não fazer:** gerar a imagem a cada requisição.
- **Depende de:** E08-01 · **RF/RNF:** RF-13 · **Tamanho:** M

### E08-03 Sitemap, robots e canônico
- **Objetivo:** indexação correta por organização.
- **Escopo:** `sitemap.xml` e `robots.txt` por host; só imóveis publicados; vendidos saem após o selo de 30 dias; URLs geradas a partir do host canônico da organização (função única reutilizada pelo E17-02 quando houver domínio próprio).
- **Entrega esperada:** testes de sitemap e robots.
- **Não fazer:** sitemap global do Imobiliary com vitrines de clientes; redirecionamento de domínio próprio (é do E17-02).
- **Depende de:** E08-01 · **RF/RNF:** RF-12, RNF-42 · **Tamanho:** S

### E08-04 Deep link e compartilhar
- **Objetivo:** do link ao imóvel na câmera certa.
- **Escopo:** URL do imóvel abre a vitrine com seleção e câmera (E05-05); botão Compartilhar (Web Share no celular; copiar link no desktop, com fallback de seleção de texto); UTMs preservadas até o lead.
- **Entrega esperada:** teste ponta a ponta do fluxo 7.1 até a ficha.
- **Não fazer:** encurtador de links próprio.
- **Depende de:** E08-01, E05-05 · **RF/RNF:** RF-14, RF-16 · **Tamanho:** S
