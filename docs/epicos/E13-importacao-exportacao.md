# E13 — Importação e exportação

Milestone: **M4** · Trilha: **E (Plataforma)** · Área de código: `apps/web/src/routes/(painel)/importar`, `apps/jobs/src/{import,feeds,export}`, `packages/shared/src/vrsync`
Referências no PRD: §6.5, §13, D15, RF-47, RF-48, RF-82, tarefa P3

**Objetivo:** trocar de sistema sem dor (entrar e sair) e publicar nos portais sem retrabalho.
**Escopo:** importador VRSync (arquivo e URL), CSV, geocodificação em fila, feed de exportação VRSync, exportação completa da conta.
**Entrega esperada:** carteira de 200 imóveis importada com relatório; feed aceito pelo validador do Grupo OLX; exportação completa baixável.
**Não fazer:** integração por API com CRMs específicos; feed Imovelweb (V2); DWV/Órulo (V2, D23).

---

### E13-01 Importador VRSync
- **Objetivo:** ler o XML que os CRMs já geram para os portais.
- **Escopo:** parser em streaming tolerante a variações (campos ausentes, maiúsculas, tags extras); mapeamento para o contrato do imóvel; download das fotos para o R2 (fila); imóveis entram como rascunho; relatório por imóvel (importado, aviso, erro); reimportação não duplica (chave `ListingID` de origem).
- **Entrega esperada:** passa nos 3 XMLs reais da tarefa P3 e na especificação VRSync.
- **Não fazer:** publicar automaticamente o que foi importado.
- **Depende de:** E02-06, E10-05 · **RF/RNF:** RF-47, D15 · **Tamanho:** L

### E13-02 Importação por URL com sincronização
- **Objetivo:** quem ainda usa outro CRM mantém tudo igual por um tempo.
- **Escopo:** URL de feed cadastrada; sincronização diária (cron) com o mesmo importador; imóveis novos entram como rascunho, alterados atualizam, removidos são pausados.
- **Entrega esperada:** teste com feed alterado entre duas execuções.
- **Não fazer:** sincronização mais frequente que diária.
- **Depende de:** E13-01 · **RF/RNF:** RF-47 · **Tamanho:** S

### E13-03 Importação por CSV
- **Objetivo:** para quem tem carteira em planilha.
- **Escopo:** modelo para baixar, validação por linha, mesmo relatório do E13-01.
- **Entrega esperada:** planilha de 100 linhas importada com erros apontados por linha.
- **Não fazer:** importar fotos por CSV além de URLs.
- **Depende de:** E13-01 · **RF/RNF:** RF-47 · **Tamanho:** S

### E13-04 Geocodificação e fila de localização
- **Objetivo:** imóveis importados sem lat/long ganham um ponto inicial.
- **Escopo:** CEP (BrasilAPI/ViaCEP) + Nominatim respeitando 1 req/s com cache permanente; resultado marcado como "a revisar"; fila "precisa de localização" no painel (E10-01) para o corretor confirmar o pin.
- **Entrega esperada:** 200 endereços processados respeitando o limite; nenhum imóvel importado publicado sem confirmação do pin.
- **Não fazer:** Google Geocoding no MVP (só se o Nominatim falhar demais: registrar ADR).
- **Depende de:** E13-01 · **RF/RNF:** RF-41, RF-47 · **Tamanho:** S

### E13-05 Feed VRSync de exportação
- **Objetivo:** publicar no ZAP/VivaReal a partir do Imobiliary.
- **Escopo:** URL privada com token por organização; mapeamento nível → `displayAddress` (exata=All, rua=Street, aproximada=Neighborhood); endereço completo sempre; lat/long só no nível exato; mínimo de 5 fotos (imóvel com menos fica fora do feed e aparece aviso no painel); vendidos, alugados e pausados saem na hora; cache curto.
- **Entrega esperada:** feed validado contra a especificação VRSync; testes do mapeamento.
- **Não fazer:** escolher tipo de destaque pago dos portais pelo corretor no MVP (usar STANDARD).
- **Depende de:** E02-06 · **RF/RNF:** RF-48 · **Tamanho:** M

### E13-06 Exportação completa da conta
- **Objetivo:** sair é tão fácil quanto entrar (anti-lock-in).
- **Escopo:** gera XML VRSync + CSV de imóveis, ZIP de fotos originais, CSV de leads; link temporário por e-mail; disponível por 90 dias após cancelar; registro em auditoria.
- **Entrega esperada:** exportação de uma conta com 200 imóveis concluída em < 15 min.
- **Não fazer:** exportar dados de outras organizações (RLS).
- **Depende de:** E13-05 · **RF/RNF:** RF-82, RNF-25 · **Tamanho:** M
