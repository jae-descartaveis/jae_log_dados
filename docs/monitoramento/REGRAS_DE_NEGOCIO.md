# Regras de negócio — JAE Dados

> Fonte: interpretação da planilha `Dashboard de Entregas JAE` (versão de 13/11/2026) e do dashboard HTML de referência (`dashboard_jae_completo`).
> Itens marcados com **⚠ CONFIRMAR** são suposições que precisam ser validadas pela operação antes de entrar em produção.

---

## 0. Princípio de desempate

**Quando houver conflito entre padrões (planilha, dashboard HTML, instruções da aba COMO_ATUALIZAR, fórmulas antigas), vale o PARÂMETRO definido no Excel.** O dashboard HTML serve só como referência visual e funcional.

---

## 1. Visão geral da planilha recebida

| Aba | Uso no sistema |
|---|---|
| `BASE_DIARIA` | **Importada.** Uma linha por operação (veículo + rota + dia). |
| `BASE DEV-REENT` | **Importada.** Uma linha por nota fiscal devolvida ou reentregue. |
| `MOTIVOS RETORNOS` | **Importada como cadastro.** Catálogo de motivos com setor responsável. |
| `DASHBOARD` | Ignorada: só fórmulas. O sistema recalcula tudo. |
| `DASHBOARD DEVOLUÇÃO` | Ignorada: só fórmulas/espelho da base. |
| `COMO_ATUALIZAR` | Ignorada: instruções para o usuário do Excel. |

A planilha também tem um vínculo externo para um arquivo local (`C:\Users\monitoramento01\Desktop\Dashboard de Entregas JAE 18.09.xlsx`), que não pode ser acessado pelo sistema e é ignorado.

---

## 2. Layout das colunas

### 2.1 `BASE_DIARIA` → tabela `entregas`

| Coluna planilha | Campo | Regra |
|---|---|---|
| VEICULO | `veiculo` | Placa. **Obrigatório.** Linha sem placa é ignorada. |
| MOTORISTA | `motorista` + `motorista_empresa` | Ver §4.2 (prefixos e empresa entre parênteses). |
| AJUDANTE | `ajudante` + `ajudante_empresa` | Idem. |
| AJUDANTE 2 | `ajudante2` + `ajudante2_empresa` | Opcional ("em dupla"). |
| ROTA | `rota` | Maiúsculas, sem espaços extras. Ver §4.3 (aliases). |
| ID | `id_carga` | Identificador da carga/romaneio. Junto com DATA forma a **chave única**. |
| PEDIDOS | `pedidos` | Inteiro. **Linha com 0 pedidos é ignorada.** |
| REALIZADAS | `realizadas` | Inteiro. |
| CANCELAMENTO | `cancelamento` | Vazio = 0. |
| REENTREGA | `reentrega` | Vazio = 0. |
| % | — | **Não importado.** É digitado à mão (ex.: `1`, `0,913`). O sistema recalcula e só avisa se divergir. |
| PENDENTES | `pendentes` | Vazio = 0. |
| RECEBIDO | `recebido_por` | Conferente que recebeu o retorno do veículo (ex.: DIEGO, ERICK, MARCOS). |
| STATUS | `status` | Vazio = `FINALIZADO`. |
| DATA | `data` | Serial do Excel ou texto. Ver §4.4. |
| SEMÁFORO | — | **Não importado.** Recalculado (§3.2). |

### 2.2 `BASE DEV-REENT` → tabela `devolucoes`

| Coluna planilha | Campo | Regra |
|---|---|---|
| DATA | `data` | Ver §4.4. |
| NF | `nf` | Texto. Chave única = **DATA + NF + MOTIVO** (§5). |
| VALOR NF | `valor_nf` | Decimal (R$). |
| CLIENTE | `cliente` | Maiúsculas, trim. |
| ROTA | `rota` | Aqui é o **bairro/destino** do cliente (ex.: LEBLON, TIJUCA), não o nome da rota da BASE_DIARIA. ⚠ CONFIRMAR |
| AJUDANTES / MOTORISTA / VEICULO | idem | Nome curto, sem prefixo. O vínculo com a operação é feito por **DATA + VEICULO**. |
| CONFERENTE | `conferente` | |
| ID | `motivo_codigo` | Código do motivo (aba MOTIVOS RETORNOS). |
| MOTIVO DA DEVOLUÇÃO | `motivo` | Texto do catálogo. |
| SETOR RESPONSÁVEL | `setor` | Normalizado (§4.5). Se vazio, vem do catálogo de motivos. |
| RCA | `rca` | Vendedor responsável. |
| OBSERVAÇÃO | `observacao` | Texto livre. |
| TRATATIVA | `tratativa` | `CANCELAR` ou `REENTREGA`. |
| SEMÁFORO | — | **Ignorado:** a fórmula está quebrada (`#REF!`) em todas as linhas. |

### 2.3 `MOTIVOS RETORNOS` → tabela `motivos`

Colunas: `ID`, `MOTIVOS DE ORDEM`, `SETOR RESPONSÁVEL`. São 43 motivos; setores: COMERCIAL, LOGÍSTICA, TRANSPORTADORA, FISCAL, TI.

Problema encontrado: **o código 29 aparece duas vezes** ("SEM AGENDAMENTO" e "FALTA DE PRODUTO NO ATO DA ENTREGA") e o 30 não existe. Por isso a chave do cadastro é o **texto do motivo**, não o ID. ⚠ CONFIRMAR qual deveria ser o 30.

---

## 3. Indicadores

### 3.1 Fórmulas

