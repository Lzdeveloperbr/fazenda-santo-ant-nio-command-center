# Roadmap — AgroTech Command Center

## Cronograma SUISENG
- [x] Identificar a vacina da foto e pesquisar referência de 42/21 dias pré-parto
- [x] Criar lista automática por matriz no painel e mapa, distinguindo histórico não comprovado e aplicações reais
- [x] Conferir regras (368 testes passando), painel e mapa no computador e celular sem gravar aplicações reais
- [x] Histórico informado pelo proprietário: as porcas nunca receberam SUISENG; apresentar esquema inicial de duas doses
- [ ] Validação clínica do plano e de eventuais atrasos: aguarda veterinário e bula brasileira vigente

## Melhoria de visual e funções — dezembro
- [x] Reorganizar o painel com atalhos claros e pendências em destaque (prioridade confirmada: registrar manejos)
- [x] Facilitar acesso à agenda, matrizes, vacinas e relatórios
- [x] Conferir visual e navegação no celular e computador, sem alterar registros (356 testes passaram; fluxos abertos sem gravação)

## Pedido atual
- [x] Mortes de leitões no geral sem migração: gravadas no monitoramento sanitário (Mortalidade · Maternidade); desmame com menos leitões lança antes a diferença ("Faltaram no desmame"); 0036 superada, não aplicar (docs/REVISAO_MIGRACAO_0036.md)
- [ ] Migrações pendentes 0032–0035: aguardam versão segura da 0035 (sem vínculo com auth.users) e créditos no Lovable
- [x] Melhorar controles de celular e resumo dos lembretes
- [x] Facilitar escolha e exportação de relatórios no celular
- [x] Separar câmera e galeria e ampliar foto da matriz (controles conferidos; sem enviar foto real)
- [x] Conferir celular, lembretes, relatórios e controles de foto sem alterar registros reais
- [x] Aproximar painel e maternidade do Agro Companheiro com organização compacta
- [x] Integrar previsão real de clima e orientações condicionais para cortinas
- [x] Usar Poloni, SP, como referência regional do clima
- [x] Exibir referências térmicas pesquisadas e calendário sanitário seguro
- [x] Verificar testes e telas autenticadas em celular e computador
- [x] Republicar whatsapp-bot com o código atual do PR #41, preservando verify_jwt = false
- [x] Comparar o Agro Companion e adaptar o visual, mantendo dados e funcionalidades

## Etapa 1 concluída
- [x] Auditar módulos, dados e relatórios já existentes antes de alterar
- [x] Matrizes: edição, coberturas, diagnóstico, retorno ao cio, saídas e ficha individual em PDF
- [x] Maternidade: adoções, mortalidade, pesagens, histórico por leitegada e desmame validado
- [x] Validar regras, fluxo real no celular, 13 testes e build

## Etapa 3D (Smart Pig Farm)
- [x] Plantel 3D: um porco estilizado por matriz, cor pela situação, toque abre resumo e ficha
- [x] Porco 3D girável na ficha individual
- [x] Mutirão de Organização (conferência física, "não sei" vs comprovado)
- [x] Granja 3D com baias clicáveis e ocupação real
- [x] Leitegadas em 3D (quantidade, sem inventar identificações)
- [x] Calendário reprodutivo, central de pendências, previsão de desmames
- [x] Mapa de calor da mortalidade, comparação de leitegadas, avaliação de descarte
- [x] Custo por leitão, financeiro, relatório mensal para o patrão
- [x] Foto da matriz em armazenamento privado (fotos anteriores ficam guardadas ao trocar)
- [ ] Controle de funcionários: mostrar quem fez cada manejo

## Fase 1 do ERP (ver docs/DIAGNOSTICO_ERP.md)
- [x] Perfis Administrador/Gerente/Veterinário/Funcionário/Consulta aplicados no banco (RLS)
- [x] Ativação/desativação de usuários e último acesso
- [x] Trilha de auditoria imutável com valor anterior e novo
- [x] Busca global em matrizes, reprodutores, baias, lotes, medicamentos e tarefas
- [ ] Aplicar migration 0015 em homologação e validar (docs/DIAGNOSTICO_ERP.md, seção 7)

## Fase 2 do ERP
- [x] Prontuário completo da matriz (genealogia, origem, baia, lote, peso, foto, QR Code, linha do tempo)
- [x] Situação atual derivada com 15 estados e motivo
- [x] Arquivamento (exclusão lógica) com motivo, só Administrador/Gerente
- [x] Prazos reprodutivos no banco, iguais para todos os aparelhos
- [ ] Aplicar migration 0016 em homologação e validar

## Fases 3 a 6 do ERP (ver docs/DIAGNOSTICO_ERP.md)
- [x] Fase 3: maternidade detalhada, leitões, mortalidade, baias com lotação
- [x] Fase 4: estoque geral, fornecedores, financeiro com contas e fluxo de caixa
- [x] Fase 5: agenda, protocolos sanitários validados, 18 relatórios, indicadores comparativos, painel completo
- [x] Fase 6: Santo Antônio AI de dados, PWA com ícones e modo offline com fila
- [ ] Aplicar migrations 0015–0020 em homologação e validar com usuários reais

## Próximas etapas
- [ ] Produção e manejo: transferências entre lotes/baias, lotação consolidada e consumo no desempenho
- [ ] Administração: financeiro, funcionários, custos e fluxo de caixa
- [ ] Central de relatórios em PDF e Excel, com os modelos solicitados
- [ ] Revisão mobile e auditoria final de todos os módulos

## Gestação e reprodução
- [x] Ciclos reprodutivos, retorno ao cio, diagnósticos, partos vinculados, perdas, reprodutores, calendário, indicadores, CSV/impressão
- [ ] Anexos/fotos de exames e cobertura; edição de cobertura com recálculo; foto da matriz
