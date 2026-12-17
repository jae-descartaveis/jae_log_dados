# O que temos para hoje

Checklist viva do projeto. Quando um item é resolvido (por resposta do usuário ou por entrega), ele **sai da lista** e vai para "Concluídos recentemente".

## Plano para 20/11

Combinado em 19/11: **Financeiro (73)**, **Vales (47 → 54)** e **revisão dos gráficos das abas e menus (69 e 70)**. Depois disso, a última grande peça é a **base de devoluções automática, sem importação (66)**, que depende do setor criar a planilha.

O que o Claude precisa de você em cada frente:

| Frente | Precisa de você | Já pronto no banco |
|---|---|---|
| Vales | Explicar a aba (o que é um vale, de onde vem, o que mostrar) | — |
| Financeiro | Definido em 19/11 (regra 51): **custo total = custo/frete do Fusion + planilha de custos diária**; valor líquido = valor das NFs entregues − custo total. Custo do Fusion confirmado como final (não muda depois de emitido; custos adicionais vão para a planilha). Segunda passada do custo concluída (19/11): todos os dados prontos. | Valor das NFs (`pedidos`), custo/frete por romaneio (`custos_romaneio`), custos da equipe (`custos_equipe`) |
| Revisão dos gráficos | O documento com as mudanças (69 e 70), ou passar aba por aba com o Claude na hora | — |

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
| 69 | **Documento de revisão dos gráficos e indicadores do Dashboard**: você manda um documento com todas as mudanças visuais; o Claude aplica. | Revisão visual do Dashboard |
| 95 | **Vendas: migração 0057, primeira carga e deploy** (11/12): na ordem, (1) `npx supabase db push --remote`; (2) `npm run vendas-parametros -- "dados-locais/vendas/parametros-2026-12.json"` (equipes, Chamex, metas e markup de dezembro tirados dos artefatos, e 24/12 e 31/12 como não úteis); (3) `npm run vendas` (faturado do mês, carteira, calendário); (4) carga do histórico de clientes, uma vez: `npm run vendas -- --historico=2025-01` ou "Run workflow" no `vendas-sig.yml` (demora; sem ela todo cliente aparece como novo); (5) deploy manual; (6) tela Usuários: papel e **Visão Vendas** de cada conta (supervisoras: a própria supervisão; gerentes: a própria gerência; Jaqueline gerente e Kaique: Todas as telas). | Vendas |
| 96 | **Vendas: confirmar os dias úteis de dezembro/2026**: o artefato usava 20. Seg a sex menos o feriado de 25/12 dá 22; para chegar a 20 marquei 24/12 e 31/12 como não úteis. Se forem outros dias, ajuste em Vendas → Parâmetros. | Projeção e meta do dia do Vendas |
| 102 | **Cadastro de Clientes: migrações 0077 e 0078 e deploy** (17/12, bateria de testes): `npx supabase db push --remote` (0077 cria a etapa `fiscal`; 0078: aba Cadastro de cliente no Fiscal, cliente já no SIG atualizar/recriar, telefones com etiqueta, referências digitadas, endereço de entrega, forma e prazo de pagamento, edição da ficha pelo cadastro, "Retornada", inscrição estadual obrigatória; desliga os anexos de inscrição estadual e de referências) e o deploy manual. Sem a migração, a Nova solicitação nova não envia. Depois: dar acesso ao Fiscal (tela Usuários) a quem vai liberar. Pendente no robô: linha da aba Entrega, bairro/cidade/roteiro fora da base do SIG e aba Vendedores (precisam do SIG livre para mapear). Regras em [docs/clientes/ESPECIFICACAO.md §2a](docs/clientes/ESPECIFICACAO.md). | Cadastro de Clientes |
| 101 | **Estoque: Pedido de venda, migração 0072 e deploy** (15/12): (1) `npx supabase db push --remote` (cria `est_pv_leituras` e `est_pv_parametros`); (2) deploy na Vercel. Sem a migração a tela mostra "Falta rodar a migração 0072". Depois, conferir os grupos de papelaria (padrão só o 125). | Aba Pedido de venda do Estoque |
| 100 | **Cadastro de Clientes: migração 0070, carga dos grupos e deploy** (15/12): `npx supabase db push --remote` (0070: Grupo de Clientes na aprovação), depois `npm run robo-sig -- --atualizar-grupos` (uns 5 minutos; lê do SIG quais raízes de CNPJ estão em grupo) e o deploy manual. Já aplicadas: 0067, 0068 e 0069 (0069: campos do SIG na aprovação, atividade obrigatória, para o robô; 0067 desfaz no Agendamento os campos obrigatórios da 0066, feitos no lugar errado; 0068: campos e documentos obrigatórios da Nova solicitação, padrão = logradouro, número, bairro e UF, nenhum documento) e o deploy manual. Conferir: Clientes → Parâmetros → "Campos obrigatórios da Nova solicitação" e o marcador "Obrigatório" em cada documento; a Nova solicitação mostra "(opcional)" só nos desmarcados e não envia sem os marcados. Regra em [docs/clientes/ESPECIFICACAO.md §10d](docs/clientes/ESPECIFICACAO.md). | Cadastro de Clientes |
| 99 | **Cadastro de Clientes: migração 0065 e deploy** (14/12): 0062 a 0064 aplicadas, `CRON_SECRET` criada e deploy feito (a exclusão já foi usada nas CAD-0001 e 0002 de teste e tirou os arquivos do Storage). Falta (1) `npx supabase db push --remote` (0065: guarda dobrada, compila 180 dias depois da conclusão e avisos do sino e de e-mail saem com 180 dias; rever conforme o volume acumular) e (2) deploy manual (textos da tela com os 180 dias). Conferir: /clientes/arquivo só para cadastro e administrador; o sino acende nos dois lados; a rotina aparece em Settings → Cron Jobs. Regras em [docs/clientes/ESPECIFICACAO.md §6a, §10b e §10c](docs/clientes/ESPECIFICACAO.md). | Cadastro de Clientes |
| 98 | **Robô do SIG2000 (fase 1)** (14/12): roda no computador de quem aciona (botão "Preencher no SIG"; instalação e passo a passo em /clientes/robo-sig). Depois do item 97: instalar e testar nos computadores do cadastro, primeiro cadastro real. Em aberto: vencimento do limite, roteiro, grau de risco, Parâmetros, demais campos da aba Vendas ([docs/clientes/ROBO_SIG.md](docs/clientes/ROBO_SIG.md)). Fase 2 (salvar sozinho) quando o cadastro definir o número de acertos seguidos. | Cadastro de Clientes |
| 97 | **Cadastro de Clientes: migrações 0058 a 0061 e deploy** (14/12): `npx supabase db push --remote` (0061: bairros e cidades do SIG para o robô; depois rodar `npm run robo-sig -- --atualizar-enderecos`) (0058: documentos incluídos com título; vendedor anexa só ao abrir e quando o cadastro devolve. 0059: campos da tela Clientes 1/11 do SIG, busca na Receita/CEP, Ficha para o SIG e baixa automática. 0060: aprovar pede modo de cobrança, prazo e vendedor do SIG) e depois o deploy manual. Teste: vendedora abre com "Buscar na Receita" e um documento incluído; cadastro devolve com "Documentos novos"; vendedora anexa e responde; cadastro aprova, lança no SIG copiando a Ficha e reabre a solicitação: deve virar Cadastrada no SIG sozinha. **Pedir ao SIG2000**, junto com a API REST: rota para incluir cliente (POST /clientes). | Cadastro de Clientes |
| 92 | **Cadastro de Clientes: migração 0054 e deploy** (11/12): `npx supabase db push --remote` (tabelas `cli_`, funções do fluxo, papel no sistema e bucket `clientes-documentos`) e o deploy manual. Depois: na tela Usuários, coluna Clientes, dar **Cadastro** à Luciene e ao setor, **Vendedor** aos vendedores do piloto (precisam de usuário no portal) e **Consulta** à gerência; abrir uma solicitação de teste com um PDF e seguir o caminho pedir documento → responder → aprovar → cadastrar no SIG. | Cadastro de Clientes |
| 93 | **Cadastro de Clientes: lista real de documentos exigidos (PJ e PF)** (Kaique / setor de cadastro). A do banco é a sugestão do pacote. Quando chegar, o próprio cadastro troca na tela Parâmetros, sem programação. | Piloto do Cadastro de Clientes |
| 94 | **Cadastro de Clientes: de qual endereço e por qual serviço saem os e-mails** (Kaique / TI). A fila `cli_avisos` já acumula os avisos; falta só o envio (rota agendada + serviço, ex.: Resend ou SMTP da conta da JAE). | Avisos por e-mail do Cadastro de Clientes |
| 91 | **Fiscal: migração 0049 e deploy** (10/12): `npx supabase db push --remote` (papel no Fiscal, leitura das tabelas do Agendamento e sino por sistema) e o deploy manual. Depois: conferir na tela Usuários quem ficou com o Fiscal (administradores e os Operador + Fiscal), registrar uma devolução de teste e ver o aviso no sino do Fiscal, liberar e ver o aviso no sino do Agendamento. | Fiscal |
| 90 | **Estoque: migração 0047 e deploy** (08/12): `npx supabase db push --remote` (Divergências) e o deploy manual. Depois do deploy: conferir o Mapa de pallets (picking + WMS + saldo SIG), testar uma **etiqueta de recebimento** na Kyocera e olhar no GitHub (Actions) o robô **WMS do Mapa de pallets** rodando de hora em hora. O Claude compara os três galpões nas Divergências. | Divergências, Mapa de pallets e etiqueta |
| 89 | **Estoque: completar o layout dos galpões** (07/12). (a) **GP 661**: o desenho não tem o nome das ruas; dizer qual bloco é cada rua (20 a 26). (b) **Ruas fora do desenho**: GP 85 ruas 05, 06, 08, 09 e 10 (381 das 675 posições) e GP 101 ruas 55, 56 e 57; onde ficam? (c) **Confirmar o sentido**: o prédio 1 fica em cima? (o lado par à esquerda foi confirmado em 08/12) | "Ver endereço" marcar todas as posições |
| 59 | **Retornos sem NF (21 operações): apontar qual NF voltou.** As NFs de cada romaneio estão no arquivo `dados-locais/item59-retornos-sem-nf.csv` (fora do git; abre no Excel). **Cancelamento**: a NF continua no romaneio, então a equipe aponta qual da lista voltou. **Reentrega**: o Fusion tira a NF do romaneio original e ela não aparece na lista; a equipe precisa apontar pelo canhoto. Tentei achar candidatas pelo código do pedido, mas deu 65 por operação: não ajuda. | Motivo desses retornos |