| Indicador | Fórmula |
|---|---|
| Eficiência (operação) | `realizadas ÷ pedidos` |
| Eficiência (grupo: dia, rota, ajudante...) | `Σ realizadas ÷ Σ pedidos` (ponderada, **nunca** média das porcentagens) |
| Retornos | `cancelamento + reentrega` |
| Cancelamentos / Reentregas (KPI do painel) | Nº de **NFs da base de devoluções** com tratativa CANCELAR / REENTREGA no período. Igual ao Excel: em 13/11 o painel mostra 2 e 2, enquanto as colunas da BASE_DIARIA somam 1 e 3. Quando divergem, o sistema mostra um alerta de conferência. |
| Pendentes | coluna PENDENTES |
| Fechamento | `realizadas + cancelamento + reentrega + pendentes = pedidos` → se não bater, a linha entra com **aviso** |
| Rotas operadas | nº de rotas distintas no período |
| Em dupla | operações com AJUDANTE 2 preenchido |
| Valor em risco | `Σ valor_nf` das devoluções no período |
| Data do painel | data mais recente com registros (padrão ao abrir o dashboard) |

### 3.2 Semáforo — ✅ DEFINIDO

**Régua única**, conforme o quadro **"PARÂMETRO"** da aba `DASHBOARD` (§0). Vale para operações, dias, rotas, ajudantes e períodos:

| Verde | Amarelo | Vermelho |
|---|---|---|
| ≥ 98% | 95% – 97,99% | < 95% |

A meta JAE é **98%**.

Escalas divergentes encontradas e **descartadas**:
- fórmula da coluna SEMÁFORO da `BASE_DIARIA` e aba `COMO_ATUALIZAR`: 95% / 85%;
- dashboard HTML de referência: 98% / 85%.

Por isso o semáforo importado da planilha é ignorado e sempre recalculado. Uma linha com 94% vem "AMARELO" na planilha, mas no sistema fica **VERMELHO**.

Os valores ficam em [`src/lib/monitoramento/regras/config.ts`](../../src/lib/monitoramento/regras/config.ts).

### 3.3 Alertas automáticos

- Eficiência do período < 95% (vermelho).
- Operação em VERMELHO (< 95%): lista as rotas.
- Operações em AMARELO (95% – 97,99%): quantidade.
- Existência de devoluções/reentregas no período.
- Eficiência ≥ 98%: "meta atingida".
- **Novos alertas de qualidade de dado:** fechamento não confere, data corrigida, "%" da planilha diverge do calculado, motivo fora do catálogo.

### 3.4 Visões de período

Diária, semanal (semana ISO, segunda a domingo) e mensal. Filtros: rota, ajudante, recebido por, semáforo.

### 3.5 Escopo do dashboard — base = HTML inicial

A **primeira entrega** reproduz exatamente os dados e indicadores do dashboard HTML de referência; nada a mais, nada a menos:

| Aba | Conteúdo |
|---|---|
| Resumo | KPIs (pedidos, realizadas, retornos, eficiência, rotas operadas), contagem por semáforo, volume e eficiência por período, top rotas, alertas |
| Por dia | Evolução diária pedidos × realizadas; tabela por dia (rotas, pedidos, realizadas, retornos, eficiência, verde/amarelo/vermelho) |
| Rotas | KPIs (rotas distintas, maior volume, com retorno, abaixo de 95%, média de pedidos/rota); top 15 por volume; eficiência por rota; tabela completa |
| Equipe | KPIs (ajudantes ativos, melhor eficiência, total de pedidos, abaixo de 95%, em dupla); rankings de volume e eficiência; tabela completa |
| Devoluções | KPIs (ocorrências, reentregas, cancelamentos, valor em risco, rotas afetadas); motivos; setor responsável; tabela com busca |
| Registros | Todas as operações, com busca e paginação |

A partir dessa base, novos indicadores e outras formas de apresentar são decididos junto com o usuário. O **visual** não copia o HTML: segue o [DESIGN.md](../DESIGN.md). Onde o HTML usa outra régua de semáforo, vale o Excel (§0).

---

## 4. Normalização de dados

**Princípio (validado pelo usuário em 16/11/2026):** erros de digitação reconhecíveis são **corrigidos automaticamente na importação**, sempre com aviso registrado, **sem travar o fluxo**. Só é rejeitado o que não tem correção segura. As correções seguem as regras abaixo e ficam visíveis no relatório de cada importação.

### 4.1 Textos
Maiúsculas, espaços duplicados removidos, trim. Para comparar/deduplicar, os acentos também são removidos (`chave()`), mas o texto exibido mantém os acentos.

### 4.2 Pessoas (motorista/ajudante)
Os nomes chegam com prefixos e, às vezes, um complemento entre parênteses:

| Entrada | Nome | Complemento (significado pendente) |
|---|---|---|
| `AG. MAURICIO (MARCONI)` | MAURICIO | MARCONI |
| `AGR. ANDRE DA SILVA LYRIO` | ANDRE DA SILVA LYRIO | — |
| `AJU. ALEX ALVES SILVA` | ALEX ALVES SILVA | — |
| `CAIO DIAS (CONECTA)` | CAIO DIAS | CONECTA |
| `DANIEL DA SILVA (PRÓPRIO)` | DANIEL DA SILVA | PRÓPRIO |
| `ROBERTO- OMEGA` (formato antigo) | ROBERTO | OMEGA |
| `AGR. EDNEY ... SILVA / EDUARDO` | EDNEY ... SILVA | — |

Prefixos removidos: `AG.`, `AGR.`, `MOT.`, `AJU.`.

**⏳ PENDENTE (usuário verificando):** o texto entre parênteses **não** é necessariamente empresa/transportadora; ele tem outro significado, que ainda vai ser informado. Até lá, o parser apenas **separa** esse texto num campo próprio (hoje chamado `*_empresa`; o nome do campo muda quando o significado for definido) e ele **não aparece** em filtros nem em relatórios. O significado de `AG.` × `AGR.` também está em aberto.

### 4.3 Rotas
Os nomes de rota mudam muito de um dia para outro (`ZONA SUL (LAGOA)` × `ZONA SUL LAGOA`, `BARRA 1` × `BARRA DA TIJUCA`, `APOIO ...`). A tabela `rotas_alias` mapeia variações para um nome canônico, editável pelo admin. Sem alias, a rota entra como veio. ⚠ CONFIRMAR se "APOIO X" deve ser agrupado com "X".

