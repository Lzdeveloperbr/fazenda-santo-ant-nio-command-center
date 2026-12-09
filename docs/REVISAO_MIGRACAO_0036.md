# Revisão da migração 0036

## Estado verificado
- `piglet_deaths` e `calendar_feeds` ainda não existem no banco.
- As funções auxiliares da 0033 ainda não existem no banco.
- O histórico marca 0032–0035 como pendentes. O aplicador executa todas em ordem, não somente a solicitada.
- A versão aplicada da 0031 foi restaurada pelo reparo oficial de histórico; nenhum dado ou esquema foi alterado por esse reparo.

## Correções preparadas, não aplicadas
- `docs/sql/0036_mortes_no_geral_segura.sql`: autor como UUID sem vínculo ao esquema gerenciado; privilégios antes de RLS; autor validado pelo gatilho; assinatura antiga do desmame preservada por delegação explícita; funções do bot exclusivas do serviço.
- `docs/sql/0035_agenda_no_celular_segura.sql`: autor como UUID e privilégios antes de RLS.
- 0032 e 0033 acrescentam funções do bot. 0034 restaura auditoria e isolamento, inclusive a função de exclusão; não executa exclusões durante a migração.

## Bloqueio
A execução automática das pendentes incluiria a versão original da 0035, que cria vínculo proibido com `auth.users`. O fluxo disponível não permite substituir uma migração pendente validamente antes de uma falha de aplicação nem selecionar somente a 0036. Os arquivos revisados permanecem fora da pasta de histórico. Não executar a versão original da 0036: ela remove a assinatura antiga do desmame.

A aplicação aguarda atualização suportada das pendentes para suas versões seguras. Após isso, aplicar pelo mecanismo oficial, verificar tabela, políticas e funções, e testar com registros de teste, nunca com as leitegadas reais.

## Decisão de 09/12/2026: mortes no geral sem migração
A granja precisava lançar as mortes já, sem créditos para aplicar migrações. O app deixou de depender da 0036:
- **Mortes no geral** são gravadas em `monitoring_records`, que já existe no banco: tipo `sanitario`, indicador `mortalidade`, fase `Maternidade`, quantidade em `deaths` e o motivo na primeira linha de `notes` ("Motivo: …"). Valem RLS por granja, perfil que pode gravar e auditoria já existentes. O lançamento aparece também em Saúde e prevenção › Monitoramento.
- **Desmame com menos leitões do que a conta da porca**: antes do desmame, o app lança a diferença como `litter_events` de morte da leitegada, com causa e nota "Faltaram no desmame". O desmame então fecha com a conta, como o gatilho atual exige. Essas mortes ficam na leitegada (mortalidade até o desmame), mas não entram no total de mortes do período, porque já foram lançadas no geral.
- **Bot do WhatsApp**: morte sem porca também grava em `monitoring_records`, depois de conferir o número com `whatsapp_act_as`.
- Lançamentos guardados no aparelho para `piglet_deaths` passam para `monitoring_records` com o mesmo id.

Com isso, a 0036 (original em `drizzle/migrations` e versão segura em `docs/sql`) ficou **superada: não aplicar**. A tabela `piglet_deaths` não é usada pelo app. Se um dia houver tabela própria, ela deve receber os registros de `monitoring_records` acima, sem apagar nada.

