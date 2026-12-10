-- Agendamento, 10/12/2026: botão "Buscar agora" nos itens da NF-e.
-- A API de NF-e só aceita conexões do Brasil e o servidor do site não a alcança; por isso o botão só registra
-- um pedido aqui, e o robô do computador da empresa (tarefa "JAE - NF-e pedidos da tela", a cada 2 minutos em
-- horário comercial) atende: lista as notas dos dias antes da data agendada e baixa o XML daquela NF.
-- Regras em src/lib/agendamento/nfe.ts (atenderPedidosNfe).

create table ag_nfe_pedidos (
  id            bigserial primary key,
  pedido_em     timestamptz not null default now(),
  pedido_por    text,                    -- nome de quem clicou
  nf            text not null,           -- como está no agendamento
  fornecedor    text not null,
  data_agenda   date not null,
  situacao      text not null default 'pendente' check (situacao in ('pendente', 'rodando', 'feito', 'erro')),
  iniciado_em   timestamptz,
  concluido_em  timestamptz,
  resultado     text                     -- resumo para a tela (achou / não achou / erro)
);
create index ag_nfe_pedidos_abertos on ag_nfe_pedidos (pedido_em) where situacao in ('pendente', 'rodando');

alter table ag_nfe_pedidos enable row level security;
create policy leitura on ag_nfe_pedidos for select using (papel_agendamento_atual() is not null);
-- Gravação só pelo servidor (chave secreta): sem política de escrita para usuários.
