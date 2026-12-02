#!/usr/bin/env bash
# Recorte OSM por município (E04-01): extract.sh {ibge}... | --abc [--offline] [--force]
# Funciona no Git Bash e no Linux; o Python é resolvido por pipeline/python.mjs.
set -euo pipefail
dir="$(dirname -- "${BASH_SOURCE[0]}")"
exec node "$dir/../python.mjs" -m osm.extract "$@"
