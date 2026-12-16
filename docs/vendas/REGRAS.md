# Vendas: regras

Criado em 11/12/2026 a partir de dois artefatos do claude.ai: **Vendas · Jae Descartáveis** (Painel de Vendas) e
**Parcial de Vendas JAE**. Os dois tinham, cada um, uma cópia das equipes, dos códigos Chamex, das metas e dos dias
úteis. No sistema essas tabelas existem uma vez só (tela Parâmetros) e o faturado vem do SIG2000 pelo robô; as duas
telas usam a mesma base e a mesma regra de meta.

## Telas

| Tela | Endereço | Quem |
|---|---|---|
| Painel de Vendas | `/vendas` | todo papel do Vendas, dentro da sua visão |
| Parcial do dia | `/vendas/parcial` | todo papel do Vendas, dentro da sua visão |
| Parâmetros | `/vendas/parametros` | operador: metas; administrador: metas, dias úteis, equipes, Chamex |

## Acesso e visão

- Papel no Vendas (`perfis.papel_vendas`): leitor, operador ou administrador (tela Usuários).
- Visão (`perfis.vendas_visao`, coluna "Visão Vendas" na tela Usuários):
  - `todas`: todas as abas (Geral, Clientes, uma por gerência, Supervisoras);
  - `gerencia:<nome>`: só a aba da própria gerência (com as linhas de acompanhamento dela);
  - `supervisao:<nome>`: só a própria supervisão;
  - vazio: a pessoa entra no Vendas mas vê o aviso "visão não definida".
- Administrador do Vendas e administrador de usuários veem tudo, qualquer que seja a visão.
- O recorte é feito no servidor (`lib/vendas/dados.ts`): o navegador de uma gerente não recebe números de outra
  gerência. As tabelas de dados (`vd_faturado`, `vd_cliente_mes`, `vd_clientes`) só podem ser lidas direto do banco
  por quem vê tudo (`vd_ve_tudo()`).
- A supervisora não recebe a meta da gerência (só a da própria supervisão e as das vendedoras dela).

## Fonte

- **Faturado**: gerencial de vendas do SIG2000 (`gerencial_vendas`, notas faturadas, empresa 1), por dia de emissão,
  somado por dia × nota × vendedora × cliente × categoria (`vd_faturado`). Devoluções entram com valor negativo,
  bonificações como o SIG traz.
- **Categoria**: item com código (`PRO_OUTRO`) na lista Chamex = **Papel**; os demais = **Padrão**. Total = Papel +
  Padrão.
- **Equipe**: vendedora (nome no SIG) → supervisão → gerência, na tabela de equipes. Nome com caractere trocado pelo
  SIG (acentos viram "?") casa com a tabela trocando cada caractere por "1 ou 2 quaisquer". Quem não está na tabela
  aparece como "Não cadastradas".
- **Carteira**: cadastro de clientes do SIG (status Normal, Venda suspensa, Bloqueado, Inativo) ligado à vendedora pelo
  código da vendedora.
- **Pedidos de hoje** (Parcial): `vendas_pedidos_consulta` do dia, lidos ao vivo pelo servidor; Papel e Padrão vêm dos
  itens de cada pedido (`vendas_pedidos_itens`). Fora: bonificação (tipo B), reprovados (status 7, 8, 9), vendedora com
  TRANSFER no nome e pedidos para a própria JAE. Pedido sem itens no SIG: total inteiro em Padrão (a tela avisa
  quantos). Os itens ficam guardados (`vd_pedidos_itens`, chave pedido + total) para a próxima atualização ler só os
  pedidos novos ou alterados; uma leitura serve a todos por 60 s.

## Meta do recorte (regra única do Painel e da Parcial)

Para um conjunto de vendedoras (uma linha da tabela, um filtro, uma aba):

1. se ele contém a **gerência inteira**, vale a meta da gerência (não é a soma das supervisões);
2. senão, cada **supervisão inteira** contida nele usa a meta da supervisão;
3. as vendedoras que sobram usam a meta individual.

"Inteira" = todas as vendedoras do universo do mês daquela gerência/supervisão (universo = vendedoras com venda no mês
ou com meta individual; na Parcial também as que têm pedido hoje). Meta Total = Padrão + Papel. Sem nenhuma meta no
recorte: "—" / "sem meta".

## Painel de Vendas

- **Fecha sempre em D-1** (16/12/2026, migração 0073): realizado, clientes e projeção usam só notas até ontem; as notas
  de hoje ficam no Ao vivo (Parcial).
- **Meta do dia (reajustada)** = max(0, meta do mês − realizado até ontem) ÷ dias úteis restantes contando hoje; a
  mesma do Ao vivo. Primeira coluna das tabelas; nos indicadores, a linha de cima é Meta, Realizado, % de atingimento,
  Falta para a meta e Meta do dia. **Falta** = max(0, meta − realizado).
  As descrições dos indicadores dizem quanto falta para bater a meta, não "X de Y".
