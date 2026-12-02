# Scripts de integração do orquestrador

Rodar com `bash` dentro de uma worktree de integração (nunca na pasta principal).

- `lote.sh "<pr[:prefixo-da-branch-que-prevalece] ...>" "slug-do-epico:Título" ...`: mescla PRs nos épicos e leva os épicos à `main`, com um `pnpm verify` por árvore.
- `fecha.sh <slug-do-epico> "Título"`: depois de resolver um conflito à mão e commitar, publica no épico e mescla na `main`.
- `vrf.sh`: `pnpm verify` com uma repetição se falhar, registrando a falha.

Os scripts usam `VERIFY_SLOTS`; deixe em 1 nesta máquina.
