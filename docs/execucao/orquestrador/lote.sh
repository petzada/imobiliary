#!/usr/bin/env bash
# Integra PRs de issue e leva épicos à main, com um só `pnpm verify` por árvore:
# quando há commit novo, o push roda o verify pelo hook pre-push; senão o verify roda aqui.
# Uso (dentro da worktree _int): bash lote.sh "<pr[:prefixo-da-branch-que-prevalece] ...>" "slug:Título" ...
R=petzada/imobiliary
S="$(dirname "$0")"
export VERIFY_SLOTS=1
limpa() { sed 's/\x1b\[[0-9;]*m//g'; }

# Mescla origin/$1 no checkout atual. $2 = prefixo em que "ours" prevalece.
mescla() { mescla_ref "origin/$1" "$2"; }
mescla_ref() {
  git merge -q --no-edit "$1" >/dev/null 2>&1 && return 0
  local f
  for f in $(git diff --name-only --diff-filter=U); do
    if [ "$f" = "pnpm-lock.yaml" ]; then continue
    elif [ -n "$2" ] && [[ "$f" == $2* ]]; then git checkout -q --ours -- "$f" && git add "$f"
    else echo "  CONFLITO: $(git diff --name-only --diff-filter=U | tr '\n' ' ')"; git merge --abort; return 1; fi
  done
  if git diff --name-only --diff-filter=U | grep -qx pnpm-lock.yaml; then
    git checkout -q --theirs pnpm-lock.yaml && pnpm install --lockfile-only >/dev/null 2>&1 && git add pnpm-lock.yaml || { git merge --abort; return 1; }
  fi
  git commit -q --no-edit
}

# Garante o checkout atual verificado e publicado em refs/heads/$1.
publica() {
  pnpm i --frozen-lockfile >/dev/null 2>&1 || { echo "  falha no pnpm i"; return 1; }
  if [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$1")" ]; then
    bash "$S/vrf.sh" 2>&1 | limpa
    return "${PIPESTATUS[0]}"
  fi
  local t
  for t in 1 2; do
    git push -q origin "HEAD:refs/heads/$1" >push.log 2>&1 && { rm -f push.log; return 0; }
    echo "  tentativa $t falhou: $(limpa <push.log | grep -E 'FAIL |Failed:|rejected' | head -5 | tr '\n' ' ' | cut -c1-500)"
    [ "$t" = 1 ] && node -e "setTimeout(()=>{},60000)"
  done
  rm -f push.log
  return 1
}

for item in $1; do
  n="${item%%:*}"; own=""; [ "$item" != "$n" ] && own="${item#*:}"
  read -r branch base < <(gh pr view "$n" --repo $R --json headRefName,baseRefName --jq '.headRefName+" "+.baseRefName')
  git fetch -q --prune origin
  git switch -q --detach "origin/$branch" || { echo "PR $n: sem branch"; continue; }
  inicio="$(git rev-parse HEAD)"
  # PR empilhado no anterior (já mesclado por squash): primeiro mescla a cabeça final do pai,
  # com base comum correta, e depois registra o squash como já incorporado (mesma árvore).
  if [ -n "$pai0" ] && [ "$base" = "$pai_base" ] && git merge-base --is-ancestor "$(git merge-base "$pai0" HEAD)" HEAD &&
     ! git merge-base --is-ancestor "$(git merge-base "$pai0" HEAD)" "origin/$base"; then
    mescla_ref "$pai_fim" || { echo "PR $n: fora (conflito com o PR pai)"; continue; }
    git merge -q --no-edit -s ours "$pai_squash"
  fi
  mescla "$base" "$own" || { echo "PR $n: fora (conflito)"; continue; }
  if git diff "origin/$base"...HEAD | grep -qE '^\+.*(npg_[A-Za-z0-9]{8}|sk-ant-[A-Za-z0-9]|BEGIN (RSA |EC )?PRIVATE KEY)'; then echo "PR $n: POSSIVEL SEGREDO"; continue; fi
  publica "$branch" || { echo "PR $n: fora (verify)"; continue; }
  fim="$(git rev-parse HEAD)"
  ok=""
  for t in 1 2 3; do
    gh pr merge "$n" --repo $R --squash --delete-branch >/dev/null 2>merge.err && { ok=1; break; }
    node -e "setTimeout(()=>{},5000)"
  done
  if [ -n "$ok" ]; then
    echo "PR $n mesclado em $base"
    git fetch -q --prune origin
    pai0="$inicio"; pai_fim="$fim"; pai_base="$base"; pai_squash="$(git rev-parse "origin/$base")"
  else
    echo "PR $n: merge falhou"; cat merge.err
  fi
  rm -f merge.err
done
shift
for e in "$@"; do
  b="${e%%:*}"; t="${e#*:}"
  git fetch -q --prune origin
  git switch -q --detach "origin/epic/$b" || { echo "$b: sem branch"; continue; }
  mescla main "" || { echo "$b: fora da main (conflito)"; continue; }
  publica "epic/$b" || { echo "$b: fora da main (verify)"; continue; }
  url="$(gh pr list --repo $R --base main --head "epic/$b" --json url --jq '.[0].url')"
  [ -n "$url" ] || url="$(gh pr create --repo $R --base main --head "epic/$b" --title "$t" --body "Integração do épico. pnpm verify verde." 2>&1 | tail -1)"
  ok=""
  for t2 in 1 2 3; do
    gh pr merge "$url" --repo $R --merge >/dev/null 2>merge.err && { ok=1; break; }
    node -e "setTimeout(()=>{},5000)"
  done
  [ -n "$ok" ] && echo "$b na main: $url" || { echo "$b: merge falhou"; cat merge.err; }
  rm -f merge.err
done
git fetch -q --prune origin
git switch -q --detach origin/main
echo "main em $(git rev-parse --short HEAD)"
