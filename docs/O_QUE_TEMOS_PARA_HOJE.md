# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 33 | **Planilhas Google: respostas para desenhar a sincronização** (ideia em espera: [SINCRONIZACAO_GOOGLE.md](SINCRONIZACAO_GOOGLE.md); peça "me explique a sincronização" quando quiser retomar). | Módulo de sincronização |
| 34 | **Equivalência de rotas após "APOIO X = X"**: "APOIO JPA" virou "JPA"; é a mesma rota que "JACAREPAGUA"? "APOIO BARRA" virou "BARRA"; é "BARRA SHOPPING", "BARRA OCEANICA" ou outra? Rotas com nomes diferentes nas duas bases (ex.: devoluções "JD BOTANICO") também precisam de equivalência. | Rankings e filtro de rota |
| 35 | **Carnaval e Corpus Christi** (ponto facultativo nacional): ficam dentro ou fora da operação? Hoje: dentro. | Calendário |
| 20 | **Fechar o cadastro aberto no Supabase** (passo 3 do [SUPABASE.md](SUPABASE.md)): *Authentication → Sign In / Providers*, desligar "Allow new users to sign up" e "Confirm email"; *URL Configuration → Site URL* = `http://localhost:3000`. | Segurança |
| 47 | **Explicar a aba Vales** (já criada em branco no Dashboard, ao lado de Devoluções, ícone de ticket). | Conteúdo da aba Vales |
| 55 | **IDs de carga digitados errado (planilha diária)**: você está buscando os IDs certos. Hoje fica só a última linha de cada um: **22/09 ID 1161143** (MISTA 1 pedido / NITEROI 6 pedidos, placa LMD4D40; ficou NITEROI) e **05/11 ID 1187094** (ILHA KVH8G22 10 pedidos / SUL LRZ3F29 7 pedidos; ficou SUL). **16/11 ID 1193762** (SEPETIBA, KYC4670, 2 pedidos nas duas linhas, com ajudante e "recebido por" diferentes: parecem duas entregas; o banco tem 343 pedidos no dia e a planilha Google 345). Com os IDs certos, reimporto e a operação que falta entra. O Ao vivo mostra as duas linhas, com aviso. | 3 operações faltando no histórico |
| 58 | **Corte das 22h: cadastrar os 4 segredos no GitHub e testar** ([CORTE_22H.md](CORTE_22H.md)). O agendamento já está pronto (GitHub Actions, não depende da Vercel). Ao terminar, mande "corte configurado". | Gravação automática do dia |
| 67 | **Robô do Fusion automático**: pronto (`npm run fusion -- --automatico`: sem janela, login com FUSION_USUARIO/FUSION_SENHA) e agendado no GitHub às 06:30 e 22:40 (`.github/workflows/fusion-diario.yml`). Falta: testar o login automático no computador (`npm run fusion -- --testar-login`) e cadastrar os 2 segredos do Fusion no GitHub ([CORTE_22H.md](CORTE_22H.md), seção do Fusion). | Extração completa (64) terminada |
| 64 | **Carga dos romaneios do Fusion desde 22/09**: rodar `npm run fusion -- --de 2026-09-22 --ate 2026-11-17` (~35 min; faça o login na janela que abrir; se cair, rode de novo que continua). Robô, tabela `pedidos` e importação prontos; 18/11 já gravado. Arquitetura: [RELATORIOS_PDF.md](RELATORIOS_PDF.md), Parte B. Depois: ciclo das NFs com "entregue" e ligação devolução → operação pela NF (itens 40, 53, 59). | Rastreio das NFs |
| 65 | **Rotina da manhã (a partir de 19/11)**: no terminal, `npm run fusion` (sem datas = hoje). Os romaneios saem às 6h, então já estão prontos antes; rodando cedo, o sistema sabe quais NFs estão em cada rota no dia. Se pedir login, entre na janela que abrir. | NFs do dia no sistema |
| 66 | **Base de devoluções no Google Sheets** (para não depender do dashboard Excel de manhã): definir com o setor quem registra as devoluções e em qual planilha Google, com as mesmas colunas da BASE DEV-REENT. Com o Fusion, quem registra só precisa digitar NF, motivo e tratativa: cliente, valor, rota, motorista, veículo e ID vêm do romaneio pela NF. Ver a conversa de 18/11. | Dashboard sem o Excel da manhã |
| 59 | **Retornos sem NF na base de devoluções** (21 operações): a planilha diária registra cancelamento/reentrega, mas a base de devoluções não tem nota daquele dia para aquela placa, então o motivo fica "não informado" no detalhe da rota. Pedir à equipe para completar a base: 24/09 JZR7579 (2 cancel.), 01/10 LNC7299 MACAE (3 cancel.), 02/10 KNR9C97 (2 reentr.), 14/10 NVW4D59 (1 cancel.), 20/10 EMW5C83 e LSV8400 (1 reentr. cada), 21/10 KOE9761, 22/10 RCS4D16, 28/10 KOE9761 (1 cancel.), LNC7299, KYP3A92 (4), LSJ2142 (11), KWW3G23, LRB4B67 (1 cancel.), 29/10 KQO09CO e LNC7299, 03/11 LNC7299, 10/11 EMW5C83 e **LTF2D54 MEIER (1 cancel.)**, 13/11 RTH7B34, 16/11 LLP4E02 (1 reentr. cada quando não indicado). | Motivo desses retornos |
| 40 | **Follow-up de reentregas: confirmar se alguma planilha Google traz as NFs por rota/carga** (necessário para confirmar a entrega das 348 reentregas que não reaparecem). Sem atualização manual: só comparação de dados (REGRAS §8, item 18). | Acompanhamento de reentregas |
| 43 | **Próprios × externos (Equipe)**: trazer a informação de quem é colaborador próprio e quem é externo. O caminho já está pronto: cadastro `colaboradores` no banco (nome como aparece no sistema, função, vínculo). Hoje o indicador mostra "YY x ZZ". Dica: alguns ajudantes já vêm com "(PRÓPRIO)" no nome; confirmar se isso vale como fonte. | Indicador Próprios × externos |
| 44 | **Rotas extras e atípicas (aba Rotas)**: enumerar os tipos de rota diferenciais a mapear (ex.: "EXTRA", "MISTA EXTRA", outras situações atípicas) e como identificá-las na planilha, para a aba Rotas mostrar quantas rotas foram de cada tipo. | Contagem de rotas extras/atípicas |
| 45 | **NFs e clientes das entregas** (em breve): quando a fonte chegar, incluir nas operações dos menus expansíveis (pop-ups de rota, motorista e ajudante) as NFs e os clientes entregues, não só os com ocorrência. | Detalhe completo das operações |
| 18 | **Relatório PDF: validar os padrões da versão 1** ([RELATORIOS_PDF.md §6](RELATORIOS_PDF.md#6-decisões-pendentes-com-você)). | Ajustes do PDF |

## Contas a criar

| # | Item |
|---|---|
| 9 | **Vercel (site no ar)**: código pronto (PDF com o Chromium da Vercel). Passo a passo em [VERCEL.md](VERCEL.md): conta pelo GitHub, importar `jae_dados`, 6 variáveis de ambiente, região, URLs no Supabase. Ao terminar, mande "Vercel no ar". |

## Para você conferir

| # | Item |
|---|---|
| 17 | **Entrar no sistema e navegar** (`npm run dev` → http://localhost:3000): dashboard e a tela **Importar planilha**. |
| 60 | **Mudanças de 18/11** (entrar logado e conferir): (a) Pedidos por dia com eixo 0–1000; (b) balões "?" nos indicadores do Resumo e de Devoluções, só ao passar o mouse e fora do PDF; (c) detalhe da rota MEIER em nov/2026, operação 6: aviso "1 cancelamento sem NF na base"; (d) Ocorrências por motivo: ordenar por Cancelamentos tira as reentregas da barra e do valor; (e) clicar no motivo (Ocorrências por motivo e Retornos por motivo) lista as notas do período. |
| 62 | **Comparativo (novo menu)**: conferir o padrão (01–17/10 × 01–17/11, por novembro estar em andamento), os atalhos, os filtros e a quebra "o que explica a diferença" (clique num indicador; nas devoluções, clique num item para ver as notas). Desenho em [COMPARATIVO.md](COMPARATIVO.md). |
| 63 | **Ao vivo com a planilha Google** (menu Ao vivo; reinicie o `npm run dev` se ele já estava aberto): conferir % do dia, rotas em ATENÇÃO, a cópia da planilha e o quadro de totais com a aba do dia. |
| 28 | **Validar a aba Resumo (4ª e 5ª rodadas, 17/11)**: linha de eficiência mudando de cor ao cruzar 98% e 95%, eixo até 90%; rotas com a mesma descrição unificadas (média ponderada); alertas só com o que chama atenção (3 piores rotas, reincidentes, equipes com mais ocorrências).; alertas de motivo com mais reentregas, com mais cancelamentos e clientes com mais devoluções; **ícone de notificações** (sino, canto superior direito) com as inconsistências das planilhas. |
| 37 | **Validar aba Por dia e aba Rotas (17/11)**: data clicável em "Por dia" abre o Resumo daquele dia; KPIs de Rotas: Operações (+ títulos distintos), Maior volume em uma operação, Maior volume acumulado, Pedidos retornados (em X operações), Eficiência média do período, Rotas abaixo de 95% (sem lista), Média pedidos/rota. |
| 38 | **Validar o detalhe da rota (17/11)**: aba Rotas → tabela "Todas as rotas" → clicar no nome. Pop-up com as operações (quadros com equipe, números, clientes com ocorrência); botões Pré-visualizar e "PDF desta rota"; no Montar relatório, seção "Detalhe de rotas". |
| 39 | **Validar listas e gráficos novos da aba Rotas (17/11)**: Rotas por volume e Eficiência por rota com ordenação + "Ver todos"; abaixo de Todas as rotas: Pedidos retornados por rota (reentregas × cancelamentos) e Recorrência das rotas (dias na meta × abaixo da meta). |
| 41 | **Validar o Controle de veículos (17/11)**: fim da aba Rotas, tabela por placa com rotas feitas, dias, rotas atendidas, motoristas, pedidos, retornos e eficiência. |
| 42 | **Validar (17/11)**: barras de eficiência proporcionais (0–100%); filtro Ambos/Reentregas/Cancelamentos em Pedidos retornados por rota; aba **Equipe** reorganizada (motoristas à esquerda, ajudantes à direita, listas completas abaixo). |
| 46 | **Validar a aba Equipe (2ª rodada, 17/11)**: títulos Motoristas/Ajudantes com linha divisória; gráficos de volume, número de operações e eficiência; nome clicável nas listas (pop-up com as operações + PDF); KPIs Ajudantes ativos (xx/total), Baixa eficiência, Próprios × externos (YY x ZZ). |
| 48 | **Validar a aba Devoluções (17/11)**: KPIs em duas linhas (Reentregas em aberto xx/total; valores de cancelamento, reentregas em aberto e total); motivos com ordenação/"Ver todos" e ID; setor em destaque; **Andamento das reentregas** com etapas; registro com colunas Entregue e ID - Motivo, linhas expansíveis. |
| 49 | **Validar (17/11)**: aba Vales no Dashboard; "158 de 162 NFs" e "Operações envolvidas em devolução: X de Y"; valor de eficiência na cor do semáforo; KPIs com mais destaque; margem de 10% nos eixos dos gráficos de linha; KPIs do Resumo com Operações em 3º. |
| 26 | **Validar a versão 1 do relatório PDF** (botão **Gerar PDF** no dashboard). |
| 27 | **Validar a tela de Usuários** e **Minha conta**. |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
| 68 | **Ao vivo com as NFs de cada rota** (romaneios da manhã): lista de NFs por rota e destaque das **re-entregas saindo hoje** (NFs devolvidas antes que voltaram a um romaneio). Qual NF exata voltou durante o dia só se o Fusion tiver baixa por NF (perguntar). | 65 |
| 61 | **Comparativo com vários períodos** lado a lado (ex.: últimos 6 meses), além do A × B atual. Também: linha do tempo sobreposta e bloco do comparativo no PDF ([COMPARATIVO.md](COMPARATIVO.md)). | Uso do A × B |
|---|---|---|
| 53 | **Rastreio das NFs**: acompanhar cada NF devolvida até o desfecho (entregue ou cancelada), comparando a entrada de dados quando o número da NF reaparece (sem atualização manual). Já existe a base: Andamento das reentregas e o ciclo de cada NF. | 40 (fonte com NFs por rota/carga) para confirmar entregas |
| 54 | **Construção da aba Vales** (hoje em branco no Dashboard). | 47 (sua explicação do conteúdo) |
| 23 | Tela **Histórico de importações** (quem importou o quê, avisos de cada carga). | — |
| 25 | **Filtro de erros de digitação** permanente + painel de revisão das correções. | — |
| 16 | **Sincronização com Google Sheets** (proposta na conversa de 17/11; registrar em `docs/SINCRONIZACAO_GOOGLE.md` após as respostas). | 3, 9, 10, 33 |
| 15 | Relatório PDF **fase 2**: ajustes da validação, modelos salvos, geração na Vercel. | 18, 26 |
| 15b | Exportação em Excel (CSV de operações já existe). | — |
| 19 | Carga do histórico **anterior a 22/09**, se um dia for necessário (hoje: não considerar). | — |

## Concluídos recentemente

- **Acesso à planilha Google liberado** (itens 3 e 10, 18/11/2026): o robô `jae-dados-leitor` lê a planilha "ENTREGAS" (210 abas de dia). Botão **Ao vivo** (item 57) lendo a aba do dia direto do Google.

- **Item 56 resolvido** (18/11/2026): nas divergências entre a planilha diária e a base de devoluções, valem o dashboard Excel e a base de devoluções, como estiverem. Sem rastreio das NFs, não há correção manual.

- **Otimização do carregamento** (item 51, 18/11/2026): o dashboard carrega só o período escolhido (período no endereço da página); datas e grafias de rota vêm de consultas leves; ciclo das NFs busca só as NFs do período. Medido: dia 34 KB, semana 50 KB, mês 241 KB (antes: 703 KB sempre).

- **Histórico de operações desde 22/09 carregado** (18/11/2026): planilha "diária" (uma aba por dia), só nos dias que faltavam; 13, 16 e 17/11 mantidos do dashboard Excel. Banco: 38 dias, 1.226 operações, 20.103 pedidos, 97,2%. Importação #5.


- **Decisões de 17/11 aplicadas no sistema** (item 29): uma NF = um motivo (NF 965054: mantida a 1ª linha); motivo 30 corrigido; APOIO X = X; transportadora em campo próprio, nome com parênteses nos filtros; filtro de rota vale para devoluções; reimportação grava só o que mudou (com antes/depois); alerta de IDs = motivos que mais se repetiram; calendário seg a sex sem feriados nacionais (17/11/2026).
- **Decisões de 17/11** registradas em [REGRAS §8](REGRAS_DE_NEGOCIO.md#8-decisões-de-17112026): parênteses = transportadora; AG. = AGR. = agregado; nome de bairro nas devoluções = rota; APOIO X = X; motivo 29 duplicado → 30; uma ocorrência = um motivo (NF 965054 é erro de preenchimento); reimportação absorve só o que mudou; "maior volume de IDs" = motivo mais repetido; feriados fora da operação. Itens 1, 4, 5, 6, 7 e 24 resolvidos (17/11/2026).
- Logo em vetor e manual de marca: **retirados da lista** a pedido do usuário; voltam quando formos tratar identidade visual (17/11/2026).
- **Aba Resumo, 2ª rodada** (17/11/2026).
- **Tela de Usuários** e **Minha conta** (17/11/2026).
- **Relatório PDF v1** com auditoria em `relatorios_gerados` (17/11/2026).
- **Login**, **importação** pela porta única, **13/11 e 16/11 no banco**, dashboard lendo só do banco (16–17/11/2026).
- Semáforo: régua única do PARÂMETRO do Excel, 98% / 95% (16/11/2026).
- Correção automática de datas digitadas errado validada (16/11/2026).
