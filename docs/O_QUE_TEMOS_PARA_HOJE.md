# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Conferir pela manhã (20/11)

O que precisa ter rodado sozinho durante a noite. Onde ver: GitHub → aba **Actions**. Cada execução tem que estar verde.

| Quando | O quê | Como saber que deu certo |
|---|---|---|
| 19/11 22:17 | **Corte das 22h**: grava 18/11 e 19/11 da planilha diária | Execução verde. No passo "Gravar o dia", a linha "Google Sheets ENTREGAS ...: operações N nova(s)". No Dashboard, o dia 19/11 aparece |
| 19/11 22:17 | **Planilha de custos** (no mesmo agendamento, passo "Planilha de custos (pedágio)"): relê de 13/11 a 19/11 | Linha "Planilha de custos: N aba(s)..." e "rota achada: ..." Os 8 lançamentos de 19/11 que estavam sem rota devem ligar à rota, porque 19/11 já entrou no banco |
| 19/11 22:43 e 20/11 06:23 | **Romaneios do Fusion** (segredos cadastrados em 19/11) | Execução verde com "Sessão do Fusion ok" e a linha "Banco: N romaneio(s)...". A das 06:23 traz os romaneios das rotas que saem às 6h |
| A cada `git push` | **Vercel** publica o site | Site no ar, com os indicadores novos em Devoluções → Andamento das reentregas |

Se algo estiver vermelho: abra a execução, copie a mensagem de erro (sem segredo nenhum) e mande ao Claude.

## Aguardando você

| # | Item | Bloqueia |
|---|---|---|
| 79 | **Segunda passada do custo do Fusion** (extração completa em 19/11; 70 de 1.294 romaneios já têm o custo): `npm run fusion -- --de 2026-09-22 --ate 2026-11-19 --so-custo`. Relê só os romaneios sem custo e grava só o custo (tabela `custos_romaneio`), sem mexer nos pedidos. Pode ser interrompida e retomada. | Custo por rota (73) |
| 71 | **Colar de volta o ID da planilha no `.env.local`**: a linha `GOOGLE_PLANILHA_DIARIA_ID=` ficou vazia (19/11). Afeta só o computador (Ao vivo local, corte e robô à mão); o site e os agendamentos usam os segredos. | Comandos locais |
| 67 | **Robô do Fusion automático**: login automático ok no computador e segredos cadastrados (19/11). Falta o **teste no GitHub**: Actions → Romaneios do Fusion → Run workflow. Verde com "Sessão do Fusion ok" = automação pronta, e a rotina da manhã (65) deixa de ser necessária. Se falhar só no GitHub, o Fusion pode estar bloqueando acesso de fora do Brasil. | Fim da rotina da manhã (65) |
| 65 | **Rotina da manhã**: `npm run fusion` (sem datas = ontem e hoje) até o robô automático (67) entrar. | NFs do dia no sistema |
| 80 | **Conferir os nomes que não casam** na planilha de custos: 6 lançamentos de nomes que aparecem em duas rotas no mesmo dia e 10 de nomes que não estão na equipe do dia (ex.: "LUGAS GOMES", "DIRAN", "ERALDO"). O total está certo; só ficam sem rota. Pode ser só padronizar o nome na planilha. | Custo por rota completo |
| 77 | **O custo do Fusion é confiável?** O campo "CUSTO / FRETE" fica no cabeçalho do relatório, a mesma parte em que a contagem de pedidos não atualiza. Confirmar com quem lança se esse valor é o custo final da rota. | Uso do custo nos indicadores |
| 47 | **Explicar a aba Vales** (criação hoje, 19/11). | 54 |
| 69 | **Documento de revisão dos gráficos e indicadores do Dashboard**: você manda um documento com todas as mudanças visuais; o Claude aplica. | Revisão visual do Dashboard |
| 70 | **Documento de revisão do Comparativo**: mudanças visuais, no mesmo formato do item 69. Inclui o antigo item 61 (vários períodos lado a lado, linha do tempo sobreposta, comparativo no PDF). | Revisão do Comparativo |
| 66 | **Base de devoluções no Google Sheets**: aguardando o setor aprovar. Com o Fusion, quem registra digita só NF, motivo e tratativa; o resto vem do romaneio. Quando a planilha existir: compartilhar com o robô e mandar o ID; volta a tarefa de sincronização (antigo item 16). | Dashboard sem o Excel da manhã |
| 59 | **Retornos sem NF (21 operações): apontar qual NF voltou.** As NFs de cada romaneio estão no arquivo `dados-locais/item59-retornos-sem-nf.csv` (fora do git; abre no Excel). **Cancelamento**: a NF continua no romaneio, então a equipe aponta qual da lista voltou. **Reentrega**: o Fusion tira a NF do romaneio original e ela não aparece na lista; a equipe precisa apontar pelo canhoto. Tentei achar candidatas pelo código do pedido, mas deu 65 por operação: não ajuda. | Motivo desses retornos |

