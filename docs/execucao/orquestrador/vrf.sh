#!/usr/bin/env bash
# pnpm verify com uma única repetição se falhar (banco remoto instável sob carga). A falha fica registrada.
export VERIFY_SLOTS=1
pnpm verify >verify.log 2>&1 && { rm -f verify.log; exit 0; }
echo "1a tentativa falhou: $(grep -E 'FAIL |Failed:' verify.log | head -6 | sed 's/\x1b\[[0-9;]*m//g' | tr '\n' ' ' | cut -c1-600)"
node -e "setTimeout(()=>{},60000)"
pnpm verify >verify.log 2>&1 && { echo "repetição verde"; rm -f verify.log; exit 0; }
echo "VERIFY FALHOU"; grep -vE '^\s*$' verify.log | sed 's/\x1b\[[0-9;]*m//g' | grep -E 'FAIL|Error|error|Failed|✗|×' | head -30; rm -f verify.log; exit 1
