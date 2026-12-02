# Decisões pendentes (tomadas sem a pessoa responsável)

Cada item registra a escolha conservadora feita e como reverter.

## 1. 2026-12-02 — Pré-voo — Link privado do protótipo no README
- Contexto: o README, agora público, cita a URL do Artifact do protótipo (marcado como privado).
- Opções: manter; remover do README; remover também do histórico.
- Escolha: remover do README na E01-01 (o link privado não abre para terceiros; histórico não é reescrito).
- Como reverter: recolocar a linha no README.

## 2. 2026-12-02 — E03-01/02 — Texto dos botões em preto sobre o azul
- Contexto: branco sobre `#0096f7` dá contraste 3,1:1 e viola o RNF-41 (4,5:1).
- Opções: texto preto sobre o azul do guia; escurecer o azul e manter texto branco; aceitar branco com contraste baixo.
- Escolha: texto preto (cumpre o RNF-41 sem mudar a cor do guia). Entraram também as cores de erro `#c22d00` e contorno de campo `#8a8a8a`.
- Como reverter: trocar os tokens em `packages/ui/src/styles/tokens.css` (um azul mais escuro permite voltar ao texto branco).
