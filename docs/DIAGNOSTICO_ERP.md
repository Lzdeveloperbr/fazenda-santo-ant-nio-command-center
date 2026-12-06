# Diagnóstico e plano de evolução para ERP — Fazenda Santo Antônio

**Data do levantamento:** 25/11/2026 (atualizado em 26/11/2026 com as Fases 1 a 6) · **Base:** branch `claude/ja-tem-acesso-075ixl`.

Este documento compara o pedido "Projeto Master" (24 seções) com o que **existe e funciona no código hoje**, e define a ordem de entrega. Tela existente não conta como funcionalidade concluída: só está marcado como pronto o que tem gravação real no banco, regra validada e teste.

## 1. Linha de base técnica (antes de qualquer alteração)

| Verificação | Resultado |
|---|---|
| TypeScript (`tsc --noEmit`) | 0 erros |
| Testes (`vitest`) | 45 testes, 8 arquivos, todos passando |
| Build (`vite build`) | OK |
| Lint (`eslint .`) | ~4.600 avisos pré-existentes, quase todos formatação (prettier) e `any`; não bloqueiam build |
| Migrations 0000–0014 | Aplicadas sem erro em PostgreSQL 16 local com esqueleto do Supabase (`tests/db/run.sh`) |
| Stack | React 19, TypeScript, Tailwind 4, TanStack Start/Router/Query, Supabase, Recharts, three.js — preservada |

**Ponto de atenção de segurança:** existe um `.env` no repositório. O `docs/PLANO_EVOLUCAO_OPERACIONAL.md` já recomenda rotacionar credenciais que tenham sido versionadas; isso continua pendente e deve ser feito no painel do Supabase/Lovable (não por código).

## 2. Modelo de dados atual

38 tabelas, todas com RLS por `is_member()` (granja única compartilhada). Equivalências com a lista proposta na seção 24 — **não criar duplicatas**:

| Proposta | Já existe como |
|---|---|
| sows / animals | `sows` (campos mínimos: brinco, nome, raça, nascimento, situação, observações) |
| boars | `boars` |
| breeding_events / inseminations | `breedings` (ciclo, status, heat_check) + `gestation_events` |
| pregnancy_checks | `pregnancy_diagnoses` |
| farrowings / litters | `litters` (vinculada a `breedings`) + livro `litter_events` |
| piglets | `piglet_identifications` (marcação australiana) |
| weaning_events | evento `desmame` em `litter_events` + `weaning_feed_schedules` |
| pens / buildings / sectors | `farm_pens` (código + setor texto) + `pen_records` |
| health_records / treatments / vaccinations | `health_records`, `health_events`, `veterinary_treatment_records`, `medication_records`, `vaccination_records`, `health_samples` |
| medications / medication_stock | `farm_medications`, `farm_medication_lots`, `farm_medication_movements` |
| feed_types / feed_records / inventory | `feed_products`, `feed_movements`, `batch_feed_products`, `batch_feed_movements` |
| financial_transactions | `finance_entries` (receita/despesa, vencimento, pago/pendente, lote) |
| tasks | `tasks` |
| profiles / roles / permissions / users | `profiles`, `user_roles`, **`user_access` (novo, Fase 1)** |
| audit_logs | **`audit_logs` (novo, Fase 1)** |
| farms / farm_settings | não existe — hoje é uma granja só |
| suppliers, employees, notifications, reports | não existem como tabela |

## 3. Situação por seção do pedido

Legenda: ✅ funciona · 🟡 parcial · ❌ não existe

