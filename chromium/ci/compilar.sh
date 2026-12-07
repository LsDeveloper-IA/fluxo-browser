#!/usr/bin/env bash
# Compila o que der até sobrar tempo só para guardar o estado (o GitHub mata
# o job em 6 h). Escreve pronto=true em $GITHUB_OUTPUT quando o Helium.app sai.
set -uo pipefail
dir="$HELIUM_DIR"
cd "$dir"
# shellcheck disable=SC1091
source devutils/shared.sh

agora=$(date +%s)
# Limite do job: 355 min. Por padrão compila até o minuto 290 do job e
# reserva o resto para parar o siso com calma, compactar e enviar o estado.
limite=${MINUTOS_LIMITE:-290}
orcamento=$(( JOB_INICIO + limite * 60 - agora ))
if [ "$orcamento" -lt 300 ]; then
  echo "::error::Sobrou pouco tempo para compilar ($orcamento s)"; exit 1
fi
echo "Tempo para compilar nesta etapa: $(( orcamento / 60 )) min"

echo "Estado do siso no início:"; ls -la "$_out_dir"/.siso* 2>/dev/null || echo "(nenhum)"
log="$RUNNER_TEMP/build.log"
( helium_build ) > "$log" 2>&1 &
pid=$!
estourou=false
while kill -0 "$pid" 2>/dev/null; do
  sleep 30
  if [ $(( $(date +%s) - agora )) -ge "$orcamento" ]; then
    estourou=true
    echo "Tempo da etapa acabou: pedindo ao siso para parar e salvar o estado"
    # Só o binário do siso recebe SIGINT: ele termina os passos em andamento e
    # grava out/Default/.siso_fs_state. Sem esse arquivo, a etapa seguinte
    # recompila tudo do zero (foi o que aconteceu no primeiro run).
    pkill -INT -x siso || pkill -INT -f 'cipd/siso' || true
    for _ in $(seq 1 180); do
      pgrep -x siso >/dev/null || pgrep -f 'cipd/siso' >/dev/null || break
      sleep 5
    done
    if pgrep -x siso >/dev/null || pgrep -f 'cipd/siso' >/dev/null; then
      echo "::warning::siso não parou em 15 min; forçando"
      pkill -KILL -x siso || pkill -KILL -f 'cipd/siso' || true
    fi
    pkill -KILL -f autoninja || true
    break
  fi
done
wait "$pid"; codigo=$?
fim=$(date +%s)

minutos=$(( (fim - agora) / 60 ))
total=$(( $(cat build/minutos_compilando.txt 2>/dev/null || echo 0) + minutos ))
echo "$total" > build/minutos_compilando.txt
inicio_prog=$(grep -Eo '^\[[0-9]+/[0-9]+\]' "$log" | head -1 || true)
progresso=$(grep -Eo '^\[[0-9]+/[0-9]+\]' "$log" | tail -1 || true)
echo "Estado do siso no fim:"; ls -la "$_out_dir"/.siso* 2>/dev/null || echo "(nenhum)"
tail -40 "$log"

{
  echo "## Compilação (etapa $ETAPA)"
  echo "Compilou por $minutos min nesta etapa · total até aqui: $total min · começou em ${inicio_prog:-?} · terminou em ${progresso:-?}"
  echo "Estado do siso salvo: $(ls "$_out_dir"/.siso_fs_state >/dev/null 2>&1 && echo sim || echo NÃO)"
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
