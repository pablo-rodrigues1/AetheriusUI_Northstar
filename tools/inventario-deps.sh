#!/usr/bin/env bash
# Lista toda referência a Meridian/Prisma/Untarnished nos repositórios oficiais (arquivo:linha:trecho).
# Exclui node_modules, build, dist, pacotes gerados (.packages), docs e .md.
# uso: tools/inventario-deps.sh [pasta-oficial] > saida.txt
OFICIAL="${1:-C:/Code/Aetherius - OFICIAL}"
cd "$OFICIAL" || exit 1
grep -rniE "meridian|prisma|untarnished" \
  --exclude-dir=node_modules --exclude-dir=build --exclude-dir=dist --exclude-dir=.packages --exclude-dir=docs \
  --exclude='*.zip' --exclude='*.md' \
  aetherius-client-main aetherius-server-main aetherius-launcher-main | cut -c1-220
