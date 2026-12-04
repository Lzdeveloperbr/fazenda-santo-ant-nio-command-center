#!/data/data/com.termux/files/usr/bin/bash
# Instala a ponte do WhatsApp da Fazenda Santo Antônio no Termux.
# Uso: bash instalar.sh [ramo]   (padrão: main)
set -euo pipefail
REF="${1:-main}"
BASE="https://raw.githubusercontent.com/Lzdeveloperbr/fazenda-santo-ant-nio-command-center/${REF}/tools/whatsapp-termux"
DEST="$HOME/bot-granja"

echo "==> Atualizando pacotes do Termux"
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts curl unzip

SRC="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DEST"
if [ -f "$SRC/bot.mjs" ] && [ "$SRC" != "$DEST" ]; then
  echo "==> Copiando o bot do .zip para $DEST"
  for f in bot.mjs package.json .env.example iniciar.sh README.md; do
    [ -f "$SRC/$f" ] && cp "$SRC/$f" "$DEST/$f"
  done
  cd "$DEST"
else
  echo "==> Baixando o bot para $DEST"
  cd "$DEST"
  for f in bot.mjs package.json .env.example iniciar.sh; do
    curl -fsSL "$BASE/$f" -o "$f"
  done
fi
chmod +x iniciar.sh
[ -f .env ] || cp .env.example .env

# Preenche o .env perguntando só o necessário (não mexe no que já está preenchido).
setv() { # setv CHAVE valor
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
getv() { grep "^$1=" .env | head -1 | cut -d= -f2-; }
if [ -z "$(getv PHONE | tr -cd 0-9)" ] || [ "$(getv PHONE)" = "55DDDNUMERO" ]; then
  read -rp "Seu número do WhatsApp (55 + DDD + número, ex.: 5544999990000): " P </dev/tty
  setv PHONE "$(echo "$P" | tr -cd 0-9)"
fi
if [ -z "$(getv ALLOWED)" ]; then
  read -rp "Número do seu irmão (ou outros, separados por vírgula; Enter para pular): " A </dev/tty
  setv ALLOWED "$(echo "$A" | tr -cd '0-9,')"
fi
NEW_SECRET=""
if [ -z "$(getv BRIDGE_SECRET)" ]; then
  NEW_SECRET="$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
  setv BRIDGE_SECRET "$NEW_SECRET"
fi
chmod 600 .env

echo "==> Instalando dependências (pode demorar alguns minutos)"
npm install --omit=dev --legacy-peer-deps --no-audit --no-fund

echo
echo "✅ Instalado em ~/bot-granja"
if [ -n "$NEW_SECRET" ]; then
  cat <<MSG

👉 Falta 1 coisa no Lovable: crie o segredo abaixo (Cloud › Secrets):
   Nome:  WHATSAPP_BRIDGE_SECRET
   Valor: $NEW_SECRET
   (copie segurando o dedo em cima; não mande para ninguém)
MSG
fi
cat <<'MSG'

Depois inicie o bot:
  cd ~/bot-granja && ./iniciar.sh
(na 1ª vez aparece um código para conectar no WhatsApp)
MSG