### 4.4 Datas
- Número serial do Excel (`46339` = 13/11/2026), ISO (`2026-11-13`) ou `dd/mm/aaaa`.
- Ano com 1–2 dígitos (ou `00xx`) vira 20xx: `25/09/0026` → 25/09/2026 (caso real, NF 955947).
- Ano fora de 2000–2099 (ex.: `27/10/206`, caso real, NF 967732) recebe o **ano da linha válida anterior** da mesma aba.
- Toda correção de ano gera aviso na importação, para conferência.
- Data inválida → linha rejeitada e listada no relatório da importação.

### 4.5 Setor
`LOGISTICA` → `LOGÍSTICA` (as duas grafias aparecem na base).

---

## 5. Importação e deduplicação

**Princípio: uma única porta de entrada.** Todo dado (planilha enviada pela tela, planilha Google, carga histórica e a própria planilha de 13/11 usada na visualização parcial) entra pelo **mesmo fluxo de importação** e fica no **mesmo lugar**: o banco, com registro em `importacoes`. Não existem fontes paralelas. O "modo local" (leitura direta de `dados-locais/`) é provisório: **assim que o Supabase estiver conectado, a planilha de 13/11 é importada pelo fluxo normal e o modo local é removido.**

1. Upload do `.xlsx` → o sistema localiza as abas pelo nome (§1) e o cabeçalho pelos apelidos de coluna (não depende da linha 1).
2. Pré-visualização: linhas novas, atualizadas, rejeitadas e avisos.
3. Confirmação → **upsert**:
   - `entregas`: chave `data + id_carga`. Se já existe, **atualiza** (permite corrigir números do dia).
   - `devolucoes`: chave `data + nf + motivo`. A mesma NF em datas diferentes são eventos distintos (ex.: NF 955289 foi para reentrega em 24/09 e cancelada em 25/09); e a mesma NF no mesmo dia com motivos diferentes também (ex.: NF 965054 em 20/10: falta de tempo hábil e falta de produto). O Excel conta as duas.
4. Cada importação fica registrada em `importacoes` (quem, quando, arquivo, contagens, avisos).

O dashboard HTML de referência **ignorava** duplicadas; o sistema **atualiza**, porque a planilha diária costuma ser corrigida depois. ⚠ CONFIRMAR

---

## 6. Perfis de acesso

| Papel | Ver dashboards/relatórios | Importar planilhas | Cadastros, fontes Google, usuários |
|---|---|---|---|
| `leitor` | ✅ | — | — |
| `operador` | ✅ | ✅ | — |
| `admin` | ✅ | ✅ | ✅ |

Aplicado no banco via Row Level Security, não só na interface.

---

## 7. Pendências para a operação confirmar

Ver a lista viva em [O_QUE_TEMOS_PARA_HOJE.md](O_QUE_TEMOS_PARA_HOJE.md). Itens antigos desta seção foram respondidos em 17/11 (§8).

---

## 8. Decisões de 17/11/2026

Respostas do usuário, que **prevalecem** sobre as suposições das seções anteriores. A implementação no código é o item 29 da lista.