| # | Seção | Situação | O que existe / o que falta |
|---|---|---|---|
| 1 | Preservar projeto | ✅ | Análise feita; mudanças incrementais e não destrutivas |
| 2 | Dashboard | ✅ **Fase 5** | Painel com filtros de período, situação do plantel (15 estados), taxas de parto/concepção, estoque, consumo diário de ração, financeiro, gráficos de 12 meses e alertas inteligentes |
| 3 | Prontuário da matriz | ✅ **Fase 2** | Ver seção 4.1. Falta histórico de mudanças de baia como evento próprio (hoje aparece no Histórico de alterações) |
| 4 | Reprodução | ✅ **Fase 7** | Ciclos, retorno, reprodutores, calendário, indicadores, prazos no banco; observação de cio com início/fim, intensidade e sinais; lotes de sêmen com controle de doses e validade |
| 5 | Gestação | ✅ **Fase 7** | Diagnósticos, perdas, alertas, linha do tempo; condição corporal (escore, toucinho) e alimentação por matriz |
| 6 | Maternidade | ✅ **Fase 3** | Parto com início/fim, responsável, intercorrências, mumificados, refugos e baia; ficha de mortalidade completa; indicadores com denominadores |
| 7 | Leitões | ✅ **Fase 3** | Prontuário individual (sexo, peso, condição, colostragem, ferro, cauda, castração, baia, morte, desmame), pendências, visão por leitegada e adoções |
| 8 | Desmame | ✅ **Fases 3 e 5** | Desmame com machos/fêmeas, peso, destino e baia; idade, peso, mortalidade pré-desmame e intervalo desmame-cio calculados |
| 9 | Sanidade | ✅ **Fase 5** | Protocolos sanitários configuráveis (sem nenhum valor pronto), que só geram lembretes depois de validados por veterinário/gestão; alteração exige nova validação |
| 10 | Estoque e farmácia | ✅ **Fase 4** | Estoque geral (`/almoxarifado`) com entrada, saída, devolução, transferência e ajuste de inventário (só gestão), lote, validade, NF, custo, fornecedor; saldo só por movimentação; saída acima do saldo recusada; alertas consolidados de materiais, ração e farmácia |
| 11 | Ração e nutrição | ✅ **Fase 7** | Rações, consumo por baia/lote, histórico por matriz; planos por fase que só ficam vigentes depois de validados pelo responsável técnico |
| 12 | Baias | ✅ **Fase 7** | Galpão/sala, lotação controlada, mapa 2D interativo por setor › galpão › sala com cores de ocupação e atenção, detalhe da baia (animais, lote, histórico) |
| 13 | Descarte e mortalidade | ✅ **Fases 3–4** | `/mortalidade` com leitões, matrizes e lotes; descarte com destino, valor de venda e lançamento opcional da receita |
| 14 | Indicadores | ✅ **Fase 5** | Relatório de indicadores com período atual × anterior × ano anterior e base de cálculo; matriz × média do plantel; GMD e conversão por lote quando há dados; exportação |
| 15 | Financeiro | ✅ **Fase 4** | Contas a pagar/receber com baixa e atraso, fluxo de caixa com realizado e previsto separados, centros de custo, custo por lote, fornecedores, documento/NF |
| 16 | Calendário | ✅ **Fase 5** | `/agenda` dia/semana/mês com previsões marcadas, protocolos, vacinas, tratamentos, desmames, contas, validades e tarefas; conclusão registra quem executou; sino de lembretes no topo |
| 17 | Santo Antônio AI | ✅ **Fase 6** | `/assistente`: perguntas frequentes calculadas direto dos registros; perguntas livres pela IA (Edge Function `farm-assistant`) usando só o resumo dos dados que o usuário pode ver; resumo do dia, tendências e possíveis falhas de registro; perguntas registradas |
| 18 | Relatórios | ✅ **Fase 5** | `/relatorios` com os 18 relatórios, filtros de período/matriz/lote/usuário, PDF com identidade da fazenda, Excel (.xlsx), CSV e impressão |
| 19 | Usuários e permissões | ✅ **Fase 1** | Ver seção 4 |
| 20 | PWA | ✅ **Fase 6** | Manifest "Fazenda Santo Antônio" com ícones PNG (Android, maskable, iPhone) e atalhos; service worker com páginas offline; fila de registros sem conexão com idempotência, indicador de sincronização e revisão de recusas |
| 21 | Design | 🟡 | Sidebar, tema claro/escuro, cards. Ajustes contínuos por módulo |
| 22 | Busca global | ✅ **Fase 1** | Ctrl+K busca matrizes, reprodutores, baias, lotes, medicamentos e tarefas reais |
| 23 | Auditoria | ✅ **Fase 1** | Ver seção 4 |
| 24 | Banco de dados | 🟡 | Integridade e RLS existentes; isolamento multi-granja não existe (ver decisão pendente) |

## 4. Fase 1 — entregue neste ciclo

**Segurança e rastreabilidade (seções 19, 22 e 23):**

- Migration `0015_perfis_acesso_auditoria.sql` (não destrutiva):
  - Tabela `user_access` com perfis **Administrador, Gerente, Veterinário, Funcionário, Consulta**, ativo/inativo e último acesso.
  - Regras aplicadas **no banco** por políticas RLS restritivas em todas as 35 tabelas da granja: Consulta não grava; só Administrador/Gerente excluem; usuário desativado deixa de ler qualquer dado.
  - `delete_sow` exige Administrador/Gerente; gerar código de convite exige Administrador.
  - Tabela `audit_logs` imutável: usuário, perfil, data/hora, ação, tabela, registro, campos alterados, valor anterior, valor novo e origem (aplicativo, cálculo automático do banco, sistema).
  - Migração dos usuários atuais: os dois primeiros membros viram Administrador; os demais, Funcionário.
