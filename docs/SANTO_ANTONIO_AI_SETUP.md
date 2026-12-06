# Santo Antônio AI — configuração necessária

A interface, o esquema de dados e a função de backend estão no repositório. Para habilitar análises reais, conclua estas etapas no projeto Supabase/Lovable:

1. Conferir a sequência e aplicar as migrations `0001` a `0007` na ordem do journal. A migration `0001_suinocultura_operacao.sql`, que já era referenciada pelo journal mas estava ausente da árvore de arquivos, foi restaurada nesta branch. O estoque antigo de lotes usa `batch_feed_products` e `batch_feed_movements`; o estoque diário por baia usa `feed_products` e `feed_movements`, evitando colisão de nomes e estruturas.
2. Fazer deploy da Edge Function `supabase/functions/vet-assistant/index.ts` com o nome `vet-assistant`.
3. Cadastrar a chave da IA como secret das Edge Functions (Lovable › Cloud › Secrets). A opção grátis é `GEMINI_API_KEY` (Google Gemini, criada em https://aistudio.google.com/apikey; modelo opcional em `GEMINI_MODEL`, padrão `gemini-2.5-flash`). Alternativa paga: `OPENAI_API_KEY` (modelo opcional em `OPENAI_MODEL`, padrão `gpt-4o-mini`). Com as duas, o Gemini é usado primeiro e a OpenAI só se ele falhar. Nunca colocar chaves em variável `VITE_*`, no frontend ou no Git. No plano grátis do Gemini, o Google pode usar o conteúdo enviado para melhorar os produtos dele.
4. O código comum das duas funções fica em `supabase/functions/_shared/ai.ts`. A foto do caso é lida do bucket privado com o acesso do próprio usuário e enviada junto, sem endereço externo.
5. Confirmar que a função recebe JWT de usuário autenticado e que o bucket privado `veterinary-evidence` foi criado pela migration.
6. Testar cadastro de medicamento, entrada/saída de lote, envio de análise e consulta do histórico com uma conta membro.
7. O livro de movimentações é somente de inclusão para preservar auditoria; correções devem ser feitas por novo lançamento de ajuste.
8. Registrar tratamentos somente transcrevendo prescrição veterinária; o sistema acompanha status e datas de carência informadas, sem calcular dose.

## Perguntas sobre os dados (Fase 6)

- Tela **Santo Antônio AI · Perguntas** (`/assistente`).
- Perguntas frequentes (gestantes, partos da semana, atrasos, nascimentos, mortalidade, melhor matriz, estoque, desmames, ração, tarefas) são calculadas no aparelho a partir dos registros: funcionam mesmo sem a chave da IA.
- Perguntas livres usam a Edge Function `farm-assistant` (deploy com esse nome), que usa a mesma chave (`GEMINI_API_KEY` ou `OPENAI_API_KEY`). O app envia apenas um resumo dos dados que o usuário já pode ler; a função confere sessão e perfil (`access_role`), limita a 30 perguntas por hora e registra em `ai_questions` (migration 0020).
- A IA é instruída a responder só com o resumo, dizer quando faltam registros, tratar previsões como estimativa e nunca diagnosticar ou prescrever.

## O que está implementado

- Cadastro de medicamentos e informações de bula/uso transcritas.
- Lotes, validade, unidade e quantidade em estoque.
- Entradas e saídas de estoque com bloqueio de saldo insuficiente.
- Upload privado de imagem de ocorrência.
- Assistente sanitário que consulta inventário, histórico sanitário e contexto informado.
- Persistência de análises.
- Registro e acompanhamento de prescrições veterinárias, com datas de início/fim e carência informada.
- Livro de movimentações com trilha de auditoria e validação de unidade/lote.
- Alertas visuais para lotes vencidos e próximos do vencimento.
- Atalhos para registrar rotinas diárias e indicadores de tarefas abertas, de hoje e atrasadas.
- Testes unitários para marcação australiana e calendário automático de ração.
- Workflow GitHub Actions para build, lint e testes.

## Limites deliberados de segurança

A função não prescreve medicamentos, não seleciona tratamento, não calcula ml ou mg/kg e não altera prescrições. A lista de medicamentos é apresentada como inventário para avaliação do veterinário. Não usar o resultado da IA como diagnóstico ou prescrição.

## Validação antes da produção

Executar `bun run test` e `bun run build`. O lint completo já aponta centenas de pendências de formatação e uso de `any` espalhadas pelo legado; por isso a workflow o registra como informativo, sem impedir que testes e build sejam executados. A workflow `.github/workflows/ci.yml` automatiza as verificações em PRs e pushes para `main`. Testar RLS, Storage privado, função sem secret, função com secret, lote vencido e tentativa de saída maior que o saldo.