| # | Tema | Decisão | Efeito no sistema |
|---|---|---|---|
| 1 | Ocorrências × motivo | **Cada ocorrência (NF) tem um único motivo.** A NF 965054 com dois motivos em 20/10 foi erro de preenchimento. | Chave da devolução volta a ser **data + NF**. NF repetida no mesmo dia com outro motivo = erro de digitação: vale a primeira linha, com aviso (§4). |
| 2 | "Maior volume de IDs" (alerta do Resumo) | É o **ID de motivo que mais se repetiu** no período. | Alerta mostra os motivos mais frequentes: "26 - FALTA DE TEMPO HÁBIL: 12 ocorrências". |
| 3 | Dias de operação | **Operação de segunda a sexta. Sábados, domingos e feriados nacionais ficam fora.** Se houver dado lançado num desses dias, o dia entra no eixo automaticamente, só ele. | Eixos semanal/mensal sem os dias fora da operação; o dia aparece se tiver dado. Calendário de feriados no banco. |
| 4 | Texto entre parênteses (motorista e ajudante) | É a **transportadora** associada. | Campo `transportadora`. Nos filtros, o nome aparece **com** os parênteses (ex.: `MAURICIO (MARCONI)`). Possível filtro por transportadora. |
| 5 | `AG.` × `AGR.` × `MOT.` | `AG.` e `AGR.`: mesmo significado, **agregado**. `MOT.`: motorista. | Prefixos descartados: fica só o nome (ex.: LUIS CLAUDIO). A informação de agregado **não é guardada** (decisão do usuário, 17/11). |
| 6 | ROTA na base de devoluções | Os nomes de bairro **são a rota** (não necessariamente só aquele bairro). | Filtro de rota passa a valer também para devoluções, via tabela de equivalência de nomes (`rotas_alias`) entre as duas bases. |
| 7 | "APOIO X" | **= rota X.** | Normalização: "APOIO RECREIO" → "RECREIO" (também "ZONA NORTE APOIO" → "ZONA NORTE"). |
| 8 | Motivo 29 duplicado | O segundo 29 ("FALTA DE PRODUTO NO ATO DA ENTREGA") **é o 30**. | Correção fixa na importação do catálogo. |
| 9 | Reimportar um dia | **Comparar e absorver só o que for diferente.** | Linhas iguais não são tocadas; só as alteradas são atualizadas, e o relatório da importação lista o que mudou (campo antes/depois). |
| 10 | Rota repetida com grafias diferentes | **Média ponderada só quando descrita da mesma forma.** "JD BOTANICO" = "JARDIM BOTANICO"; "BARRA" ≠ "BARRA OLIMPICA"; "TIJUCA" ≠ "TIJUCA/SAO CRISTOVAO". | Ao carregar os dados, grafias com as mesmas palavras (ignorando acento, pontuação e abreviações JD, STA, STO, VL, PQ, PCA, N SRA) viram uma rota só, com o nome mais usado. Pedidos e realizadas somam (média ponderada). Na base atual: 3 pares unificados. |
| 11 | Alertas operacionais | **Só o que chama atenção:** 3 piores rotas abaixo da meta; rotas reincidentes; equipes com mais ocorrências; motivo com mais reentregas e motivo com mais cancelamentos (separados); clientes com mais devoluções. | Reincidente = abaixo da meta em 2+ dias do período (só semana/mês). Equipe = motorista + ajudante(s) da base de devoluções, a partir de 2 ocorrências. Sem ponto de atenção: "Nenhum ponto de atenção no período". |
| 12 | Gráfico de eficiência por dia | Linha muda de cor ao cruzar a meta; eixo até 90%. | Verde ≥ 98%, amarelo 95–97,99%, vermelho < 95%, trocando exatamente nas linhas de referência. Eixo de 90% a 100% (desce mais só se algum dia ficar abaixo de 90%). |
| 13 | Dado inconsistente na planilha | **Gera notificação**, com ícone no canto superior direito. | Ícone de sino na barra superior com contador de inconsistências novas (linha rejeitada, data corrigida, fechamento que não confere, "%" divergente, motivo fora do catálogo, registro ou código repetido) das últimas 15 importações. Lista agrupada por importação; "Marcar tudo como visto" zera o contador (guardado no navegador de cada pessoa). Atualiza a cada 5 min. |
| 14 | Detalhe da rota (pop-up) | Na aba Rotas, o nome da rota abre um pop-up com **todas as operações** do período, uma abaixo da outra; pode ir para o PDF. | Cada operação num quadro: data, ID, veículo, status, eficiência, equipe (motorista, ajudantes, com transportadora), recebido por, números (pedidos, realizadas, cancel., reent., pendentes) e **clientes com ocorrência**. Clientes vêm da base de devoluções, associados pelo **mesmo dia + mesma placa** (100% de casamento em 13/11 e 16/11); o que não casar aparece em "Outras ocorrências da rota". PDF: botão "PDF desta rota" no pop-up, ou "Detalhe de rotas" no painel Montar relatório. |
| 15 | Listas da aba Rotas | Padrão de lista: ordenação maior/menor + "Ver todos". | Vale para Rotas por volume, Eficiência por rota, Pedidos retornados por rota e Recorrência das rotas (15 itens visíveis, expande para todos). |
| 16 | Pedidos retornados por rota | Barra dividida reentregas × cancelamentos por rota. | Usa as colunas CANCELAMENTO e REENTREGA da planilha diária (é onde cada rota tem seus números). No PDF: só rotas com retorno + "Demais N rotas sem pedido retornado". |
| 17 | Recorrência das rotas | Quantos dias cada rota operou no período. | Barra dividida: dias na meta (≥ 98%) × dias abaixo da meta, calculado rota a rota, dia a dia. |
| 18 | Follow-up de reentregas | **Sem atualização manual no sistema.** O acompanhamento é feito só comparando a entrada de dados: quando o número da NF reaparece. | Base atual: 379 NFs foram para reentrega; 31 reaparecem depois (17 nova reentrega, 10 cancelamento, 4 com 3 ocorrências); 348 não reaparecem e **não há como confirmar a entrega** sem uma fonte com as NFs por rota/carga. Aguardando acesso às planilhas Google (alguma deve ter essa relação). Não implementado. |
| 19 | Controle de veículos | Por placa: número de rotas feitas e eficiência. No fim da aba Rotas, fora da linha de indicadores. | Tabela por placa: rotas feitas (operações), dias, rotas atendidas, motorista(s) com transportadora, pedidos, realizadas, retornos, eficiência (ponderada) e semáforo. Ordenável; começa pela placa com mais rotas. |
| 20 | Escala das barras de eficiência | **Barra proporcional ao percentual (0% a 100%).** | Removida a escala ampliada 80–100% (fazia 78% ficar sem barra). Vale para Eficiência por rota (Resumo e Rotas) e Equipe. |
| 21 | Pedidos retornados por rota | Filtro **Ambos / Reentregas / Cancelamentos**, padrão Ambos. | Ordenação e "Ver todos" respeitam a série escolhida. No PDF sai sempre "Ambos". |
| 22 | Aba Equipe | Motoristas à esquerda, ajudantes à direita; listas completas abaixo, motoristas antes de ajudantes. | Linhas: volume (motoristas \| ajudantes), eficiência (motoristas \| ajudantes), tabela de motoristas, tabela de ajudantes. Pessoas identificadas com a transportadora entre parênteses; operação em dupla conta para os dois ajudantes. |
| 23 | Filtros na aba Equipe | **Um filtro aplicado mexe em todos os gráficos e listas.** | Ex.: filtrando um motorista, os ajudantes mostrados são só os que rodaram com ele (todos os blocos usam as operações já filtradas). |
| 24 | Aba Equipe, layout | Colunas "Motoristas" \| "Ajudantes" com título e linha fina dividindo; listas completas abaixo, motoristas antes de ajudantes. | Em cada coluna: volume (pedidos), número de operações e eficiência. Nas listas, o nome abre pop-up com as operações da pessoa (mesmo formato do detalhe da rota, com PDF). |
| 25 | Indicadores da Equipe | "Ajudantes ativos" com "xx/total operações com ajudante"; "Abaixo de 95%" passa a se chamar **Baixa eficiência**; "Operações em dupla" sai. | Entra **Próprios × externos** (entregas realizadas por colaboradores próprios × externos). **Preparado, sem dado:** mostra "YY x ZZ" até existir o cadastro `colaboradores` (nome, função, vínculo). Regra provisória: a operação conta para o vínculo do motorista. |
| 26 | Vales | **Aba do Dashboard**, ao lado de Devoluções (corrigido em 17/11: não é menu da barra superior). Ícone de ticket, **em branco** até o usuário explicar o conteúdo. | Aba "Vales" com painel "Em construção". |
| 27 | Indicadores de Devoluções | "Destinos afetados" → **Rotas envolvidas em devolução**. "Valor em risco" dividido em **Valor de cancelamentos**, **Valor de reentregas em aberto** e **Valor arriscado total** (o antigo valor em risco). Novo: **Reentregas em aberto** como "xx/total". | Duas linhas: quantidades em cima, valores embaixo. "Em aberto" = NF de reentrega sem cancelamento posterior e sem entrega confirmada. **Hoje nenhuma entrega é confirmada** (falta a fonte com as NFs por rota, item 40), então todas as reentregas não canceladas contam como abertas. |
| 28 | Andamento das reentregas | Bloco antes do registro de devoluções: cada NF que foi para reentrega, com situação, nº de tentativas, dias em aberto (só dias de operação), 1ª devolução, última ocorrência e último motivo. | Tentativas contadas em todo o histórico (não só no período). Linha expansível mostra as etapas em sequência (data, tratativa, ID - motivo, rota, equipe, observação). |
| 29 | Registro de devoluções | Coluna **Entregue**: ✓ entregue, X cancelada (automático), ícone de progresso se em andamento. Coluna **ID - Motivo** ("MOTIVO DA DEVOLUÇÃO" é o motivo oficial do catálogo; a descrição livre é a OBSERVAÇÃO, que continua). Linha expansível com as tentativas da NF. | "Entregue" passa a mostrar ✓ quando houver a fonte de NFs entregues. |
| 30 | Formato "xx de yy" | Indicadores de acompanhamento mostram o valor em destaque e o total ao lado, menor e sem destaque ("158 de 162 NFs"). | Reentregas em aberto (NFs distintas); **Operações envolvidas em devolução** (substitui "Rotas envolvidas"): operações do período com ao menos uma NF devolvida, casadas por dia + placa. Reentregas: "175 ocorrências em 162 NFs" (uma NF pode voltar mais de uma vez). |
| 31 | KPI de eficiência | Todo dado de eficiência em quadro de KPI tem o **valor na cor do semáforo**. Quadros de KPI com mais destaque (faixa superior mais grossa, semáforo maior). | Resumo, Rotas (eficiência média) e detalhe de rota/pessoa. |
| 32 | Eixo dos gráficos de linha | **Margem de 10%** acima e abaixo dos valores: a linha nunca encosta no teto nem no piso. | Pedidos por dia: de 90% do menor a 110% do maior valor. Eficiência: de 90% (ou menos, se algum dia ficar abaixo) até 101%, sem marcas acima de 100%. |
| 33 | KPIs do Resumo | Ordem: Pedidos (sub: dias), Realizadas, **Operações** (sub: títulos de rota), Eficiência, Ocorrências, Retornos, Cancelamentos. | "Rotas operadas" virou "Operações"; "operações" saiu do subtexto de Pedidos. |
| 34 | KPI Reentregas | Conta **NFs** (não tentativas) e mostra o **desfecho** direto no indicador: barra dividida + legenda "em aberto · canceladas · entregues". | Ex. novembro: 162 NFs = 158 em aberto + 4 canceladas + 0 entregues; subtexto "175 tentativas no período". Canceladas = NFs com cancelamento depois da reentrega (em qualquer data). Entregues = 0 até haver a fonte de NFs entregues. "Reentregas em aberto" com descrição curta: "Sem desfecho confirmado". |
| 35 | O que é uma ocorrência | **Cada tentativa (linha da base) é uma ocorrência:** a 2ª tentativa de uma NF soma de novo (decisão do usuário, 17/11, após conferir as planilhas). Cuidado com a mensagem: indicadores por NF dizem "NFs". | Ocorrências, Reentregas, Cancelamentos e valor contam linhas. O KPI "Reentregas (NFs)" e "Reentregas em aberto" da aba Devoluções contam NFs distintas. Planilhas: 13/11 = 541 linhas / 505 NFs; 16/11 = 553 linhas / 517 NFs. O "TOTAL DE NF" do topo da aba DASHBOARD DEVOLUÇÃO acompanha os **pedidos do dia** (505 em 13/11; 345 em 16/11, com 343 pedidos na BASE_DIARIA), não as devoluções. |
| 36 | Faixa "Eficiência por dia" (Resumo) | Acima da faixa "Eficiência por rota na semana/no mês", no mesmo padrão. **Só nas visões semanal e mensal.** | Conta **dias**: cada dia de operação vale um, pela eficiência total do dia (todas as rotas somadas). Ex.: 28 dias verdes, 2 amarelos, 1 vermelho. |
| 37 | Planilha "diária" (ENTREGAS, uma aba por dia) | Aceita como fonte de **operações** para preencher dias que faltam. **Não** é base de NFs. Nada antes de 22/09. Nos dias que já existem, **vale o dashboard Excel** (a diária pode ser foto do meio do dia: em 17/11 vinha "RETORNANDO"/"ATENÇÃO"). | Abas "dd-mm-aaaa": data pelo nome da aba; abas sem ano completo (escala de 2025) ignoradas. Rodapé de totais (TOTAL/REALIZADAS/RETORNOS na coluna ID) e observações ignorados. "Coluna 3" = AJUDANTE. Placa opcional quando há ID. Campo vazio não apaga dado existente; célula "-" = vazio; "ARG." = "AGR.". Importação: `npm run importar -- arquivo --so-dias-novos --a-partir-de 2026-09-22`. |
| 38 | ID de carga repetido no mesmo dia | **Erro de digitação.** Fica a última linha (com aviso) até o ID certo ser informado; depois, reimportar. | Casos abertos: 22/09 ID 1161143 e 05/11 ID 1187094 (lista, item 55). |
| 39 | Carregamento do dashboard (otimização) | **Só o período escolhido** sai do banco. | Visão e período ficam no endereço da página (`/dashboard?visao=semana&periodo=2026-W47`; "todos" = histórico). Datas disponíveis e frequência das grafias de rota vêm das funções `datas_disponiveis()` e `rotas_frequencia()` (migração 0007), então o nome unificado de uma rota não muda com o período. Ciclo das NFs: histórico completo só das NFs do período. Rota/motorista/ajudante/semáforo continuam filtrando na hora, sem ir ao banco. Medido em 18/11: dia 34 KB, semana 50 KB, mês 241 KB, histórico 703 KB. |
| 40 | Divergência diária × base de devoluções | **Vale o que estiver no dashboard Excel (BASE_DIARIA) e na base de devoluções.** A planilha "diária" não corrige nenhuma das duas. | Decisão de 18/11, enquanto não houver rastreio das NFs. Ocorrências, reentregas e cancelamentos seguem a base de devoluções (REGRAS §3.1); operações seguem o dashboard Excel e, nos dias que ele não cobre, a diária. |
| 41 | Ocorrências por motivo (aba Devoluções) | Antes "Motivos de devolução": a barra soma reentregas + cancelamentos de cada motivo e agora mostra a divisão (amarelo = reentrega, vermelho = cancelamento). | Ordenar por **Total**, **Reentregas** ou **Cancelamentos**, cada um de **Maior** para menor ou de **Menor** para maior; "Ver todos" expande. No PDF sai ordenado pelo total. |
| 42 | Setor responsável e tratativa (aba Devoluções) | Setor com barra dividida reentregas × cancelamentos (barras grandes); entre setor e tratativa, os **IDs de motivo de cada setor** (catálogo), com destaque para os que tiveram ocorrência no período; tratativa nas cores certas (reentrega amarelo, cancelar vermelho). | A lista de IDs também alinha a altura do painel com o de Ocorrências por motivo ao lado. Passar o mouse sobre o ID mostra o motivo. |
| 43 | Ligação devolução → operação (detalhe de rota/motorista/ajudante) | (1) mesmo dia + mesma placa, comparando a placa sem espaço/hífen; (2) se a operação ainda tem mais cancelamentos/reentregas do que notas ligadas, usa devolução do mesmo dia cuja placa não é de nenhuma operação do dia, com a mesma rota ou o mesmo motorista (marcada "placa na base: X"); (3) o que faltar aparece como "sem NF na base de devoluções: motivo não informado". Em 18/11/2026: 556 de 563 devoluções ligadas por placa, 1 por aproximação, 21 operações com retorno sem NF (lista no item 59). Código: `src/lib/monitoramento/dados/ligacao.ts`. |
| 44 | Ajustes de visualização de 18/11/2026 | Pedidos por dia: eixo fixo 0–1000, só passa de 1000 se algum dia passar. Ocorrências por motivo: ordenar por Reentregas ou Cancelamentos mostra só aquela parte na barra e no valor ("Total" volta tudo); clicar no motivo lista as notas do período (respeitando a parte escolhida). Balões "?" explicam os indicadores na tela e não vão para o PDF. |
| 45 | Comparativo entre períodos | Dois períodos (A × B) do mesmo tipo (mês, semana, dia ou intervalo livre). Período em andamento: os dois lados são cortados no mesmo intervalo (desligável). Todo total vem com o proporcional (por dia de operação ou a cada 100 pedidos). Cada indicador tem direção (melhor subir, descer ou neutro) para a cor. Detalhes: [COMPARATIVO.md](COMPARATIVO.md). |
| 46 | Prioridade planilha Google × dashboard Excel (substitui a regra 37 "diária só preenche dias que faltam") | A planilha Google é a mesma "diária" em tempo real; ela e o dashboard Excel têm a mesma prioridade. Operações das duas entram (nada é apagado); em campo com valores diferentes vale a importação mais recente, com antes/depois registrado; vazio não apaga. Linha repetida idêntica em todos os campos conta uma vez; mesmo ID com qualquer campo diferente segue a regra 38 (aviso). Conferência de 18/11/2026: 22/09 a 17/11 sem nenhuma diferença. Corte automático às 22h: [CORTE_22H.md](CORTE_22H.md). |
| 47 | Período com vários valores (dashboard e comparativo) | Dias, semanas ou meses podem ser marcados juntos (ex.: uma quinzena, só as segundas, Out + Nov). Os indicadores somam os valores escolhidos; o sistema carrega do primeiro ao último e fica só com os marcados. Shift + clique marca um trecho; na visão diária há atalhos de 1ª e 2ª quinzena. Os dados só recarregam ao clicar em Aplicar. No comparativo, o corte no mesmo intervalo (período em andamento) vale só com um período de cada lado. |
| 48 | Aba da planilha Google com data errada no nome | Aba com data mais de 7 dias no futuro é erro de digitação (caso real: "19-12-2026" criada em 19/11/2026): vale para o mesmo dia no mês corrente (ou no anterior, se o dia ainda não chegou), só se esse dia for recente (até 7 dias atrás) e não tiver aba própria. Aba de amanhã criada antes fica como está. O Ao vivo e o corte avisam a correção. |
| 49 | ID de carga repetido no mesmo dia com dados diferentes | Erro de digitação (decisão de 19/11/2026: IDs são sequenciais). Fica com o ID original a linha cujo nº de pedidos bate com o romaneio do Fusion. A outra recebe: o romaneio vizinho livre confirmado pelo Fusion (mesmo nº de pedidos); senão, o único vizinho livre (ID−1 ou ID+1); senão (não claro), o mesmo número com um dígito a mais (ex.: 11870941). Reimportar dá o mesmo resultado. Linhas idênticas em tudo contam uma vez. Cada correção gera aviso. Código: `src/lib/monitoramento/importacao/ids-repetidos.ts`. |
| 50 | Decisões de 19/11/2026 | Rotas: JPA = JACAREPAGUA (inclusive dentro de nomes compostos) e "BARRA" sozinha = BARRA DA TIJUCA. Carnaval (segunda e terça) e Corpus Christi ficam fora da operação; se houver operação, ela aparece pelas planilhas e entra. Próprios × externos deixou de ser usado; na aba Equipe entrou "Entregas por motorista/dia". Sem sincronização com outras planilhas Google até existir a planilha de devoluções. Histórico só a partir de 22/09. |
| 51 | Custos e valor líquido (aba Financeiro, decisões de 19/11/2026) | **Custo total = custo/frete do Fusion + custos da planilha de custos diária.** Custo/frete do Fusion: campo "CUSTO / FRETE" do Relatório Realizado da Carga, um por romaneio (`custos_romaneio`); é o **valor final**: não muda depois de emitido, e qualquer custo adicional aparece na planilha de custos diária. Planilha de custos diária: coluna **UTILIZADO** (é atualizada ao longo do dia, então é lida à noite), **todos os tipos** de custo (pedágio, estacionamento, abastecimento, descarga etc.), ligada à rota pelo nome da pessoa na equipe do dia (`custos_equipe`). **Valor líquido = valor das NFs entregues − custo total.** | Lançamento sem rota definida (nome ambíguo ou fora da equipe do dia) entra no custo total do dia, mas não no custo por rota. |
| 52 | Malha fina das notas inexplicáveis (decisão de 19/11/2026, substitui os 60 dias) | NF em reentrega que **não reaparece em nenhum romaneio do Fusion por mais de 30 dias corridos** depois da última devolução conta como **cancelada** (aparece como "Malha fina" nos cards e indicadores). Motivo: segundo a operação, reentrega parada há mais de 15 dias provavelmente já foi cancelada e o rastreio se perdeu. | Antes de aplicar, consulta das 32 NFs em aberto com última tentativa até 04/11: nenhuma reapareceu no Fusion (busca tolerante ao formato) nem na base de devoluções (sem registro posterior nem CANCELAR). Efeito em 19/11: 16 NFs viraram canceladas (155 para 171). |
| 53 | ~~Entrega presumida, "Entregue*"~~ **DESATIVADA em 23/11/2026**: entregue só vale quando a PRÓPRIA NF sai de novo; NF de outro número é outra linha e a antiga conta como refaturada (regra 56). Texto original: | **O caminho principal não muda: a devolução é rastreada pela própria NF nos romaneios** (saiu de novo e não voltou = entregue). Esta regra é uma **tratativa de exceção, permanente no sistema, para reentrega demorada**: só vale quando a própria NF está **há mais de 5 dias corridos sem nova saída**; se a NF sair depois, a entrega pela NF passa a valer no lugar do asterisco. Reentrega sem nova saída da própria NF e sem cancelamento conta como **entregue com asterisco** quando o **mesmo cliente** (código "Código ERP" do Fusion) recebeu **outra NF que não voltou** até **7 dias corridos** depois da última tentativa. Hipótese: acordo com o cliente e o pedido realocado na nova NF. Vale também para as NFs que estavam na malha fina. O código da NF parada vem da saída original dela; se ela não está em nenhum romaneio, vem de outras NFs do mesmo nome de cliente na base de devoluções (só quando o nome leva a um código só). | Caso de origem: Restaurante Super Sogras, NF 970806 (R$ 19,90, 04/11); o cliente recebeu a NF 973701 (R$ 3.198,27) em 10/11. O valor diferente não impede: é hipótese, não prova. Outras hipóteses serão investigadas. |
| 54 | Pendentes calculado (decisão de 23/11/2026) | A coluna PENDENTES da planilha **não é mais lida**: o sistema calcula **pendentes = pedidos − (realizadas + cancelamentos + reentregas)**, porque a equipe não atualiza a coluna ao longo do dia e o Ao vivo ficava com zero. Vale para o Ao vivo, o corte das 22h e a importação. Se a soma passar dos pedidos, pendentes fica 0 e a linha ganha o aviso de fechamento. | Teste em 23/11 às 08h: 292 pedidos, 71 realizadas, 1 cancelamento, 1 reentrega = 219 pendentes. |
| 55 | Vales (decisão de 23/11/2026) | **Vale** = documento com código próprio, gerado quando há problema na entrega original, para resolver com reposição, coleta ou troca de item; sai com a rota, além dos pedidos. Fonte: planilha Google "VALES (ACOMPANHAMENTO)", uma aba por dia ("DD-MM", ano deduzido pela data de hoje). STATUS: SIM = realizado; NÃO = não realizado (com motivo); vazio = sem retorno. O vale liga à operação do dia pela **placa** (sem espaços/hífen). **Eficiência UNIFICADA** (decisão da gestão, 23/11/2026): vale que saiu junto com uma rota (mesma placa no mesmo dia; a coluna ROTA da planilha de vales é o **bairro do cliente**, não o nome da rota, por isso a ligação é pela placa) entra na eficiência da operação: (realizadas + vales realizados) ÷ (pedidos + vales). Vale em todo o dashboard, no comparativo e no PDF. Os vales **não aparecem** nos gráficos de Devoluções nem de Rotas (nada de motivos de vale fora da aba Vales); só afetam a eficiência, e a expansão da operação (pop-up) lista os vales que justificam a %. A aba Equipe mostra os vales por pessoa. Efeito em novembro: 96,38% (só pedidos) para 94,60% (unificada). **Ligação só pela placa** (confirmado em 23/11): se a placa do vale está numa operação do dia, o vale é daquela rota; se não, foi ida só de vales. Linhas que só têm um número em CÓDIGO (rodapé de totais da aba, ex.: 57/43/14) não são vales e são ignoradas (117 linhas falsas removidas em 23/11). Na aba Vales: alertas operacionais (faixa do semáforo que muda por causa dos vales, rotas com vales não realizados, vales na 3ª ida, vales sem placa) e gráfico do impacto por rota. **Ciclo do vale pelo CÓDIGO** (decisão de 23/11, confirmada pela equipe da planilha): vale sem STATUS não teve retorno e **reaparece em outra aba**, em outro dia; o não realizado também costuma reaparecer. Cada dia em que o código aparece é uma **ida**; STATUS vazio com reaparição posterior = **reprogramado**; STATUS vazio sem reaparição (ainda) = **sem retorno**; **desfecho** = realizado se houve SIM nesta ida ou depois, senão o status da última ida. Dados de 23/11: 190 códigos em mais de um dia; dos 278 sem STATUS, 113 já reapareceram. Existem **idas só para resolver vales**: esses vales não têm operação na planilha diária e ficam como "sem operação", com a rota escrita na planilha de vales. | Lida no Ao vivo (aba de hoje, direto do Google) e gravada no corte das 22h relendo os últimos 7 dias. Só entram vales de **22/09/2026 em diante** (régua base do sistema): 1.538 vales de 22/09 a 19/11. |
| 56 | NF refaturada (decisão de 23/11/2026, casos Magazzino e Sogras; revisada no mesmo dia) | Exceção para reentrega demorada (mais de 5 dias sem nova saída da própria NF): se o **mesmo cliente** (código do Fusion) recebeu, em até **7 dias**, uma **NF de OUTRO NÚMERO**, com o mesmo valor ou não, a NF original conta como **cancelada (refaturada)**. **Entregue só quando a própria NF sai de novo**; a NF nova já é outra linha. Na tela aparece como "Cancelada · refaturada". **Decidido em 24/11/2026: refaturada conta como cancelamento** (não vira grupo próprio). | Caso de origem: Magazzino, NF 967249 (R$ 7.937,28, reentrega em 26/10) e NF 969377 de mesmo valor em 30/10. Código do cliente: o asterisco que o Fusion põe em alguns códigos ("1-32607*") é ignorado. |
| 57 | Planilha do dia × base de devoluções sempre compatíveis (decisão de 23/11/2026) | Para cada dia, os **cancelamentos e as reentregas da planilha diária** têm de bater, um a um, com as **NFs da base de devoluções** (tratativa CANCELAR e REENTREGA). Diferença de quantidade (ex.: 15 ocorrências na planilha e 14 NFs na base) ou de tratativa (mesmo total, divisão diferente) é **notificada no sino** e fica lá até ser corrigida na planilha de origem; recalculada a cada consulta (últimos 60 dias). O Ao vivo mostra a mesma conferência do dia em tempo real, com o detalhe por veículo (placa), e o log dos agendamentos de devoluções lista os dias que não batem nos últimos 7 dias. Código: `src/lib/monitoramento/dados/conferencia-devolucoes.ts`. | Levantamento de 23/11 (22/09 a 23/11): 10 dias não batem, 4 por quantidade (05/10, 20/10, 22/10, 04/11), 5 por tratativa (24/09, 02/10, 14/10, 29/10, 13/11) e 23/11 (dia em andamento, devoluções ainda não lançadas). |
| 58 | Vales FORA da eficiência geral (decisão de 23/11/2026, noite; revoga a "eficiência unificada" da regra 55) | **Eficiência = só pedidos: realizadas ÷ pedidos**, em todo o dashboard, comparativo, Ao vivo e PDF. Os vales ficam à parte como **eficiência dos vales** (vales realizados ÷ vales). Para ter ideia do desempenho, a **ponderada** de ambos ((realizadas + vales realizados) ÷ (pedidos + vales)) aparece **só** no detalhe da rota (pop-up) e na aba Rotas (colunas Ef. pedidos, Vales, Ef. vales e Ponderada); na aba Vales, o impacto e os alertas comparam a oficial com a ponderada. O restante da regra 55 (ligação pela placa, ciclo do vale pelo código, idas) continua valendo. | Efeito em novembro: a eficiência volta a 96,38% (só pedidos). |
| 59 | Vale sem placa (decisão de 24/11/2026) | Vale sem placa na planilha de vales = **informação perdida**: o motorista não repassou a placa para quem faz o controle. O vale fica guardado no banco e entra nos totais e na eficiência dos vales, mas **sem rota específica** (aparece como "(sem placa: rota não informada)"). A aba Vales mostra um alerta com a quantidade. Vale COM placa e sem operação no dia continua sendo ida só de vales. | Problema de processo: a placa precisa ser deixada pelo motorista para o controle. |