- Telas novas: **Equipe e permissões** (`/usuarios`) e **Histórico de alterações** (`/historico`), visíveis só para Administrador/Gerente.
- Aviso de modo somente leitura para o perfil Consulta; botões de excluir matriz ocultos para quem não pode excluir.
- Edge Function `vet-assistant` passou a usar `can_write()` (desativados e Consulta não consomem a IA).
- Busca global com dados reais.
- Testes: 8 novos testes de unidade + teste SQL de RLS/auditoria em PostgreSQL real (`tests/db/run.sh`).

## 4.1 Fase 2 — entregue

**Prontuário da matriz e parâmetros da granja (seções 3 e 4):**

- Migration `0016_prontuario_matriz_parametros.sql` (não destrutiva, só adiciona):
  - Novos campos opcionais em `sows`: linhagem, origem, pai, mãe, entrada na granja, baia (vínculo com `farm_pens`), lote/grupo, peso com data, categoria (leitoa / em preparação / matriz), condição sanitária (observação / tratamento / recuperação), foto e arquivamento com motivo.
  - Regras no banco: entrada não antes do nascimento, peso entre 0 e 500 kg sempre com data, valores de categoria/condição válidos, arquivar exige motivo e perfil Administrador/Gerente (registra quem arquivou).
  - `farm_settings` (linha única): prazos reprodutivos da granja. Antes ficavam no `localStorage` de cada aparelho, então cada celular podia mostrar alertas diferentes. Diagnóstico, transferência para maternidade e idade de desmame ficam **vazios até o responsável técnico configurar**.
  - Bucket privado `sow-photos` (até 5 MB, JPG/PNG/WebP).
- **Situação atual com 15 estados derivados dos registros** (leitoa, em preparação, cio identificado, inseminada, gestante, vazia, transferida, pré-parto, em maternidade, em lactação, desmamada, descartada, morta + condição em tratamento/recuperação/observação), sempre com o motivo exibido. A coluna `status` continua sendo mantida pelos gatilhos existentes, sem conflito.
- Ficha da matriz: foto (câmera no celular), **QR Code que abre a ficha**, todos os campos novos, idade, ordem de parto, editar, arquivar/reativar e **linha do tempo completa** com filtros (coberturas, diagnósticos, ocorrências de gestação, partos, eventos de leitegada, desmames, vacinas, medicamentos e ocorrências).
- Formulário único de cadastro/edição com validação igual à do banco.
- Lista de matrizes: filtro "Cadastros arquivados". Arquivados saem das listas e indicadores, mas a ficha continua acessível.
- Gestação › Configurações grava no banco para toda a granja; só Administrador/Gerente edita.
- Testes: 15 novos de unidade + teste SQL da 0016. Telas conferidas no navegador com dados simulados.

## 4.2 Fase 3 — entregue

- Migration `0017_maternidade_leitoes_instalacoes.sql` (só adiciona): refugos e baia no parto; motivo, peso, responsável, leitão, sexo, destino e vínculo entre leitegadas nos eventos; manejo individual do leitão; galpão/sala nas baias; função `transfer_piglets` (adoção em uma única operação); bloqueio de lotação de matrizes acima da capacidade, exceto Administrador/Gerente.
- O saldo da leitegada continua vindo só do livro de eventos; os novos campos apenas detalham.
- Maternidade: morte exige motivo observado (lista fixa, com aviso de que não é diagnóstico), desmame com sexo/peso/destino, botão "Adoção entre matrizes".
- Telas novas: **Leitões** e **Mortalidade e descarte**.
- Exportação CSV padronizada (protegida contra fórmulas) e seletor de período reutilizável.

## 4.3 Fase 4 — entregue

- Migration `0018_estoque_fornecedores_financeiro.sql`: `suppliers`, `stock_items`, `stock_movements` (imutáveis: sem alteração nem exclusão; correção por ajuste com motivo, só Administrador/Gerente); fornecedor, NF e custo nas entradas de ração e farmácia; centro de custo, data e forma de pagamento e documento no financeiro (pendente não pode ter data de pagamento); destino e valor de venda no descarte.
- Telas: **Estoque geral e fornecedores** e abas novas no Financeiro (contas, fluxo de caixa, custos).
- Pendências conhecidas: o saldo bancário inicial não existe no sistema (o fluxo acumulado começa em zero); ração e medicamentos só entram no custo do lote se tiverem lançamento financeiro.

## 4.4 Fase 5 — entregue

- Migration `0019_agenda_protocolos_sanitarios.sql`: `tasks.created_by/completed_by/notes` (preenchidos pelo banco), `health_protocols` com validação obrigatória (nome e registro de quem validou), perfil Veterinário pode gerenciar protocolos.
- Telas: **Agenda da granja**, **Central de relatórios** e complemento do **Painel**; sino de lembretes.
- Excel gerado no próprio navegador (`fflate`), validado com leitor de planilhas; texto nunca vira fórmula.

