# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 64 | **Extração dos romaneios do Fusion desde 22/09: em andamento.** Ao terminar, mande **"NF Extraida"**: o Claude roda em sequência os itens 55, 45 e 53 (abaixo) e confere o cruzamento das NFs. Arquitetura: [RELATORIOS_PDF.md](RELATORIOS_PDF.md), Parte B. | 55, 45, 53, 67 |
| 71 | **Colar de volta o ID da planilha no `.env.local`**: a linha `GOOGLE_PLANILHA_DIARIA_ID=` ficou vazia (19/11). Afeta só o computador (Ao vivo local, corte e robô à mão); o site e os agendamentos usam os segredos. | Comandos locais |
| 67 | **Robô do Fusion automático** (depois da extração): testar `npm run fusion -- --testar-login` (login automático com FUSION_USUARIO/FUSION_SENHA do `.env.local`) e cadastrar os 2 segredos do Fusion no GitHub ([CORTE_22H.md](CORTE_22H.md), seção do Fusion). Já agendado às 06:23 e 22:43. | Fim da rotina da manhã (65) |
| 65 | **Rotina da manhã**: `npm run fusion` (sem datas = ontem e hoje) até o robô automático (67) entrar. | NFs do dia no sistema |
| 76 | **Segredo `GOOGLE_PLANILHA_CUSTOS_ID` no GitHub** (Settings → Secrets and variables → Actions → New repository secret), com o ID da planilha de custos. Sem ele, o agendamento das 22h pula a planilha de custos. | Custos automáticos às 22h |
| 80 | **Conferir os nomes que não casam** na planilha de custos: 6 lançamentos de nomes que aparecem em duas rotas no mesmo dia e 10 de nomes que não estão na equipe do dia (ex.: "LUGAS GOMES", "DIRAN", "ERALDO"). O total está certo; só ficam sem rota. Pode ser só padronizar o nome na planilha. | Custo por rota completo |
| 77 | **O custo do Fusion é confiável?** O campo "CUSTO / FRETE" fica no cabeçalho do relatório, a mesma parte em que a contagem de pedidos não atualiza. Confirmar com quem lança se esse valor é o custo final da rota. | Uso do custo nos indicadores |
| 47 | **Explicar a aba Vales** (criação hoje, 19/11). | 54 |
| 69 | **Documento de revisão dos gráficos e indicadores do Dashboard**: você manda um documento com todas as mudanças visuais; o Claude aplica. | Revisão visual do Dashboard |
| 70 | **Documento de revisão do Comparativo**: mudanças visuais, no mesmo formato do item 69. Inclui o antigo item 61 (vários períodos lado a lado, linha do tempo sobreposta, comparativo no PDF). | Revisão do Comparativo |
| 66 | **Base de devoluções no Google Sheets**: aguardando o setor aprovar. Com o Fusion, quem registra digita só NF, motivo e tratativa; o resto vem do romaneio. Quando a planilha existir: compartilhar com o robô e mandar o ID; volta a tarefa de sincronização (antigo item 16). | Dashboard sem o Excel da manhã |
| 59 | **Retornos sem NF na base de devoluções** (21 operações): a planilha diária diz que a rota teve cancelamento/reentrega, mas a base de devoluções não tem nenhuma nota daquele dia para aquela rota, então não se sabe qual NF voltou nem o motivo. O Fusion **não resolve sozinho** (diz quais NFs saíram na rota, não qual voltou), mas **ajuda a equipe a achar**: depois da extração, o Claude lista as NFs de cada um desses romaneios, e a equipe só aponta qual voltou e por quê. Lista: 24/09 JZR7579 (2 cancel.), 01/10 LNC7299 MACAE (3 cancel.), 02/10 KNR9C97 (2 reentr.), 14/10 NVW4D59 (1 cancel.), 20/10 EMW5C83 e LSV8400, 21/10 KOE9761, 22/10 RCS4D16, 28/10 KOE9761 (1 cancel.), LNC7299, KYP3A92 (4), LSJ2142 (11), KWW3G23, LRB4B67 (1 cancel.), 29/10 KQO09CO e LNC7299, 03/11 LNC7299, 10/11 EMW5C83 e LTF2D54 MEIER (1 cancel.), 13/11 RTH7B34, 16/11 LLP4E02 (1 reentr. cada quando não indicado). | Motivo desses retornos |

## Para você conferir

