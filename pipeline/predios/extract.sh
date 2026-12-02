#!/usr/bin/env bash
# Prédios Overture por município (E04-02): extract.sh {ibge}... | --abc [--release R] [--offline] [--force]
# Funciona no Git Bash e no Linux; o Python é resolvido por pipeline/python.mjs.
set -euo pipefail
dir="$(dirname -- "${BASH_SOURCE[0]}")"
exec node "$dir/../python.mjs" -m predios.extract "$@"