## 4.5 Fase 6 — entregue

- Migration `0020_assistente_perguntas.sql`: registro das perguntas (quem, quando, resposta local ou IA); qualquer membro ativo pergunta, ninguém altera.
- Edge Function `farm-assistant` (mesma chave da `vet-assistant`: `GEMINI_API_KEY`, grátis, ou `OPENAI_API_KEY`; sem chave, só as respostas calculadas funcionam). Limite de 30 perguntas por hora por usuário.
- Offline: funcionam sem conexão (com o app aberto) os eventos da Maternidade (morte, pesagem, adoção de entrada/saída, observação) e o Caderno de baia. Desmame exige conexão. Cada registro recebe um id no aparelho; reenvio não duplica. Recusas do servidor ficam para revisão, nunca são apagadas sozinhas.

## 4.6 Fase 7 — entregue

- Migration `0021_cio_semen_condicao_nutricao.sql`: `heat_detections`, `semen_batches` (doses consumidas pela cobertura; lote vencido ou sem doses recusado; corrigir a cobertura devolve doses), `breedings.semen_batch_id/semen_doses_used`, `sow_condition_records`, `feed_plans` (criação/alteração só por Administrador, Gerente ou Veterinário; mudar conteúdo derruba a validação).
- Telas: abas **Cio (início/fim)** e **Sêmen** em Gestação; lote de sêmen na nova cobertura; **Condição corporal e alimentação** na ficha; **Planos de alimentação** no Estoque de ração; aba **Mapa** em Baias.

## 4.7 Fase 8 — isolamento por granja (seção 24)

- Migration `0022_isolamento_por_granja.sql`: tabela `farms` (a granja atual vira "Fazenda Santo Antônio"), `farm_id` em todas as tabelas, preenchido com a granja existente sem apagar nada, e política restritiva "granja isolada" em cada tabela. Usuários, histórico e códigos de acesso ficam presos à própria granja.
- Brinco único entre matrizes ativas e código único de reprodutor por granja (duplicatas antigas continuam; novas são recusadas). Chaves estrangeiras principais conferem que os dois registros são da mesma granja.
- Criar uma segunda granja só pelo serviço (`create_farm_with_owner`, papel `service_role`): não há cadastro público de granjas.

## 4.8 Fase 9 — fluxos guiados (seção 28)

- Migration `0023_fluxos_guiados_extras.sql`: funções `flow_register_breeding`, `flow_register_farrowing` e `flow_register_weaning`. Cada uma valida e grava tudo numa transação só (tudo ou nada). Tabelas `issue_reports`, `shift_handovers`, `user_favorites`.
- Tela **Manejo guiado**: cobertura/inseminação, parto e desmame passo a passo, com conferência a cada etapa e resumo final (datas previstas, lembretes, prontuários criados).

## 4.9 Fase 10 — extras (seções 26 e 27)

- Migration `0024_problemas_permissoes.sql`: só o autor corrige o próprio relato (enquanto aberto); só administrador/gerente muda a situação. Data de resolução automática.
- **Rotina da equipe**: passagem de turno (quem assume confirma; depois trava), relatos de problemas e atividade do dia por pessoa (contagem do histórico de auditoria, só administrador/gerente).
- **Configurações da granja**: dados cadastrais (só administrador altera), parâmetros de manejo e **cópia de segurança** em JSON com conferência de integridade.
- **Etiquetas QR Code** imprimíveis para baias e matrizes. O QR da baia abre Baias já filtrado.
- **Importar matrizes** por CSV, com conferência linha a linha antes de gravar (brinco repetido, datas impossíveis, peso, fórmulas de planilha) e gravação de uma vez só.
- **Central de ajuda** com busca.
- **Favoritos** (estrela no topo de cada tela, cada usuário vê só os seus) e **ações rápidas por perfil** no painel (Consulta não recebe ações de gravação).
- **Calculadoras**: 35 ferramentas; novas: idade gestacional, taxa de concepção, nascidos vivos por matriz, custo por leitão desmamado, capacidade de alojamento, ponto de reposição de estoque, projeção de produção. Cada uma mostra a fórmula e valida os campos.

## 4.9.1 Última rodada

- **Filtros avançados** de matrizes (ordem de parto, raça, parto previsto em até N dias) e **filtros salvos**.
- **Duplicação controlada** no financeiro: copia o lançamento com data de hoje, pendente e sem documento; aviso de lançamento igual antes de gravar (também em lançamentos novos).
- **Matrizes favoritas**: estrela na ficha; aparecem no painel.
- **Resumo do dia** imprimível, só com registros do dia.
- 3D removido de todo o sistema, a pedido do proprietário.

