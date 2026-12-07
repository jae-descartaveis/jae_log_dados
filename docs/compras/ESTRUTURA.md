# Compras: estrutura do módulo

Criado em 04/12/2026 como terceiro sistema do portal (ao lado de Monitoramento e Agendamento).

## O que já existe

| Item | Onde |
|---|---|
| Capa na tela Sistemas | `public/sistemas/compras.webp` |
| Acesso por usuário (Leitor, Operador, Administrador ou sem acesso) | coluna `perfis.papel_compras` e função `papel_compras_atual()` (migração 0034); definido na tela Usuários |
| Usuário logado no Compras | `usuarioCompras()` em `src/lib/supabase/servidor.ts` |
| Painel (`/compras`, 07/12/2026): as 4 abas do artefato (Visão geral, Famílias, Ações de compra, Excesso e encalhados) **recriadas quadro a quadro** (07/12/2026: KPIs, gráficos e tabelas do original, com ordenação por coluna, filtro por coluna, Copiar p/ Excel e Baixar Excel em `TabelaCompras.tsx`; a Sugestão de venda por cliente/vendedora ainda depende de uma coleta nova) com **números reais**, calculados a cada abertura a partir da coleta do SIG2000 e do cadastro da planilha, pelas regras de [REGRAS.md](REGRAS.md). Filtro por comprador e as cores originais dos gráficos. Sem cadastro importado, a tela pede a importação. O cálculo fica guardado por 15 min e é compartilhado entre os usuários (cada cálculo lê ~2,4 MB do Supabase); importar o cadastro limpa na hora. **Visualização por dia ou mês** (07/12/2026; `?dia=AAAA-MM-DD` ou `?mes=AAAA-MM` no endereço): dia = calendário limitado aos últimos 60 dias (o detalhe diário que a coleta guarda); dia sem estoque guardado mostra um aviso com os dias que têm dados; mês = posição no fechamento, com o estoque do último dia guardado do mês. Ver [REGRAS.md](REGRAS.md#dia-ou-mês-escolhido) | `src/app/(compras)/compras/page.tsx` · `src/components/compras/PainelCompras.tsx` · `src/lib/compras/calculo.ts` · `src/lib/compras/tipos.ts` |
| Cadastro (`/compras/cadastro`, 07/12/2026, operador e administrador): importa a aba "matriz" do Excel do setor. O Excel é lido **no navegador** (tem ~4,5 MB, no limite de envio da Vercel) e só as linhas vão ao servidor, que confere e troca o cadastro inteiro. Também pelo terminal: `npm run compras-cadastro -- "dados-locais/ARQUIVO.xlsx" [--previa]` | `src/app/(compras)/compras/cadastro/` · `src/lib/compras/cadastro.ts` · `scripts/compras/importar-cadastro.ts` · tabelas `cp_cadastro` e `cp_cadastro_importacoes` (migração 0042) |
| Menu do módulo | `src/components/comum/Topo.tsx` (área `compras`) |

## Padrão para os próximos arquivos

Telas em `src/app/(compras)/compras/`, APIs em `src/app/api/compras/`, componentes em `src/components/compras/`,
regras em `src/lib/compras/`, scripts em `scripts/compras/`, documentação em `docs/compras/`.
Tabelas novas com prefixo `cp_` e RLS por `papel_compras_atual()`.

## Fonte de dados: ERP SIG2000 (04/12/2026)

Acesso pronto em `src/lib/comum/sig2000.ts` (`sessaoSig()` → `consultar(rota, filtros)`), já usado no PDF das
Devoluções do Agendamento. Só leitura, **só a empresa 1** e o almoxarifado **AMC**.

- **Hoje:** pelo servidor MCP do SIG2000 (`SIG2000_MCP_URL` no `.env.local` e na Vercel). É um improviso, com a chave ligada ao login de um usuário do SIG. Testado de fora do Brasil: sem bloqueio por país, então a coleta pode rodar na Vercel.
- **Depois:** a API REST do IntegradorERP, já pedida ao SIG2000. Quando chegar, só `sig2000.ts` muda.

| Necessidade | Rota (nome no MCP) | Observação |
|---|---|---|
| Estoque | `produtos_estoques` | saldo físico do dia, por almoxarifado; sem histórico (guardar foto diária em `cp_`) |
| Custos e cadastro | `produtos_consultar` | custo unitário e médio de hoje, última compra |
| Pedidos pendentes por item | `compras_pedidos_de_compras_historico` | pedido, entregue, saldo, previsão; só os últimos 180 dias |
| Pedidos (financeiro) | `compras_pedidos_de_compras` | parcelas, cobrança, prazo, vencimento |
| Notas de entrada e itens | `produtos_notas_entrada`, `produtos_notas_entrada_itens` | acha pela chave da NF-e; o item tem o mesmo número do XML |
| Fornecedores | `compras_fornecedores` | código, razão social, CNPJ |

Limites conhecidos: prazo e cobrança vêm só em código ("018", "BLT"), e não há o fator de conversão entre a unidade
de compra e a de estoque.

## Coleta diária (04/12/2026)

Robô `npm run compras` ([scripts/compras/coletar-sig.ts](../../scripts/compras/coletar-sig.ts) →
[src/lib/compras/coleta.ts](../../src/lib/compras/coleta.ts)), no GitHub Actions às **06:30 e 19:00, de segunda a
sábado** ([compras-sig.yml](../../.github/workflows/compras-sig.yml)). Leva cerca de 40 s. Cada execução fica
registrada em `cp_coletas` (início, fim, contagens, erro).

| Passo | Rota | Tabela | Volume (04/12/2026) |
|---|---|---|---|
| Grupos | `produtos_grupos` | `cp_grupos` | 213 |
| Cadastro, 1 consulta por grupo (sem filtro a rota só traz o último mês) | `produtos_consultar` | `cp_produtos` (custo, custo médio, última entrada) | 5.991 |
| Estoque do dia (AMC) | `produtos_estoques` | `cp_estoque` + fornecedor e unidade em `cp_produtos` | 1.847 |
| Fornecedores | `compras_fornecedores` | `cp_fornecedores` | 2.706 |
| Pedidos em aberto (saldo > 0; saldo já na unidade de estoque) | `compras_pedidos_de_compras_historico` | `cp_pendentes` (só o retrato atual) | 1.100 |
| Vendas dos últimos 7 dias, um dia por consulta (pega nota lançada com atraso ou cancelada) | `vendas_produtos` | `cp_vendas_dia` → `cp_vendas_semana` e `cp_vendas_mes` | ~900 produtos/dia |
| Feriados | `feriados` | `cp_feriados` | 15 |

- **Chave do produto:** o código reduzido do SIG (ex.: 001451-6). Estoque e pedidos vêm por grupo/subgrupo/produto e são ligados ao reduzido pelo cadastro.
- **Empresa 1:** as rotas de vendas já devolvem só a empresa 1 (conferido: soma igual à do gerencial, que traz a empresa); as outras são filtradas por `EMP_COD`.
- **Estoque do dia:** a segunda coleta do dia substitui o retrato; fica guardado o estoque de fim do dia.
- **Compactação** (`cp_compactar`, no fim de cada coleta): com mais de 60 dias, o estoque guarda só o último dia de cada semana e de cada mês, e as vendas por dia são apagadas (semana e mês já têm os totais, recalculados por `cp_recalcular_vendas`).
- **Carga inicial** (uma vez): `npm run compras -- --carga-inicial=2026-06-01`, ou pelo GitHub (Actions → SIG2000 do Compras → Run workflow, campo "carga inicial"). Carrega as vendas mês a mês desde a data (cerca de 2,5 s por dia), para a média e a venda atípica terem 7 meses desde o primeiro dia.
- **Limite:** pedidos com mais de 180 dias não aparecem (limite da rota).

## Cadastro da planilha (07/12/2026)

Arquivo do setor: "MODELO RELATORIO" (Excel, aba **matriz**). Colunas usadas, achadas pelo nome do cabeçalho:

| Coluna da planilha | Campo em `cp_cadastro` |
|---|---|
| Código Reduzido | `codigo` (liga com `cp_produtos`) |
| Código Compras | `codigo_compras`: é o grupo IQS (itens com o mesmo código contam como um) |
| Comprador & Prazo de movimentação ("Ana / 25 dias") | `comprador`, `prazo_dias` e o texto original em `comprador_texto` |
| Observação | `observacao` (VENDA CASADA e NOVO saem daqui) |
| Fornecedor, Família | `fornecedor`, `familia` |
| Filial | `marcacao` |

As colunas de venda e custo da planilha são ignoradas: esses números vêm do SIG2000.

## A definir

- **Fator de conversão de kit:** a planilha atual não traz; os kits contam pela unidade do SIG.
- **Tela Pedido de Compra / Programação** (segundo artefato) e **sugestão de venda** (`gerencial_vendas`).
- Troca do MCP pela API REST do SIG2000 quando chegar (só `src/lib/comum/sig2000.ts`).
