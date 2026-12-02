#!/usr/bin/env bash
# Entorno por município (E04-05): build.sh {ibge}... | --abc [--vizinhos ibge,...] [--offline] [--force]
# Funciona no Git Bash e no Linux; o Python é resolvido por pipeline/python.mjs.
set -euo pipefail
dir="$(dirname -- "${BASH_SOURCE[0]}")"
exec node "$dir/../python.mjs" -m entorno.build "$@"