## 4.9.2 Melhorias de uso

- Busca dentro do menu, com palavras-chave (ex.: "parto" acha Gestação, Manejo guiado e Maternidade).
- **Primeiros passos da granja** no painel (administrador/gerente), conferidos pelos registros; some quando tudo está feito.
- Resultados do período no painel mostram o **período anterior** de mesmo tamanho (dados registrados, sem projeção).
- **Avisos no aparelho**: com permissão, um aviso por dia ao abrir o app quando há manejos atrasados ou para hoje. Não é push do servidor: com o app fechado, nada é enviado.
- Ficha da matriz: vivos por parto e desmamados por leitegada comparados com o plantel, e intervalo médio entre partos.

## 4.9.3 Mapa de vacinação

- Tela **Mapa de vacinação** (`/vacinas`): cada matriz ativa com idade (da data de nascimento), último peso e situação de cada vacina (atrasada, sem registro, vence em 15 dias, aplicada, em dia).
- Colunas = protocolos ativos de vacina para matriz + vacinas registradas fora de protocolo. Reforço = próxima dose anotada ou intervalo do protocolo; sem isso, só "aplicada".
- **Vacinação em lote** (um registro por matriz, gravados de uma vez) e **pesagem rápida**. Exporta planilha e imprime.

## 4.9.4 Peso e cadastro das matrizes

- Migration `0025_historico_peso_matrizes.sql`: tabela `sow_weighings` (uma pesagem por matriz por dia, 20–500 kg, sem data futura). O último peso da matriz (`sows.weight_kg/weight_date`) é atualizado por gatilho; editar o peso na ficha também entra no histórico. O peso atual de cada matriz vira a primeira pesagem. Isolada por granja, com perfis e auditoria; Consulta não grava, só Administrador/Gerente apaga.
- Mapa das matrizes com abas **Pesagem em lote** e **Completar cadastro** (nascimento, raça, entrada).
- Ficha da matriz: vacinas (mesma regra do mapa) e gráfico do peso.

## 4.9.5 Vacinas pelo ciclo e mapa das leitegadas

- Protocolos de matriz ancorados na cobertura ou no parto (sem reforço fixo) contam no ciclo atual: prazo = data-base + dias do protocolo (parto previsto quando gestante); feito se aplicado desde a cobertura do ciclo. Porca sem ciclo: "Fora do ciclo".
- Aba **Leitegadas**: leitegadas em maternidade × protocolos de leitegada (dias desde o parto). Feito = vacina/tratamento registrado para a leitegada ou, no ferro, data de ferro em todos os leitões identificados vivos (parcial quando só alguns). Registro rápido (vacina → vacinação; ferro/manejo → tratamento sem antimicrobiano; medicação fica em Saúde, com receita).

## 4.9.6 Erros claros e verificação do banco

- `src/lib/errors.ts`: erros técnicos viram frases em português (tabela ausente, permissão, duplicado, valor fora do permitido, sem internet, login). Mensagens das regras do banco passam como estão. Aplicado em todas as telas que mostravam o erro cru.
- Configurações › **Sistema** e aviso no topo (administrador/gerente): confere pela API se cada migration (0015–0025, exceto 0024, que só muda permissões) foi aplicada e diz quais faltam.

## 4.9.7 Banco antigo em produção (erro "Could not find the 'category' column")

- Causa: o banco publicado não recebeu as migrations 0016 em diante; o formulário enviava colunas novas.
- Correção no app: matriz nova grava só o brinco; edição envia só os campos alterados; tela **Registrar parto** (`/parto`) usa só colunas da primeira versão do banco (mumificados e vínculo com a cobertura só quando existem). Botão "Parto" das matrizes abre essa tela.
- Para atualizar o banco de uma vez: `docs/sql/atualizar_banco_0015_0028.sql` (gerado das migrations 0015–0026, numa transação; testado a partir de bancos em 0014 e em 0015, sem perda de dados; reexecutar só avisa que já está atualizado).

## 4.9.8 Bot do WhatsApp

