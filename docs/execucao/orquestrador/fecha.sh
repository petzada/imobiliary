#!/usr/bin/env bash
# Com o merge da main já resolvido e commitado no checkout atual: publica no épico
# (o hook pre-push roda o verify desta árvore) e mescla o épico na main.
# Uso: bash fecha.sh <slug-do-epico> "Título"
R=petzada/imobiliary
S="$(dirname "$0")"
export VERIFY_SLOTS=1
b="$1"
pnpm i --frozen-lockfile >/dev/null 2>&1
if ! git push -q origin "HEAD:refs/heads/epic/$b" >push.log 2>&1; then
  echo "$b: push/verify falhou"
  sed 's/\x1b\[[0-9;]*m//g' push.log | grep -vE '^\s*$' | grep -E 'FAIL|Error|error|Failed|✗|×|rejected' | head -30
  sed 's/\x1b\[[0-9;]*m//g' push.log | tail -15
  rm -f push.log
  exit 1
fi
rm -f push.log
git fetch -q --prune origin
url="$(gh pr list --repo $R --base main --head "epic/$b" --json url --jq '.[0].url')"
[ -n "$url" ] || url="$(gh pr create --repo $R --base main --head "epic/$b" --title "$2" --body "Integração do épico. pnpm verify verde no push." 2>&1 | tail -1)"
for t in 1 2 3 4; do
  gh pr merge "$url" --repo $R --merge >/dev/null 2>merge.err && { rm -f merge.err; echo "$b na main: $url"; git fetch -q --prune origin; exit 0; }
  node -e "setTimeout(()=>{},5000)"
done
echo "$b: merge falhou"; cat merge.err; rm -f merge.err; exit 2
