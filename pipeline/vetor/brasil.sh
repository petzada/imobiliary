#!/usr/bin/env bash
# Base 2D do Brasil (E04-08): brasil.sh [--offline] [--force] [--sem-mar]
# Funciona no Git Bash e no Linux; o Python é resolvido por pipeline/python.mjs.
set -euo pipefail
dir="$(dirname -- "${BASH_SOURCE[0]}")"
exec node "$dir/../python.mjs" -m vetor.brasil "$@"