- Migration `0026_whatsapp_bot.sql`: `whatsapp_contacts` (números autorizados, só administrador gerencia; usuário precisa ser da granja), `whatsapp_messages` (registro, só administrador/gerente leem), `whatsapp_pending` (confirmação, só o serviço). Funções `whatsapp_check` e `whatsapp_apply` (só `service_role`): agem como o dono do número (perfil, granja e auditoria dele); Consulta e número inativo são recusados.
- Edge Function `supabase/functions/whatsapp-bot` (WhatsApp Cloud API, Meta): confere a assinatura `X-Hub-Signature-256`, ignora mensagens repetidas, limita 60 mensagens/hora por número, transcreve áudio (OpenAI, opcional) e entende texto pelas regras de `supabase/functions/_shared/farm-intents.ts` (IA só quando as regras não entendem; a resposta da IA é validada). **Nada é gravado sem o "SIM"** do usuário; a pendência expira em 30 minutos.
- Entende: parto (vivos, natimortos, mumificados, mortos depois), morte de leitões, peso da porca, vacina (uma, várias ou todas), cobertura/inseminação, desmame e cadastro de matriz. "131" acha "A0131" se for a única parecida.
- Ativação: secrets `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` e (áudio e frases livres) `GEMINI_API_KEY` (Google Gemini, preferida; modelo em `GEMINI_MODEL`, padrão `gemini-2.5-flash`) ou `OPENAI_API_KEY`; publicar a função; configurar o webhook na Meta; autorizar números em Configurações › WhatsApp. O número do bot precisa ser um chip próprio na API oficial; os celulares da equipe são cadastrados como contatos e mandam mensagem para ele. Números brasileiros são achados com e sem o 9 extra. Alternativa no próprio número: ponte Termux + Baileys (não oficial) em `tools/whatsapp-termux`; ela repassa só a conversa "Você" e os números de `ALLOWED` para a mesma função, autenticada por `WHATSAPP_BRIDGE_SECRET` (comparação em tempo constante), sem chave do banco no celular; as respostas voltam no JSON e o fluxo de resumo + SIM é o mesmo. O texto das mensagens e os áudios passam pelo Gemini (ou pela OpenAI) quando a IA é usada.

## 4.9.9 Funcionamento sem internet

- `src/lib/offline/persist.ts`: cópia das consultas no IndexedDB por usuário (sem auditoria, equipe, WhatsApp), restaurada ao abrir, salva a cada mudança, apagada ao sair. Consultas ficam 7 dias em memória; sem internet não há novas tentativas.
- `OfflineData`: com internet, a cada 30 min baixa os dados principais, o código de todas as telas e pede ao service worker para guardar as páginas e os arquivos já carregados na primeira visita.
- Fila (`src/lib/offline/queue.ts`): novas tabelas (matrizes, partos, pesagens, vacinas), `upsert` e **grupos** — um lançamento com várias partes (matriz nova → parto → mortes → lactante) é enviado em ordem; se uma parte é recusada, as seguintes esperam revisão.
- Testado no navegador com a versão de produção local: abrir do zero sem internet mostra o painel e telas nunca abertas com os dados; parto lançado offline é enviado na ordem certa ao voltar a internet.

## 4.9.10 Tabela da farmácia

- Migration `0027_dose_veterinaria.sql`: `farm_medications.vet_dose` (+ quem e quando). Só veterinário, gerente ou administrador registram a dose (gatilho); a assinatura não pode ser trocada por outro usuário. Testes de banco.
- Tela **Tabela da farmácia** (`/farmacia-tabela`): remédios agrupados (parto, dor/inflamação, antibiótico, vitaminas/ferro, feridas, desinfetante), com princípio ativo, para que serve, via, receita, carência e dose do veterinário; impressão e boas práticas.
- Catálogo dos 19 produtos identificados nas fotos da farmácia (`src/lib/farm/med-catalog.ts`): adicionados com um botão, sem repetir os existentes, **sem dose** (vem da bula e do veterinário); antibióticos e ocitocina marcados como "com receita". Itens com "conferir" não estavam legíveis com certeza na foto.

## 4.9.11 Organização visual

- Menu em 6 grupos: Dia a dia, Rebanho, Saúde, Estoque e finanças, Relatórios e análises, Configurações (todas as telas mantidas).
- Topo do celular só com busca, sincronização e lembretes; tema, instalar e favoritar a tela ficam no menu (no computador continuam no topo).
- Painel: herói → agenda e alertas → ações rápidas (blocos) e favoritos → primeiros passos → indicadores; "Resultados do período" e "Gráficos e análises" em seções que abrem e fecham (fechadas no celular). Atalhos repetidos removidos.
- Aviso de banco desatualizado, quando fechado, só volta no dia seguinte.

## 4.9.12 Bot do WhatsApp responde perguntas

- Migration `0028_whatsapp_perguntas.sql`: `whatsapp_answer` (só `service_role`) responde, só lendo, com os dados da granja de quem pergunta (qualquer membro ativo autorizado, inclusive Consulta): partos previstos em 7 dias (e atrasados da última semana), vacinas atrasadas/vencendo pela próxima dose anotada, resumo de hoje, plantel por situação, maternidade e tarefas.
- `parseQuestion` reconhece a pergunta antes de tentar entender como lançamento ("quantas porcas pariram hoje?" vai para o resumo do dia).

