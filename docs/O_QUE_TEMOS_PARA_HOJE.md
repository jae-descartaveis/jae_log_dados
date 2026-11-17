# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Para debater / confirmar com o gestor

| # | Tópico | Impacto no sistema |
|---|---|---|
| 24 | **Uma NF = um motivo só.** Posição atual: cada NF tem um único motivo, e a NF 965054 (20/10, dois motivos: "falta de tempo hábil" e "falta de produto", ambos REENTREGA) é **erro de preenchimento**. **Confirmar com o gestor.** | Se confirmado: a chave da devolução volta a ser data + NF, e uma NF repetida com outro motivo passa a ser tratada como erro de digitação (aviso na importação, vale a primeira ocorrência ou a escolha do importador). Hoje o banco guarda as duas linhas da 965054. |

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 20 | **Fechar o cadastro aberto no Supabase** (passo 3 do [SUPABASE.md](SUPABASE.md)): *Authentication → Sign In / Providers*, desligar "Allow new users to sign up" e "Confirm email"; *URL Configuration → Site URL* = `http://localhost:3000`. Hoje qualquer pessoa consegue criar conta (sem ver dados, mas a porta fica aberta). | Segurança |
| 1 | **Significado do texto entre parênteses nos nomes** (ex.: `AG. MAURICIO (MARCONI)`, `CAIO DIAS (CONECTA)`) e diferença entre `AG.` × `AGR.`. Você vai verificar. | Filtros e relatórios por esse campo |
| 2 | **Logo em vetor** (SVG, PDF ou AI). As imagens recebidas servem de referência, mas ficam serrilhadas no PDF e em telas de alta resolução. | Logo final na barra superior e nos relatórios |
| 2b | **Manual de marca / fonte institucional**, se existir (opcional). Sem ele, fica a Source Sans 3. | Nada; só ajuste fino |
| 3 | **Solicitar ao pessoal do monitoramento acesso às planilhas Google** e levantar links, abas e o que cada uma contém. | Módulo de sincronização |
| 3b | **Buscar com o pessoal do monitoramento os dashboards diários anteriores** (planilhas de dias passados), para carregar o histórico. | Gráficos de evolução, visões semanal e mensal |
| 4 | **ROTA na base de devoluções**: é o bairro do cliente ou o nome da rota? | Cruzamento devoluções × operações |
| 5 | **"APOIO X"** deve ser agrupado com a rota "X"? | Ranking de rotas |
| 6 | **Catálogo de motivos**: o código 29 está duplicado e o 30 não existe. Qual é o correto? | Só a exibição do código |
| 7 | **Reimportar um dia já existente** deve atualizar os números? (implementado assim: atualiza) | Regra de importação |
| 18 | **Relatório PDF: validar os padrões da versão 1** ([RELATORIOS_PDF.md §6](RELATORIOS_PDF.md#6-decisões-pendentes-com-você)): blocos da aba atual pré-marcados; tabelas com até 50 linhas (opção "completas"); "Gerado por" no cabeçalho; modelos salvos e envio automático ficaram para a fase 2. | Ajustes do PDF |

## Contas a criar

| # | Item |
|---|---|
| 9 | Conta na **Vercel** ligada ao GitHub (hospedagem). Só quando formos publicar. |
| 10 | **Conta de serviço Google** (leitura das planilhas). Depende do item 3. |

## Para você conferir

| # | Item |
|---|---|
| 17 | **Entrar no sistema e navegar** (`npm run dev` → http://localhost:3000, com seu e-mail e senha do Supabase): dashboard, as 6 abas, e a tela **Importar planilha** (pode reenviar a planilha de 13/11: a prévia deve mostrar 0 novas e 30 + 541 atualizadas). Dizer o que mudar. |
| 28 | **Validar a aba Resumo (2ª rodada, 17/11)**: KPIs Reentregas e Cancelamentos separados; Eficiência por rota e Pedidos por rota lado a lado (ordenar maior/menor, "Ver todos"); Retornos por motivo com "ID - significado" (expande para todos os motivos do catálogo); filtros de seleção múltipla + Motorista; semana como "16Nov - 21Nov"; linhas verdes contínuas/tracejadas; Pedidos por dia ao lado da Eficiência por dia (semanal/mensal). Ainda em aberto: (a) "maior volume de IDs" = rotas com mais cargas? (b) descontar **feriados** no eixo mensal? |
| 26 | **Validar a versão 1 do relatório PDF**: no dashboard, botão **Gerar PDF** → marcar blocos → *Pré-visualizar* e *Gerar PDF*. Ainda não foi testado com login (ver nota abaixo). |
| 27 | **Validar a tela de Usuários** (menu *Usuários*): criar um leitor de teste, editar, gerar nova senha, desativar; e **Minha conta** (trocar a própria senha). |

> Nota: o teste automático logado foi bloqueado de propósito (exigiria eu criar uma conta admin no seu Supabase sem autorização). Testado sem login: build de produção completo, e o motor de PDF gerando arquivo com o Edge da máquina.

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 23 | Tela **Histórico de importações** (quem importou o quê, avisos de cada carga). | — |
| 25 | **Filtro de erros de digitação** como regra permanente do sistema: catálogo único de correções automáticas (datas já ativas; NF repetida, nomes, rotas, valores a seguir), sempre com aviso e sem travar a importação; e um painel para revisar as correções feitas. | 24 (para a regra de NF) |
| 15 | Relatório PDF **fase 2**: ajustes da validação, modelos salvos, ícone "incluir no relatório" em cada bloco, geração na Vercel (`@sparticuz/chromium`). | 18, 26 |
| 15b | Exportação em Excel (CSV de operações já existe). | — |
| 19 | Carga do histórico de dashboards anteriores (`npm run importar -- pasta/`). | 3b |
| 16 | Sincronização com Google Sheets. | 3, 10 |

## Concluídos recentemente

- Estrutura do projeto, README e regras de negócio (16/11/2026).
- Semáforo definido: régua única do PARÂMETRO do Excel, 98% / 95% (16/11/2026).
- DESIGN.md com a identidade da logo JAE (16/11/2026).
- Supabase conectado: schema aplicado, usuário admin criado (16/11/2026).
- **Login** com perfis (admin / operador / leitor) e bloqueio de todas as páginas sem sessão (16/11/2026).
- **Importação** pela tela (prévia + confirmação) e pelo terminal, ambas pela mesma função de gravação (16/11/2026).
- **Planilha de 13/11 gravada no banco** pela porta única (importação #1): 30 operações, 541 devoluções, 43 motivos. Totais conferem com o Excel (505 pedidos / 501 realizadas) (16/11/2026).
- Dashboard lê **só do banco**; modo local removido (16/11/2026).
- Chave de devoluções corrigida para data + NF + motivo (NF 965054 tinha 2 motivos no mesmo dia) (16/11/2026). Pode ser revista: ver item 24.
- **Tela de Usuários** (admin): criar com senha provisória, editar papel, ativar/desativar, nova senha, liberar contas sem perfil. **Minha conta**: trocar a própria senha (17/11/2026).
- **Relatório PDF v1**: painel "Montar relatório" (filtros atuais + blocos + título/observação/orientação), pré-visualização, PDF gerado no servidor com logo, filtros, "gerado por" e paginação; auditoria em `relatorios_gerados` (17/11/2026).
- Barra superior comum (Dashboard · Importar · Usuários · Minha conta · Sair) (17/11/2026).
- Correção automática de datas digitadas errado validada pelo usuário: NF 955947 (`0026` → 2026) e NF 967732 (`206` → 2026) (16/11/2026).