## Para você conferir

| # | Item |
|---|---|
| 72 | **Decisões de 19/11 aplicadas**: (a) rotas JPA = JACAREPAGUA e "BARRA" sozinha = BARRA DA TIJUCA (as outras "BARRA ..." continuam separadas: OCEANICA, SHOPPING, OLIMPICA...); (b) Carnaval e Corpus Christi fora da operação; (c) aba Equipe: "Próprios × externos" trocado por **Entregas por motorista/dia** (realizadas ÷ dias trabalhados pelos motoristas). |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 55 | **IDs de carga repetidos (regra 49)**: regra pronta na importação. Falta ler no Fusion os IDs candidatos, que ficaram fora da extração (precisa do seu login): `npm run fusion -- --de 2026-09-22 --ids 1161144`, `npm run fusion -- --de 2026-11-05 --ids 1187093,1187095` e `npm run fusion -- --de 2026-11-16 --ids 1193761`. Depois o Claude faz a prévia e reimporta 22/09, 05/11 e 16/11. | Você rodar os 3 comandos |
| 68 | **Ao vivo com as NFs de cada rota** (romaneios da manhã) e destaque das **re-entregas saindo hoje**. | 67 |
| 54 | **Construção da aba Vales** (hoje em branco no Dashboard). | 47 |
| 73 | **Aba Financeiro** (prioridade depois da automação total e da aba Vales): valor das NFs entregues (bruto), custo/frete por rota (Fusion, `custos_romaneio`), custos da equipe (UTILIZADO da planilha de custos: pedágio, estacionamento, abastecimento etc., `custos_equipe`), custo total e **valor líquido** = bruto − custo/frete − custos da equipe. Também frete (planilha nova a absorver) e mais indicadores de valor, possivelmente no Resumo também. | 54, 67, 79, planilha de frete |
| 23 | Tela **Histórico de importações** (quem importou o quê, avisos de cada carga). | — |
| 15b | Exportação em Excel (CSV de operações já existe). | — |

## Concluídos recentemente

- **"NF Extraida"** (19/11/2026): 1.261 operações de 22/09 a 18/11 lidas no Fusion, sem falha (20.968 pedidos). Cruzamento (item 53): 152 de 155 cancelamentos estão no romaneio do mesmo dia; 378 de 429 reentregas reaparecem num romaneio de dia posterior. Das 549 NFs devolvidas: 342 entregues, 155 canceladas, 35 em andamento e 17 em rota. **Malha fina** (item 74) aplicada no ciclo; ainda não pegou nenhuma NF. **Indicadores de reentrega** (item 75) no painel "Andamento das reentregas": dias até a entrega, dias entre tentativas, entregue na 1ª reentrega, tentativas por NF entregue e malha fina. **NFs do romaneio nos pop-ups** (item 45): em cada operação, as que voltaram em cor.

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