## Eficiência × Pontualidade & Entrega (01/12/2026)

- O indicador antigo de eficiência (realizadas ÷ pedidos da planilha diária) passou a se chamar **Pontualidade & Entrega**. A conta não mudou.
- **Eficiência** (aba **Qualidade**, à direita de Rotas) = pedidos entregues sem nenhum problema ÷ pedidos = (realizadas − NFs com ocorrência no SAC) ÷ pedidos.
- Ocorrência = linha na aba OCORRENCIAS da planilha do SAC (entrega parcial, pedido em desacordo, inversão de produto, vale comercial etc.), uma linha por produto. A NF conta uma vez.
- Cada ocorrência é ligada à operação pelo romaneio do Fusion em que a NF saiu (mesma NF, data mais próxima da ocorrência, até 10 dias; empate: o romaneio anterior). Sem romaneio achado: fica fora da % e aparece nos registros.
- NF com ocorrência que também voltou no dia (base de devoluções) já está fora das realizadas: não desconta duas vezes.
- A base é a planilha diária, não a contagem do Fusion: o Fusion tira do romaneio as NFs que voltam. Assim a eficiência nunca passa da Pontualidade & Entrega.
- Leitura: robô `npm run ocorrencias`, no corte das 22h (como as demais planilhas) e no workflow "Romaneios do Fusion", depois do Fusion. Segredo `GOOGLE_PLANILHA_OCORRENCIAS_ID`. Só ocorrências de 22/09/2026 em diante.
- Na aba Qualidade, "Eficiência por rota" e "Ocorrências por motivo" abrem ao clicar: as NFs com ocorrência (uma linha por NF, produtos juntos), com cliente, rota ou motivo, romaneio, motorista, valor e setor.