- **Gráficos de barra**: o valor fica escrito na barra (ponta da barra; em empilhadas, cada parte por dentro e o total
  na ponta).

- **% de atingimento** = realizado ÷ meta do recorte.
- **Venda projetada** = realizado ÷ dias úteis até ontem × dias úteis do mês. **Projeção do atingimento** =
  projetada ÷ meta.
- **Markup** = venda ÷ custo − 1 (metas por mês em Parâmetros; padrão 65% Padrão, 30% Papel). **Margem** = 1 − custo ÷
  venda.
- **Ticket médio** (só na aba da gerência Andressa) = realizado ÷ notas com venda.
- **Clientes** (por vendedora, venda líquida no mês):
  - atendido = venda líquida positiva no mês;
  - **novo** = sem nenhuma compra antes do mês (no histórico guardado);
  - **recuperado** = já comprou, mas não nos 3 meses anteriores;
  - **frequente** = os demais; na lista aparece "Atendido" ou "Não atendido" (carteira sem compra no mês).
  - Em Papel e Padrão a regra olha só a categoria.
- **Venda de ontem** = último dia com notas antes de hoje. **Positivação** = clientes com venda positiva no dia que
  ainda não tinham comprado com a mesma vendedora no mês (na categoria).
- **Acompanhamento**: vendedora com "Acompanha" na tabela de equipes aparece na aba dessa gerência abaixo do total, fora
  dele.

## Parcial do dia

- **Venda hoje** (16/12/2026) = **Pedidos a Faturar + Vendas** do Gerencial do SIG (menu 516). Vendas = notas emitidas
  hoje (gerencial de vendas). Pedidos a faturar = pedidos com emissão hoje ainda sem nota, em qualquer status
  (inclusive no crédito e os de dias anteriores regravados com a data de hoje), somando item a item quantidade
  liberada × (unitário − desconto em valor); bloqueado sem liberação = zero. Fora: faturado/faturado parcial (5, 6),
  reprovados (7, 8, 9), bonificação, transferência, cliente JAE. Conferido contra o print do 516 da supervisão Viviane
  em 16/12 às 14h: 27 pedidos, R$ 36.924,28 no 516, R$ 36.925,00 aqui (centavos de arredondamento).

- **Faturado** = notas do mês **antes de hoje** (as de hoje já estão nos pedidos de hoje).
- **Dias úteis restantes** = dias úteis do mês − dias úteis antes de hoje (hoje conta; mínimo 1).
- **Meta do dia (reajustada)** = max(0, meta do mês − faturado) ÷ dias úteis restantes (contando hoje). Vem logo
  depois do nome, no grupo Hoje: Meta dia, Pedidos, **Falta** (meta do dia − pedidos), % Dia; depois o grupo Mês: Meta
  mês, Faturado, **Falta** (meta − faturado), % Realizado.
- **% Dia** = pedidos de hoje ÷ meta do dia (100% quando a meta do dia é zero porque o mês já foi batido).
- **% Realizado** = faturado ÷ meta do mês.
- Aviso de faturado desatualizado: última nota antes de hoje é anterior ao último dia de semana antes de hoje.
- Excel: abas Geral, uma por gerência e uma por supervisora, com Padrão, Papel e Total lado a lado (Meta mês,
  Faturado, % Realizado, Meta dia, Pedidos hoje, % Dia).

## Dias úteis

Tabela `vd_calendario`, um registro por dia. O robô cria o mês atual e o seguinte (segunda a sexta, menos os feriados
do SIG); o administrador marca e desmarca em Parâmetros, e o robô não mexe no que foi marcado na tela.

## Robô e histórico

- `npm run vendas` (GitHub Actions `vendas-sig.yml`, 06:30, 09:30, 12:30, 15:30 e 19:00, segunda a sábado): faturado do mês (até o dia
  5 também o mês anterior), carteira, calendário; regrava o histórico mensal dos meses lidos e compacta.
- Detalhe nota a nota (`vd_faturado`) guardado do mês atual e dos 2 anteriores; antes disso fica só o histórico por
  mês × vendedora × cliente × categoria (`vd_cliente_mes`), que serve para novo/recuperado.
- **Primeira carga** (uma vez): `npm run vendas -- --historico=2025-01` (mês a mês até o mês passado; demora) ou pelo
  botão "Run workflow" do `vendas-sig.yml` com o campo histórico. Sem o histórico, todo cliente aparece como novo.
- Mudou a lista Chamex no meio do mês: rode `npm run vendas -- --faturado=AAAA-MM-01:AAAA-MM-DD` para reclassificar.

## Parâmetros por arquivo

`npm run vendas-parametros -- "dados-locais/vendas/<arquivo>.json" [--previa]` grava equipes, Chamex, metas e markup
do mês e dias não úteis a partir de um JSON local (formato em `lib/vendas/parametros.ts`). A pasta `dados-locais/` fica
fora do Git.
