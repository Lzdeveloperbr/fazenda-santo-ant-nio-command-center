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
