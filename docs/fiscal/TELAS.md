# Fiscal: telas e regras

Quinto sistema do portal, criado em 10/12/2026. Junta num só lugar as tarefas do fiscal que ficavam no Agendamento:
avaliar e liberar as **Devoluções** e marcar, gerar e assinar o **Relatório de movimentação**.

As tabelas continuam as do Agendamento (`ag_devolucoes`, `ag_nfe`, `ag_relatorios_movimentacao`...). O Fiscal lê
essas tabelas pelas políticas `leitura_fiscal` (migração 0049), e as APIs são as mesmas do Agendamento
(`/api/agendamento/devolucoes`, `/api/agendamento/movimentacao`...), que aceitam quem tem um dos dois sistemas.

## Acesso

| Papel no Fiscal | O que faz |
|---|---|
| Leitor | Vê as devoluções e os relatórios |
| Operador | Também marca Avaliado e Liberado nas devoluções e assina o Relatório de movimentação |
| Administrador | O mesmo que o operador |

- Coluna `perfis.papel_fiscal`, definida na tela Usuários.
- Na migração 0049, quem administra usuários virou administrador do Fiscal, e quem era "Operador + Fiscal" no Agendamento virou operador do Fiscal.
- Quem pode marcar e assinar segue `ehFiscal()` ([servidor.ts](../../src/lib/supabase/servidor.ts)): operador ou administrador do Fiscal. Também valem, como antes, o administrador do Agendamento e o Operador + Fiscal.

## Devoluções (`/fiscal/devolucoes`)

- **Em cima, "Aguardando liberação":** todas as devoluções ainda não liberadas, sem filtro de data. A que espera há mais tempo fica em cima.
- **Embaixo, "Liberadas":** as liberadas no período escolhido.
- **Ordem das marcas:** primeiro Avaliado, depois Liberado (só libera o que foi avaliado).
  - Marcar Liberado faz a devolução **descer** para a lista de baixo e avisa os operadores do Agendamento pelo sino.
  - Tirar o Liberado devolve a devolução para a lista de cima.
- **O que fica no Agendamento:** registrar a devolução (pelo Recebimento) e apagar. No Fiscal não se registra nem se apaga.
- **No Agendamento** (`/agendamento/devolucoes`), a tela tem as mesmas duas tabelas ("Enviadas, aguardando liberação" e "Liberadas"). As marcas só aparecem ali; quem marca é o Fiscal. O PDF é pego lá depois de liberado.

## Notificações

O sino é separado por sistema (coluna `ag_notificacoes.sistema`).

| Quando | Quem é avisado |
|---|---|
| Uma devolução é registrada | Operadores e administradores do Fiscal (sino do Fiscal), menos quem registrou |
| Uma devolução é liberada | Operadores do Agendamento (sino do Agendamento), menos quem liberou |

## Relatório de movimentação (`/fiscal/movimentacao`)

- A tela completa do relatório mudou do Agendamento para cá: notas do dia, marcar as conferidas, gerar e assinar (`/fiscal/movimentacao/gerar`). O histórico fica em `/fiscal/movimentacao/historico`.
- A situação das cargas (recebida ou não) vem junto com as NF-e, pela API. A tela não depende da agenda carregada do Agendamento e relê as notas a cada 2 minutos no horário de atualização.
- **No Agendamento**, `/agendamento/movimentacao` virou só o histórico, para consulta: não gera, não assina e não apaga. Os endereços antigos `/agendamento/movimentacao/gerar` e `/historico` redirecionam.

### Dias aguardando relatório

O histórico (nos dois sistemas) mostra em amarelo, acima dos relatórios, os dias do período **até ontem** que tiveram
nota recebida e ainda não têm nenhum relatório assinado. Exemplo: no dia 10, o dia 9 aparece como "Aguardando
relatório" até alguém assinar o relatório dele.

- Dia sem carga recebida não aparece.
- No Fiscal, o botão **Abrir o dia** leva ao relatório daquele dia.
- Não há notificação para esses dias.

## Cadastro de cliente (`/fiscal/clientes`, 17/12/2026)

Logo depois da solicitação da vendedora no Cadastro de Clientes, a ficha cai aqui (e no sino do Fiscal). O Fiscal responde dois campos do SIG, **Pessoa** (Jurídica, Física, CEI, Jurídica não contribuinte) e **Tipo de contribuinte** (aba Ficha Financeira), e clica em **Liberar**: a solicitação segue para o setor de cadastro. A lista mostra as que esperam e as liberadas nos últimos 60 dias. Libera quem é administrador ou operador do Fiscal (mesma regra das devoluções); leitor só consulta. Regras em [docs/clientes/ESPECIFICACAO.md §2a](../clientes/ESPECIFICACAO.md). Banco: `cli_fiscal_solicitacoes()` e `cli_fiscal_liberar()` (migração 0078).

## Arquivos

| O quê | Onde |
|---|---|
| Telas | [src/app/(fiscal)/fiscal/](../../src/app/(fiscal)/fiscal/) |
| Componentes (os mesmos do Agendamento, com `modo`/`base`) | [components/agendamento/devolucoes/Devolucoes.tsx](../../src/components/agendamento/devolucoes/Devolucoes.tsx) · [components/agendamento/movimentacao/](../../src/components/agendamento/movimentacao/) |
| Dias aguardando relatório | `diasAguardando` em [lib/agendamento/movimentacaoBanco.ts](../../src/lib/agendamento/movimentacaoBanco.ts) |
| Avisos | [lib/agendamento/notificacoesBanco.ts](../../src/lib/agendamento/notificacoesBanco.ts) |
| Acesso, leitura e sino | [supabase/migrations/0049_fiscal.sql](../../supabase/migrations/0049_fiscal.sql) |
| Capa da tela Sistemas | [public/sistemas/fiscal.webp](../../public/sistemas/fiscal.webp) |