## Para você conferir

| # | Item |
|---|---|
| 72 | **Decisões de 19/11 aplicadas**: (a) rotas JPA = JACAREPAGUA e "BARRA" sozinha = BARRA DA TIJUCA (as outras "BARRA ..." continuam separadas: OCEANICA, SHOPPING, OLIMPICA...); (b) Carnaval e Corpus Christi fora da operação; (c) aba Equipe: "Próprios × externos" trocado por **Entregas por motorista/dia** (realizadas ÷ dias trabalhados pelos motoristas). |

## Próximos passos de desenvolvimento

| # | Item | Depende de |
|---|---|---|
| 55 | **IDs de carga repetidos (regra 49)**: regra pronta na importação. Falta ler no Fusion os IDs candidatos, que ficaram fora da extração (precisa do seu login): `npm run fusion -- --de 2026-09-22 --ids 1161144`, `npm run fusion -- --de 2026-11-05 --ids 1187093,1187095` e `npm run fusion -- --de 2026-11-16 --ids 1193761`. Depois o Claude faz a prévia e reimporta 22/09, 05/11 e 16/11. | Você rodar os 3 comandos |
| 73 | **Aba Financeiro: esboço no ar (23/11)**, para você trabalhar em cima. Ícone de cifrão. Indicadores: entradas (valor das NFs entregues), frete do Fusion, custos da equipe, custo total, valor líquido, custo por pedido entregue, custo médio por operação, ticket médio e custos sem rota. Blocos: entradas × custos por dia, entradas por forma de pagamento ("Tipo Pgto." do Fusion), custos da equipe por tipo, tabela por rota e custos sem rota definida. Novembro: entradas R$ 7,23 mi, custo total R$ 274 mil (3,8%), líquido R$ 6,96 mi. Falta: a revisão visual com você e o pagamento efetivo dos clientes, se houver fonte. | Sua revisão |
| 23 | Tela **Histórico de importações** (quem importou o quê, avisos de cada carga). | — |
| 15b | Exportação em Excel (CSV de operações já existe). | — |