| # | Item |
|---|---|
| 72 | **Decisões de 19/11 aplicadas**: (a) rotas JPA = JACAREPAGUA e "BARRA" sozinha = BARRA DA TIJUCA (as outras "BARRA ..." continuam separadas: OCEANICA, SHOPPING, OLIMPICA...); (b) Carnaval e Corpus Christi fora da operação; (c) aba Equipe: "Próprios × externos" trocado por **Entregas por motorista/dia** (realizadas ÷ dias trabalhados pelos motoristas). |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 55 | **IDs de carga repetidos (regra 49)**: regra pronta na importação (número que pulou na sequência; desempate e confirmação pelo Fusion; sem clareza, o mesmo número com um dígito a mais). Aplicar após "NF Extraida": ler no Fusion os candidatos (`--ids 1161144` em 22/09; `1187093,1187095` em 05/11) e reimportar 22/09, 05/11 e 16/11. Prévia de hoje: 3 operações entram (MISTA 22/09, uma de 05/11, SEPETIBA 16/11 como 1193761). | 64 |
| 45 | **NF nos pop-ups** (rota, motorista, ajudante): incluir só o número da NF em cada operação (a linha já indica reentrega/cancelamento). | 64 ("NF Extraida") |
| 53 | **Rastreio das NFs**: some da lista com o "NF Extraida" (o ciclo já usa os romaneios: entregue / em rota / aguardando nova saída). | 64 |
| 74 | **Malha fina das notas inexplicáveis** (aplicar só depois da extração completa): NF em aberto há mais de 60 dias sem reaparecer = cancelada. NF devolvida para reentrega que não aparece em nenhum romaneio depois por mais de 60 dias passa a contar como cancelada no ciclo. Diferenças de contagem Fusion × planilha ficam aguardando reaparecer ou ganhar explicação (hipótese, não confirmada: notas em trânsito mudando de dia sem nova rota). Números sempre da planilha. | 64 ("NF Extraida") |
| 75 | **Indicadores de reentrega** (depois da extração completa; muito importantes): média de dias da 1ª ocorrência até a entrega realizada; média de dias entre tentativas (com ou sem sucesso); e outros a propor com os dados completos. | 64 ("NF Extraida") |
| 68 | **Ao vivo com as NFs de cada rota** (romaneios da manhã) e destaque das **re-entregas saindo hoje**. | 67 |
| 54 | **Construção da aba Vales** (hoje em branco no Dashboard). | 47 |
| 79 | **Segunda passada do custo** (robô pronto em 19/11): os romaneios lidos antes de hoje não têm o custo. Quando a extração terminar: `npm run fusion -- --de 2026-09-22 --ate <último dia> --so-custo`. Ela relê só esses romaneios e grava só o custo, sem mexer nos pedidos. Leituras novas já trazem o custo. Tabela `custos_romaneio`. | 64 |
| 73 | **Aba Financeiro** (prioridade depois da automação total e da aba Vales): valor das NFs entregues (bruto), custo/frete por rota (Fusion, `custos_romaneio`), custos da equipe (UTILIZADO da planilha de custos: pedágio, estacionamento, abastecimento etc., `custos_equipe`), custo total e **valor líquido** = bruto − custo/frete − custos da equipe. Também frete (planilha nova a absorver) e mais indicadores de valor, possivelmente no Resumo também. | 54, 67, 79, planilha de frete |
| 23 | Tela **Histórico de importações** (quem importou o quê, avisos de cada carga). | — |
| 15b | Exportação em Excel (CSV de operações já existe). | — |

## Concluídos recentemente

- **Planilha de custos da equipe no banco** (item 78, 19/11/2026): 313 lançamentos desde 22/09, R$ 4.494,92 de UTILIZADO. A rota foi achada em 289 lançamentos (243 pelo nome inteiro, 46 por parte do nome). Entra todo dia às 22h, relendo os últimos 7 dias. Detalhes em [CORTE_22H.md](CORTE_22H.md).

- **Revisão da lista de 19/11/2026**: respondidos ou validados os itens 15, 16, 17, 18, 19, 20 (cadastro do Supabase fechado), 25, 26, 27, 28, 33, 34, 35, 37, 38, 39, 40, 41, 42, 43, 44, 46, 48, 49, 60, 61 (vai para a revisão do Comparativo), 62 e 63. Decisões em [REGRAS](REGRAS_DE_NEGOCIO.md), regras 49 e 50.

- **Site no ar na Vercel** (item 9, 19/11/2026): região iad1 (mesma do Supabase, leste dos EUA). A cada `git push` a Vercel publica sozinha.

- **Corte das 22h no ar** (item 58, 19/11/2026): GitHub Actions todo dia às 22h17, gravando ontem e hoje da planilha Google (atraso do GitHub não perde o dia). Teste manual verde.

- **Acesso à planilha Google liberado** (itens 3 e 10, 18/11/2026): o robô `jae-dados-leitor` lê a planilha "ENTREGAS" (210 abas de dia). Botão **Ao vivo** (item 57) lendo a aba do dia direto do Google.

- **Item 56 resolvido** (18/11/2026): nas divergências entre a planilha diária e a base de devoluções, valem o dashboard Excel e a base de devoluções, como estiverem.

- **Otimização do carregamento** (item 51, 18/11/2026): o dashboard carrega só o período escolhido. Medido: dia 34 KB, semana 50 KB, mês 241 KB (antes: 703 KB sempre).

- **Histórico de operações desde 22/09 carregado** (18/11/2026): 38 dias, 1.226 operações, 20.103 pedidos, 97,2%.

- **Decisões de 17/11** registradas em [REGRAS §8](REGRAS_DE_NEGOCIO.md#8-decisões-de-17112026) e aplicadas no sistema.
- **Relatório PDF v1**, **Usuários**, **Minha conta**, **login**, **importação** pela porta única, semáforo 98% / 95% (16–17/11/2026).
