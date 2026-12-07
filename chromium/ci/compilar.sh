#!/usr/bin/env bash
# Compila o que der até sobrar tempo só para guardar o estado (o GitHub mata
# o job em 6 h). Escreve pronto=true em $GITHUB_OUTPUT quando o Helium.app sai.
set -uo pipefail
dir="$HELIUM_DIR"
cd "$dir"
# shellcheck disable=SC1091
source devutils/shared.sh

agora=$(date +%s)
# Limite do job: 355 min. Reserva 50 min para compactar e enviar o estado.
orcamento=$(( JOB_INICIO + 305 * 60 - agora ))
if [ "$orcamento" -lt 600 ]; then
  echo "::error::Sobrou pouco tempo para compilar ($orcamento s)"; exit 1
fi
echo "Tempo para compilar nesta etapa: $(( orcamento / 60 )) min"

log="$RUNNER_TEMP/build.log"
( helium_build ) > "$log" 2>&1 &
pid=$!
estourou=false
while kill -0 "$pid" 2>/dev/null; do
  sleep 30
  if [ $(( $(date +%s) - agora )) -ge "$orcamento" ]; then
    estourou=true
    echo "Tempo da etapa acabou: interrompendo a build com segurança"
    pkill -INT -f 'siso' || true
    pkill -INT -f 'autoninja' || true
    for _ in $(seq 1 24); do kill -0 "$pid" 2>/dev/null || break; sleep 5; done
    pkill -KILL -f 'siso' || true
    pkill -KILL -f 'autoninja' || true
    break
  fi
done
wait "$pid"; codigo=$?
fim=$(date +%s)

minutos=$(( (fim - agora) / 60 ))
total=$(( $(cat build/minutos_compilando.txt 2>/dev/null || echo 0) + minutos ))
echo "$total" > build/minutos_compilando.txt
progresso=$(grep -Eo '[0-9]+/[0-9]+' "$log" | tail -1 || true)
tail -40 "$log"

{
  echo "## Compilação (etapa $ETAPA)"
  echo "Compilou por $minutos min nesta etapa · total até aqui: $total min · progresso: ${progresso:-?}"
  echo "Disco livre: $(df -h / | awk 'NR==2{print $4}')"
} | tee -a "$GITHUB_STEP_SUMMARY"

if [ "$estourou" = true ]; then
  echo "pronto=false" >> "$GITHUB_OUTPUT"
  exit 0
fi
if [ "$codigo" -ne 0 ]; then
  echo "::error::A build falhou (código $codigo). Veja o fim do log acima."
  { echo '```'; grep -E 'FAILED|error' "$log" | tail -30; echo '```'; } >> "$GITHUB_STEP_SUMMARY"
  exit "$codigo"
fi
echo "Build completa em $total min de compilação" | tee -a "$GITHUB_STEP_SUMMARY"
echo "pronto=true" >> "$GITHUB_OUTPUT"