## Concluídos recentemente

- **Revisão da aba Devoluções** (item 69, 24/11/2026): indicadores Devoluções, Reentregas (total de tentativas), Cancelamentos, Rotas com devolução, com Valor arriscado em reentregas e Valor de cancelamentos logo abaixo (marrom e vermelho); bloco Mapeamento das reentregas (mapeadas em destaque, em aberto, concluídas, canceladas e valor em aberto); gráfico Devoluções no tempo na visão mensal (dias ou semanas); Andamento sem o indicador de malha fina.

- **Revisão da aba Equipe** (item 69, 24/11/2026): indicadores (motoristas e ajudantes ativos; pessoas em baixa, média e alta eficiência; pedidos e devoluções por motorista/dia); Número de operações (rotas com data ao clicar, fora da visão de um dia); Número de pedidos com filtro Total/Entregues/Devoluções e entregues por rota ao clicar; Eficiência com o gráfico dia a dia ao clicar; tabelas em nova ordem com eficiência colorida. Em todas as tabelas: reentrega no marrom e cancelamento no vermelho.

- **Decisões da lista "Aguardando você"** (24/11/2026): 83 refaturada conta como **cancelamento** (fica assim); 82 vale sem placa = informação perdida pelo motorista: o vale fica guardado e nos totais, mas **sem rota específica** (alerta na aba Vales); 71 resolvido; 80 ignorado; 66 feito (segredo no GitHub e variável na Vercel).

