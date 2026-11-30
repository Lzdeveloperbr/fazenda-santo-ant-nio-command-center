#!/data/data/com.termux/files/usr/bin/bash
# Instala a ponte do WhatsApp da Fazenda Santo Antônio no Termux.
# Uso: bash instalar.sh [ramo]   (padrão: main)
set -euo pipefail
REF="${1:-main}"
BASE="https://raw.githubusercontent.com/Lzdeveloperbr/fazenda-santo-ant-nio-command-center/${REF}/tools/whatsapp-termux"
DEST="$HOME/bot-granja"

echo "==> Atualizando pacotes do Termux"
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts curl

echo "==> Baixando o bot para $DEST"
mkdir -p "$DEST" && cd "$DEST"
for f in bot.mjs package.json .env.example iniciar.sh; do
  curl -fsSL "$BASE/$f" -o "$f"
done
chmod +x iniciar.sh
[ -f .env ] || cp .env.example .env

echo "==> Instalando dependências (pode demorar alguns minutos)"
npm install --omit=dev --legacy-peer-deps --no-audit --no-fund

cat <<'MSG'

✅ Instalado em ~/bot-granja

Próximos passos:
  1) cd ~/bot-granja && nano .env      (preencha e salve: Ctrl+O, Enter, Ctrl+X)
  2) ./iniciar.sh                      (aparece o código de pareamento na 1ª vez)
MSG
