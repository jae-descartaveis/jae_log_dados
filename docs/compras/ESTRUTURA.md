# Compras: estrutura do módulo

Criado em 04/12/2026 como terceiro sistema do portal (ao lado de Monitoramento e Agendamento).

## O que já existe

| Item | Onde |
|---|---|
| Capa na tela Sistemas | `public/sistemas/compras.webp` |
| Acesso por usuário (Leitor, Operador, Administrador ou sem acesso) | coluna `perfis.papel_compras` e função `papel_compras_atual()` (migração 0034); definido na tela Usuários |
| Usuário logado no Compras | `usuarioCompras()` em `src/lib/supabase/servidor.ts` |
| Tela inicial (`/compras`): por ora a **estrutura visual com dados ilustrativos** (04/12/2026), nas 4 abas do artefato (Visão geral, Famílias, Ações de compra, Excesso e encalhados), com filtro por comprador e as cores originais dos gráficos. Os dados de exemplo saem de `src/lib/compras/exemplo.ts` (inventados, semente fixa); quando os cálculos entrarem, esse arquivo sai | `src/app/(compras)/compras/page.tsx` · `src/components/compras/PainelCompras.tsx` |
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

## A definir

- **Cadastro da planilha** "ACOMPANHAMENTO GERAL – COMPRAS" (comprador, família, IQS, curva ABC, venda casada, NOVO, fator de conversão de kit): o setor usa um **arquivo Excel**, não Google Sheets. Vai entrar pelo fluxo de importação (porta única), em tabela `cp_`.
- **Cálculos e telas:** dependem do cadastro (os números agrupam pelo código IQS). Regras levantadas do artefato atual em [REGRAS.md](REGRAS.md).