- **Revisão da aba Rotas** (item 69, 24/11/2026): indicadores em nova ordem (duas linhas; maior volume acumulado só com mais de um dia; pior e melhor eficiência acumulada, empate pela que tem mais pedidos); sem vale × com vale; "Rotas por quantidade de pedidos"; eficiência por rota no ranking ordenável; tabela com eficiências coloridas e a ponderada em destaque; pedidos retornados por rota expansível com as notas; recorrência com a eficiência dia a dia de cada rota (fora da visão de um dia); controle de veículos em nova ordem, sem Dias.

- **Aba Resumo remodelada** (item 85, 23/11/2026; compartilhada diariamente): (A) indicadores Total de NF, NFs entregues, Eficiência, Ocorrências, Reentregas, Cancelamentos, Rotas; (B) eficiência por rota com NFs, entregues e ocorrências, ordenável por qualquer coluna (substitui "Pedidos por rota"); (C) retornos por motivo com o setor responsável; (D) eficiência por rota em quadro compacto; (E) valor de entrada e custo/frete (Fusion + planilha); (F) vales, vales realizados e eficiência dos vales. Alertas operacionais saíram do Resumo e vão virar uma aba própria.

- **Ao vivo: devoluções em tempo real e botão Enviar para o dashboard** (item 84, 23/11/2026). Bloco **Devoluções do dia** acima de Vales, relido a cada 1 min: NFs registradas × ocorrências da planilha do dia, reentregas, cancelamentos, valor, **falta registrar por rota** e as NFs que chegam com o painel aberto marcadas como "nova". Botão **Enviar para o dashboard** (admin/operador): grava o dia como está (operações, devoluções, vales, custos) e abre o dia no dashboard para gerar o PDF; o corte das 22h corrige depois.

