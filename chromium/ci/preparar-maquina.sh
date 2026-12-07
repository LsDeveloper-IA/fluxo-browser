#!/usr/bin/env bash
# Prepara o runner macOS do GitHub para compilar o Helium:
# libera disco, escolhe o Xcode 26 e instala as dependências do docs/building.md.
set -euo pipefail

echo "## Máquina (etapa ${ETAPA:-?})" >> "$GITHUB_STEP_SUMMARY"
cpus=$(sysctl -n hw.ncpu)
ram_gb=$(( $(sysctl -n hw.memsize) / 1024 / 1024 / 1024 ))
echo "CPUs: $cpus · RAM: ${ram_gb} GB" | tee -a "$GITHUB_STEP_SUMMARY"
echo "Disco livre antes da limpeza: $(df -h / | awk 'NR==2{print $4}')" | tee -a "$GITHUB_STEP_SUMMARY"

# Escolhe o Xcode 26 mais novo e apaga os outros (cada um ocupa ~10 GB).
xcode=$(ls -d /Applications/Xcode_26*.app 2>/dev/null | sort -V | tail -1 || true)
if [ -z "$xcode" ]; then
  echo "::error::Nenhum Xcode 26 neste runner"; ls -d /Applications/Xcode*; exit 1
fi
sudo xcode-select -s "$xcode/Contents/Developer"
echo "Xcode: $xcode" | tee -a "$GITHUB_STEP_SUMMARY"
for x in /Applications/Xcode*.app; do
  [ "$(cd "$x" && pwd -P)" = "$(cd "$xcode" && pwd -P)" ] && continue
  [ -L "$x" ] && continue
  sudo rm -rf "$x" &
done
sudo rm -rf ~/Library/Android /usr/local/share/dotnet ~/.dotnet ~/hostedtoolcache/CodeQL \
  /Library/Developer/CoreSimulator/Profiles/Runtimes /Users/runner/Library/Developer/CoreSimulator \
  /usr/local/lib/node_modules /opt/homebrew/share/powershell 2>/dev/null &
wait || true
xcrun simctl delete all >/dev/null 2>&1 || true
echo "Disco livre depois da limpeza: $(df -h / | awk 'NR==2{print $4}')" | tee -a "$GITHUB_STEP_SUMMARY"

brew install wget zstd coreutils readline >/dev/null
brew unlink binutils >/dev/null 2>&1 || true
python3 -m pip install --quiet requests pillow
xcodebuild -downloadComponent MetalToolchain >/dev/null || xcodebuild -downloadComponent MetalToolchain