## 4.9.13 Cartão da porca (gaiola)

- Tela `/cartoes-matriz`: cartões impressos (4 por A4) com identificação, idade, número de partos, cobertura do ciclo atual e parto previsto, últimos 4 partos, última dose de cada vacina e QR Code da ficha. Só dados registrados; campos vazios ficam em branco para anotar. Funciona no banco antigo (sem ciclo: cobertura depois do último parto).
- Impressão com fundo branco também no tema escuro.

## 4.9.14 O que fazer hoje

- Quadro no topo do painel (`TodayCard`, regras em `src/lib/farm/today-list.ts`): junta manejos da agenda que vencem hoje ou estão atrasados (cio, diagnóstico, transferência, parto, desmame, vacina com próxima dose, tratamento, tarefas), ferro/vacinas/manejos dos leitões pelos protocolos de leitegada e vacinas das porcas pelos protocolos de matriz, sem repetir vacina que já está na agenda. Atrasados primeiro. Some quando não há nada. Substituiu o antigo "Agenda e alertas".

### Manual da granja (`/manual`)

- Conteúdo estático em `src/lib/manual/content.ts` (16 capítulos: rotina, cachaço, coleta de sêmen, avaliação/diluição/conservação das doses, cio, inseminação, gestação, parto, leitões, exame, doenças, notificação obrigatória, remédios, biossegurança, lucro, glossário) e desenhos SVG originais em `src/lib/manual/figures.ts`.
- Busca sem acento, capítulo por `?c=`, imprimir; funciona offline (vai no pacote do app).
- Valores são referências gerais; não há dose de medicamento (teste garante). Cada capítulo aponta para a tela onde se registra.

### Calendário automático e "Próximos 14 dias"

- `src/lib/farm/reference-protocol.ts`: modelo de referência (prática comum) só com o quê e quando — porcas: reprodutiva 14 d após o parto, pré-parto −21 d, 1ª dose de leitoas −42 d, vermifugação −10 d; leitões: ferro e anticoccidiano (se indicado) no 3º dia, circovírus e Mycoplasma por volta do 21º dia. Sem produto nem dose.
- Agenda › Protocolos: "Carregar" insere o que falta, aguardando validação; "Validar todos" com nome e CRMV. Só validados geram lembrete (agenda, "O que fazer hoje" e "Próximos 14 dias").
- Tela inicial: "Próximos manejos (automático)" (`auto-schedule.ts`) junta reprodução, maternidade, vacinas e ferro; usa os protocolos validados quando existem (senão, datas de referência), a gestação configurada, esconde o que já foi registrado e tem botão **Feito** (grava a aplicação com a data de hoje). "O que fazer hoje" ficou só com tarefas, tratamentos, revisões e próximas doses anotadas, sem repetir o calendário.

- Também no calendário: **castração** com Feito (anota na leitegada e preenche a data nos machos identificados), **cio pós-desmame** (4 dias depois do desmame, some com a cobertura, aparece por até 14 dias) e **leitoa na idade da 1ª cobertura** (referência de 210 dias de vida, só com data de nascimento). Quando o mesmo manejo está vencido em várias porcas/leitegadas, "feito em todas" registra de uma vez (com confirmação).
- Ações de um toque em cada aviso (no dia ou atrasado): **Cio?** (voltou / não voltou), **Diagnóstico** (prenha / vazia / inconclusivo), **Levar** (baia da maternidade; o aviso some com a porca numa baia do setor "Maternidade"), **Pariu** (parto guiado com o ciclo, `?ciclo=`), **Desmamar** (desmame guiado com a leitegada), **Cobrir** (cobertura guiada com a porca) e **Feito** (vacinas, vermífugo, ferro, castração). Mesmos registros das telas de Gestação/Maternidade.
- `auto-schedule.ts` fica em `supabase/functions/_shared` (sem dependências) e o app reexporta: o bot do WhatsApp responde "o que tem pra fazer hoje?" com os manejos de hoje e atrasados junto das tarefas.
- Correção: a vacina pré-parto de referência usa gestação configurada − 21 dias (antes, 93 dias fixos).
- Desmame de quinta (`WeaningThursday`): no dia, **Desmamar todas** grava um evento de desmame por leitegada (todos os vivos), com destino, baia e responsável em comum, uma por vez.
- Perguntas "quais porcas vou desmamar (amanhã/quinta/semana que vem)?" respondidas pelo assistente do app (`assistant.ts`) e pelo bot do WhatsApp (`_shared/weaning-answer.ts`; o bot confere o acesso do número com `whatsapp_answer` antes de ler, só da granja dele). Sem migration nova.

