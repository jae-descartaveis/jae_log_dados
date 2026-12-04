# Compras: estrutura do módulo

Criado em 04/12/2026 como terceiro sistema do portal (ao lado de Monitoramento e Agendamento).

## O que já existe

| Item | Onde |
|---|---|
| Capa na tela Sistemas | `public/sistemas/compras.webp` |
| Acesso por usuário (Leitor, Operador, Administrador ou sem acesso) | coluna `perfis.papel_compras` e função `papel_compras_atual()` (migração 0034); definido na tela Usuários |
| Usuário logado no Compras | `usuarioCompras()` em `src/lib/supabase/servidor.ts` |
| Tela inicial (`/compras`) | `src/app/(compras)/compras/page.tsx` |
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

## A definir

Telas e fluxos do módulo (a estruturar com o usuário). Planilha "ACOMPANHAMENTO GERAL – COMPRAS": aguardando acesso
(compartilhar com a conta de serviço e pôr `GOOGLE_PLANILHA_COMPRAS_ID` no `.env.local` e na Vercel).
