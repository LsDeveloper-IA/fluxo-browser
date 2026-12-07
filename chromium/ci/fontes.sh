#!/usr/bin/env bash
# Etapa 1: baixa o helium-macos na versão pedida, baixa as fontes do Chromium
# já preparadas pelo Helium, aplica os patches e configura a build.
set -euo pipefail
ref="$1"
dir="$HELIUM_DIR"

t0=$(date +%s)
git clone --quiet --recurse-submodules --branch "$ref" --depth 1 \
  https://github.com/imputnet/helium-macos.git "$dir"
cd "$dir"
# shellcheck disable=SC1091
source devutils/shared.sh
prepare_sources true
t1=$(date +%s)
configure_build arm64 release
t2=$(date +%s)
rm -rf "$_download_cache"

{
  echo "## Fontes"
  echo "Helium: \`$ref\` (Chromium $(cat "$dir/helium-chromium/chromium_version.txt" 2>/dev/null || echo ?))"
  echo "Baixar + preparar fontes: $(( (t1 - t0) / 60 )) min · configurar: $(( (t2 - t1) / 60 )) min"
  echo "Tamanho de build/src: $(du -sh "$dir/build/src" | cut -f1) · disco livre: $(df -h / | awk 'NR==2{print $4}')"
  echo
  echo '```'
  cat "$_out_dir/args.gn"
  echo '```'
} | tee -a "$GITHUB_STEP_SUMMARY"
echo "0" > "$dir/build/minutos_compilando.txt"
cd "$dir"