### Leitura para o assistente (`farm-readonly`)

- Edge Function só de leitura (GET), sem login, protegida pelo cabeçalho `x-readonly-token` = secret `FARM_READONLY_TOKEN` (mín. 32 caracteres, comparação em tempo constante). Sem o secret, fica desligada.
- Lê só tabelas de manejo (matrizes, leitegadas, coberturas, eventos, vacinas, medicamentos, leitões, protocolos, configurações, tarefas, pesagens, baias); nada de usuários, contatos, WhatsApp ou auditoria. `?tables=` filtra. Para cortar o acesso, apague o secret.

## 4.10 Restauração de uma cópia de segurança

A cópia nunca é aplicada sozinha pelo app, para não sobrescrever dados atuais. Procedimento para o responsável técnico:

1. Em Configurações › Cópia de segurança › **Conferir uma cópia**, confirmar "Arquivo íntegro".
2. Fazer backup do banco atual pelo painel do Supabase (Database › Backups).
3. Restaurar num projeto Supabase **de homologação** com as mesmas migrations; para cada tabela do arquivo (`tables.<nome>`), inserir as linhas com `insert … on conflict (id) do nothing`, na ordem do campo `tables` (granja e cadastros antes de eventos), com a sessão em `service_role`.
4. Conferir as contagens (`counts`) contra `select count(*)` de cada tabela.
5. Só depois repetir no banco de produção, se for o caso.

## 5. Limitações conhecidas (honestas)

- **Offline**: o app guarda no aparelho (IndexedDB, por usuário) a cópia dos dados que o usuário pode ler, exceto auditoria, equipe e WhatsApp; apagada ao sair da conta e ignorada após 30 dias. Lançamentos offline: parto (com matriz nova e mortes, em sequência), mortes, nova matriz, pesagem, vacina, eventos da maternidade e caderno de baia. Telas complexas (financeiro, estoque, fluxos guiados) precisam de internet para gravar.
- **Telas autenticadas não foram testadas contra o banco real**: foram conferidas no navegador com dados simulados, e as regras do banco foram testadas num PostgreSQL local com as mesmas migrations. É preciso aplicar as migrations 0015–0025 em homologação e seguir a seção 7.
- **Lint completo** ainda acusa os avisos de formatação/`any` que já existiam; os arquivos novos passam no lint, salvo divergências de formatação entre o prettier e o plugin do eslint.
- **Taxa anual de mortalidade/descarte de matrizes** depende do plantel médio histórico, que o sistema ainda não guarda; aparecem as contagens.
- **Filtros salvos** ficam no aparelho (não acompanham o usuário em outro celular).
- **Importação** aceita CSV; arquivos .xlsx precisam ser salvos como CSV antes.

## 6. Decisões que dependem do proprietário

- **Novas granjas:** o isolamento está pronto (0022), mas criar outra granja é feito pelo serviço; decidir se haverá cadastro público e cobrança.
- **Restrição de leitura por perfil:** hoje todo perfil ativo lê todos os módulos (Consulta inclusive). Se o Funcionário não deve ver o financeiro, por exemplo, isso precisa ser definido módulo a módulo.
- **Protocolos sanitários, doses e carências:** precisam ser fornecidos e validados pelo médico-veterinário responsável; o sistema não terá valores padrão inventados.

## 7. Como validar a Fase 1 em homologação

1. Backup do banco.
2. Aplicar, em ordem, `0015` a `0025` pelo fluxo oficial (Lovable/Supabase). Antes, rodar `tests/db/run.sh` num PostgreSQL local descartável.
3. Entrar como um dos fundadores: menu Gestão deve mostrar **Equipe e permissões** e **Histórico de alterações**.
4. Mudar um funcionário de teste para **Consulta** e confirmar que ele vê os dados, vê o aviso e não consegue salvar.
5. Desativar o usuário de teste e confirmar que ele não vê dados.
6. Editar uma matriz e conferir o registro no Histórico com valor anterior e novo.
7. Publicar as Edge Functions `vet-assistant` e `farm-assistant` **depois** das migrations (usam `can_write()` / `access_role()`).
8. Aplicar `0016_prontuario_matriz_parametros.sql`. Em Gestação › Configurações, conferir os prazos e preencher diagnóstico, transferência e desmame se o responsável técnico definir. Atenção: prazos que alguém tenha mudado antes no próprio aparelho não são copiados automaticamente; confira e salve uma vez.
9. Abrir uma matriz, editar os novos campos, enviar uma foto pelo celular e ler o QR Code com a câmera.
