# Compras: regras de negócio

Levantadas em 04/12/2026 das premissas escritas no artefato diário de Compras (o HTML gerado pelo outro analista).
São a referência para os cálculos do módulo. Fonte dos dados: SIG2000 (coleta diária, ver [ESTRUTURA.md](ESTRUTURA.md))
e o cadastro da planilha (aba "matriz", ver [ESTRUTURA.md](ESTRUTURA.md#cadastro-da-planilha-07122026)).
Implementadas em `src/lib/compras/calculo.ts` (07/12/2026).

## Agrupamento por IQS

- Todos os números usam o agrupamento do **código IQS**: cada grupo conta uma vez.
- Código e nome exibidos: os do item com **maior quantidade pendente** do grupo. Sem pendente no grupo, os do item de **maior venda** (soma das unidades dos 7 meses).
- Comprador e família do grupo: os do primeiro item do grupo que os tiver preenchidos.
- Se algum item do grupo tem pedido, o grupo tem pedido.

## Origem de cada dado

- **Da planilha:** comprador, família, IQS (coluna "Código Compras"), Venda Casada e NOVO (coluna Observação).
- **Curva ABC (07/12/2026):** a planilha não traz a curva; é calculada pelo valor vendido nos 7 meses, por grupo IQS: A até 80% do total acumulado, B até 95%, C o resto (e grupos sem venda).
- **Do SIG:** estoque, pendentes, vendas, previsão de chegada, última entrada e última venda, fornecedor, custo.
- "Todos" (filtro de comprador) não inclui a Sharlene nem itens sem comprador, que têm filtro próprio.
- Estoque em R$ = estoque × custo de aquisição.
- Códigos de kit com conversão própria: a quantidade é dividida pelo fator cadastrado na planilha (41 códigos no artefato). **Ainda não aplicado:** a planilha atual não traz o fator.

## Pendentes e previsão de chegada

- Pendentes = saldo dos pedidos em aberto. "Sem pedido" = pendentes iguais a zero.
- Previsão de chegada: data de entrega por item, contada por código, só de hoje em diante. Semana = de hoje até domingo.

## Posição de estoque (faixas da empresa, em dias de estoque do grupo IQS)

| Posição | Dias de estoque |
|---|---|
| Ruptura | menos de 1 dia, ou estoque zero |
| Crítico | 1 a 9 |
| Atenção | 10 a 39 |
| Estoque OK | 40 a 64 |
| Excesso | 65 ou mais |

- Venda Casada e NOVO seguem a marcação do cadastro.
- Item encalhado, ou com estoque e sem venda, conta como Estoque OK.
- Itens com média diária zero ficam na faixa "Sem venda" do gráfico de dias de estoque.

## Média diária e dias úteis

- Dias úteis: sem sábados, domingos e feriados nacionais e do Rio de Janeiro. A rota do SIG só traz os nacionais (`cp_feriados`); o cálculo soma os do RJ (20/01 e 23/04).
- **Média diária** = vendas dos 3 últimos meses fechados + mês atual ÷ dias úteis do período (até hoje).
- Aba Famílias: colunas de venda = unidades de cada um dos 3 últimos meses fechados e do mês atual até hoje (parcial). "Média diária 3 meses" = total dos 3 meses fechados ÷ dias úteis deles, sem descontar venda atípica e sem o mês atual.
- Dias de estoque = estoque ÷ média diária.

## Dia ou mês escolhido

Desde 07/12/2026 o painel pode mostrar outro dia ou um mês. Só usa o que a coleta já guarda; nada novo é armazenado.

- **Dia D** (últimos 60 dias com estoque): a tela fica como se tivesse sido aberta em D. Usa o estoque do fim do dia D, e as vendas e os dias úteis vão até a véspera de D.
- **Mês fechado M:** mostra a posição no fechamento do mês. Usa o estoque do último dia guardado de M, e M entra inteiro como o "mês atual": a média junta os 3 meses anteriores e M, e a projeção é a venda de M.
- **Mês corrente:** igual ao dia de hoje.
- **Pendentes, chegadas, custo e última entrada/venda** são sempre os da última coleta, porque a coleta não guarda o histórico deles. A tela avisa isso quando não é o dia de hoje.

## Comprar? e sugestão

- Lead time de **40 dias + 5 de margem** para todos os itens.
- Lista de compra ordenada por curva e por dias de estoque + pendentes.

## Venda atípica

- Até o 5º dia útil do mês: compara o último mês fechado com a média e o desvio-padrão dos 5 meses anteriores. Depois: a projeção do mês atual com os 6 meses fechados.
- **Para cima:** ≥ média + 2 desvios e ≥ 130% da média.
- **Para baixo:** ≤ média − 2 desvios e ≤ 70% da média.
- Só itens com média ≥ 10 un/mês e venda em 3 meses ou mais.

## Encalhado e estoque antigo (itens com posição NOVO ficam fora)

- **ENCALHADO:** estoque positivo, sem pedido pendente, sem venda no mês atual e venda em menos de 2 dos 7 meses.
- **SEM GIRO:** estoque positivo e venda em no máximo 2 dos 7 meses.
- **ENTRADA ANTIGA:** estoque positivo, última entrada há 180 dias ou mais e venda em no máximo 4 dos 7 meses.

## Sugestão de venda

- Até 5 clientes ativos (status Normal) por item, entre os que compraram o item ou outro do mesmo grupo IQS nos últimos 24 meses, ordenados pela compra dos últimos 6 meses.
- Acompanha o filtro de comprador: cada comprador vê só os itens dele, com as vendedoras e os clientes para tratar a venda.
- No artefato vinha do myBI; aqui a fonte provável é a rota `gerencial_vendas` do SIG (cliente, vendedor, produto). Ainda não coletada: é pesada (cerca de 4.600 linhas por dia) e fica para a etapa das telas.
