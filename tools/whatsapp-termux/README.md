# Bot da granja no seu próprio WhatsApp (Termux + Baileys)

Com esta ponte, o celular com o Termux fica conectado ao **seu WhatsApp** como "aparelho
conectado" (igual ao WhatsApp Web). Ela repassa ao site:

- o que **você** escreve ou grava na conversa **"Você" (mensagem para mim)**;
- o que os números liberados em `ALLOWED` (ex.: seu irmão) **mandam para você**.

Nenhuma outra conversa sai do celular. O site entende a mensagem (regras + Gemini), responde
o resumo na mesma conversa e só grava depois que alguém responde **SIM**.

> ⚠️ O Baileys **não é oficial** do WhatsApp. O WhatsApp pode bloquear números que usam
> automação não oficial. Use só para a granja, sem mandar mensagens em massa. O caminho
> oficial (chip próprio do bot na API da Meta) continua disponível em Configurações › WhatsApp.

## 1. No site (uma vez)

1. **Atualize o banco**: rode `docs/sql/atualizar_banco_0015_0028.sql` no SQL Editor do
   Supabase (faça backup antes). Sem isso as tabelas do bot não existem.
2. **Crie a senha da ponte**: uma senha longa e aleatória (pelo menos 24 caracteres). No
   Termux dá para gerar com:
   `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
3. **Segredos da função** (Supabase › Edge Functions › Secrets, ou Lovable Cloud):
   - `WHATSAPP_BRIDGE_SECRET` = a senha acima
   - `GEMINI_API_KEY` = chave do Google AI Studio (para áudio e frases livres)
4. **Publique a função** `whatsapp-bot`.
5. **Configurações › WhatsApp › Números autorizados**: cadastre o seu número e o do seu irmão,
   cada um ligado à conta de quem usa (seu irmão precisa ter login no site).

## 2. No celular (Termux)

Instale o **Termux pelo F-Droid** (a versão da Play Store é antiga). Depois cole:

```bash
curl -fsSL https://raw.githubusercontent.com/Lzdeveloperbr/fazenda-santo-ant-nio-command-center/main/tools/whatsapp-termux/instalar.sh -o instalar.sh && bash instalar.sh main
```

O instalador pergunta o seu número e o do irmão, gera a senha da ponte e mostra o valor
para criar no Lovable como `WHATSAPP_BRIDGE_SECRET`. Para conferir ou mudar depois:

```bash
cd ~/bot-granja && nano .env
```

| Campo | O que colocar |
|---|---|
| `FUNCTION_URL` | já vem preenchido com o endereço do site |
| `BRIDGE_SECRET` | a mesma senha de `WHATSAPP_BRIDGE_SECRET` |
| `PHONE` | seu número só com dígitos: 55 + DDD + número |
| `ALLOWED` | números do irmão e de quem mais puder lançar, separados por vírgula |
| `SELF_CHAT` | `1` para usar a conversa "Você" |
| `DAILY_AT` | horário do resumo da manhã (ex.: `06:30`; `0` desliga) |
| `DAILY_TO` | (opcional) outros números que recebem o resumo (precisam estar em `ALLOWED`) |
| `QUIET` | `1` esconde as mensagens técnicas da criptografia (`Closing session…`) |

Salve (Ctrl+O, Enter, Ctrl+X) e inicie:

```bash
./iniciar.sh
```

Na primeira vez aparece um **código de pareamento** (ex.: `ABCD-EFGH`). No celular do
número: **WhatsApp › ⋮ › Aparelhos conectados › Conectar aparelho › Conectar com número de
telefone** e digite o código. Pronto: a sessão fica salva na pasta `auth`.

## 3. Uso

Mande na conversa "Você" (ou seu irmão manda para o seu número):

- `porca 131 pariu hoje, 12 vivos, 1 natimorto`
- `morreu um leitão da 131, esmagado`
- `vacinei as porcas 131 e 132 com parvovirose`
- `inseminei a 141 hoje` · `desmamei a 131, 11 leitões, 75 kg no total` · `pesei a 131 deu 215 kg`
- `pesei os leitões da 131, média de 6,5 kg`
- `chegaram 40 sacos de ração lactação por R$ 3.200` · `usei 5 sacos de ração gestação`
- `chegaram 2 caixas de luva` · `usei 10 seringas`
- perguntas: `ficha da 131` (ou só `131?`) · `quanto gastei esse mês?` · `tem conta pra pagar?` ·
  `quanto tem de ração?` · `o que tá acabando?` · `números do mês` · `quem tá pra cobrir?` ·
  `quais leitões tem que vacinar?` · `o que eu lancei hoje?` · `resumo da manhã`
- áudio também funciona (até 3 minutos)
- **foto** da página do caderno: o bot lê e mostra o que entendeu para você conferir (número
  que não dá para ler fica de fora; ele avisa)

O bot responde com o resumo. Responda **SIM** para gravar ou **NÃO** para cancelar.
Errou alguma coisa? Responda corrigindo: `não, foram 11` · `é a 132` · `foi ontem`.
Se o brinco não existir, ele sugere os parecidos (ex.: `1311` → `131`).

Todo dia às 06:30 (mude em `DAILY_AT`) o bot manda na conversa "Você" o **resumo da manhã**:
manejos do dia, leitões para vacinar, partos da semana, tarefas, contas que vencem e o que está
acabando no estoque. Esse resumo não é apagado sozinho.
Depois do SIM, o bot **apaga a conversa do lançamento** (sua mensagem, o resumo e o "sim") e deixa
só o ✅. Depois do NÃO, apaga tudo. Perguntas e respostas ficam. Para desligar: `CLEAN=0` no `.env`.

Qualquer outra coisa (preço do suíno, clima, uma conta, dúvida de manejo) o bot responde com o
Gemini, pesquisando na internet quando precisa. Ele não indica remédio nem dose: isso é com o veterinário.

As mensagens `Closing session: SessionEntry {...}` que apareciam no Termux são da criptografia do
WhatsApp (normais, não são erro). Agora ficam escondidas; `QUIET=0` no `.env` mostra de novo.

## Manter rodando

- `./iniciar.sh` reinicia sozinho se cair e segura o celular acordado (`termux-wake-lock`).
- Nas configurações do Android, tire o Termux da **otimização de bateria**.
- Para iniciar junto com o celular: instale o app **Termux:Boot** (F-Droid), abra-o uma vez e rode
  `mkdir -p ~/.termux/boot && printf '#!/data/data/com.termux/files/usr/bin/sh\n~/bot-granja/iniciar.sh\n' > ~/.termux/boot/bot-granja && chmod +x ~/.termux/boot/bot-granja`
- Desconectou pelo celular? `rm -rf ~/bot-granja/auth` e rode `./iniciar.sh` para parear de novo.

## Segurança

- O `.env` e a pasta `auth` dão acesso ao seu WhatsApp e à ponte: não compartilhe.
- A ponte não tem chave do banco: ela só fala com a função `whatsapp-bot`, que confere a
  senha, o número cadastrado no site e o perfil de acesso antes de gravar qualquer coisa.
- Trocar a senha: mude `WHATSAPP_BRIDGE_SECRET` no Supabase e `BRIDGE_SECRET` no `.env`.
