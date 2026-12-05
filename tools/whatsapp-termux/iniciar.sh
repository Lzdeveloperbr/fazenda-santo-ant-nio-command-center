#!/data/data/com.termux/files/usr/bin/bash
# Mantém o bot rodando: reinicia sozinho se cair. Para parar: Ctrl+C duas vezes.
cd "$(dirname "$0")"
command -v termux-wake-lock >/dev/null && termux-wake-lock
while true; do
  # bot.log não cresce para sempre: passando de 5 MB, guarda o anterior em bot.log.1
  [ -f bot.log ] && [ "$(wc -c < bot.log)" -gt 5000000 ] && mv -f bot.log bot.log.1
  node bot.mjs 2>&1 | tee -a bot.log
  code=${PIPESTATUS[0]}
  [ "$code" = "2" ] && { echo "Parado. Corrija o que apareceu acima e rode ./iniciar.sh de novo."; exit 2; }
  echo "Bot parou (código $code). Reiniciando em 10 s…"
  sleep 10
done