- **Devoluções automáticas, sem importação** (item 66, 23/11/2026): a planilha online (cópia do dashboard) é lida 4 vezes por dia (06:23, 10:13, 22:43 e no corte das 22h), só as abas BASE DEV-REENT e MOTIVOS RETORNOS, pela mesma importação do upload. Conferência inicial: as 599 devoluções da planilha (22/09 a 19/11) são idênticas às do banco. `npm run devolucoes`. Falta só o segredo no GitHub (item 66 em "Aguardando você").

- **Revisão das reentregas paradas** (itens 81, 23/11/2026): complemento do Fusion concluído (código do cliente e forma de pagamento nos 20.941 pedidos). Regras 53 (Entregue*) e 56 (refaturada) no ciclo. Das 35 reentregas paradas há mais de 5 dias: **11 refaturadas** (canceladas), **6 Entregue***, **13 na malha fina** (11 delas sem código de cliente: a NF nunca aparece num romaneio) e **5 em aberto**. Lista em `dados-locais/revisao-reentregas.csv` (`npm run revisar-reentregas`).

- **Vales** (itens 47 e 54, 23/11/2026): planilha "VALES (ACOMPANHAMENTO)" no banco (1.538 vales de 22/09 a 19/11; nada antes da régua base), no corte das 22h e no Ao vivo (bloco "Vales em rota" e coluna Vales por placa). Aba **Vales** do dashboard: realizados, não realizados, sem retorno, por rota com **eficiência com vales**, motivos agrupados, por motorista e tabela completa. Regra 55.

- **Malha fina em 30 dias corridos** (regra 52, 19/11/2026): antes, as 32 NFs em aberto com última tentativa até 04/11 foram consultadas de novo no Fusion e na base de devoluções, e nenhuma reapareceu (lista em `dados-locais/malha-fina-30-consulta.csv`). Efeito: 16 NFs viraram canceladas (155 para 171); as outras 16 entram quando passarem dos 30 dias.

- **Custo/frete do Fusion em todos os romaneios** (item 79, 19/11/2026): 1.288 romaneios com custo, média de R$ 619 por romaneio, R$ 797.588 de 22/09 a 19/11. Seis romaneios pequenos (1 a 6 pedidos) não têm custo na página do Fusion: 23/09 1162225, 28/10 1182131, 29/10 1183214, 09/11 1189109, 12/11 1191903 e 17/11 1194801. Custos da equipe: 313 lançamentos, R$ 4.495.

- **Ao vivo com os romaneios do Fusion** (item 68, 19/11/2026): indicador e bloco "Reentregas saindo hoje" (NF, tentativa, rota de hoje, cliente, última devolução e motivo) e coluna **NFs** na planilha do dia, que abre a lista de NFs da rota com as reentregas destacadas. Os romaneios chegam pelo robô às 06:23, às 10:13 e às 22:43; rota criada depois das 10:13 só ganha NFs à noite. Teste com 19/11: 33 romaneios, 654 NFs, 17 reentregas saindo.

- **Robô do Fusion automático** (itens 67 e 65, 19/11/2026): login automático na tela login.html, segredos no GitHub, teste manual verde. Roda às 06:23, às 10:13 e às 22:43 e lê os romaneios de ontem e hoje (NFs e custo/frete). A rotina da manhã à mão deixou de ser necessária.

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
