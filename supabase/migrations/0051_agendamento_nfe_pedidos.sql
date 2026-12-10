-- Agendamento, 10/12/2026: botões que pedem a busca na contabilidade (API de NF-e) na hora.
--   tipo 'geral': botão "Buscar notas na contabilidade" (Agenda e Recebimento): a mesma sincronização dos
--                 horários fixos (últimos 5 dias, cabeçalhos de todas as notas + XML das agendadas).
--   tipo 'nf':    botão "Buscar agora" nos itens de uma NF: lista os dias antes da data agendada e baixa só ela.
-- A API só aceita conexões do Brasil e o servidor do site não a alcança; por isso os botões só registram o
-- pedido aqui, e o robô do computador da empresa (tarefa "JAE - NF-e pedidos da tela", a cada 2 minutos em
-- horário comercial) atende. Regras em src/lib/agendamento/nfe.ts (atenderPedidosNfe).

create table ag_nfe_pedidos (
  id            bigserial primary key,
  tipo          text not null default 'nf' check (tipo in ('nf', 'geral')),
  pedido_em     timestamptz not null default now(),
  pedido_por    text,                    -- nome de quem clicou
  nf            text,                    -- tipo 'nf': como está no agendamento
  fornecedor    text,
  data_agenda   date,
  situacao      text not null default 'pendente' check (situacao in ('pendente', 'rodando', 'feito', 'erro')),
  iniciado_em   timestamptz,
  concluido_em  timestamptz,
  resultado     text,                    -- resumo para a tela
  check (tipo = 'geral' or (nf is not null and fornecedor is not null and data_agenda is not null))
);
create index ag_nfe_pedidos_abertos on ag_nfe_pedidos (pedido_em) where situacao in ('pendente', 'rodando');

alter table ag_nfe_pedidos enable row level security;
create policy leitura on ag_nfe_pedidos for select using (papel_agendamento_atual() is not null);
-- Gravação só pelo servidor (chave secreta): sem política de escrita para usuários.
