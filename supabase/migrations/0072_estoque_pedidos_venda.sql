-- Estoque (15/12/2026): aba Pedido de venda, a listagem de pedidos em separação do WMS (tela Separação / Pedido Venda /
-- Listagem do Nexus, rota WMS_MOV_PEDVENDA) com o andamento da separação e a marca de papelaria.
--  - est_pv_leituras: cópia da última leitura do WMS, uma linha por dia de emissão (pedidos e itens em jsonb, como vêm
--    do WMS, já arrumados). A tela lê daqui; a cópia é renovada no WMS no máximo uma vez por minuto, e os pedidos só
--    são regravados quando mudaram. Cópias com mais de 60 dias são apagadas.
--  - est_pv_parametros (uma linha): grupos do SIG que contam como papelaria. Começa só com o 125 (PAPELARIA); marcas
--    como PILOT, BIC, PIMACO e CHAMEX têm grupo próprio e entram se o setor quiser.
-- Leitura para quem tem papel no Estoque; gravação só pelo servidor (chave secreta), depois de conferir o papel.

create table if not exists est_pv_leituras (
  dia           date primary key,
  lido_em       timestamptz not null default now(),
  alterado_em   timestamptz not null default now(),  -- quando os pedidos mudaram (a tela só baixa de novo se mudou)
  assinatura    text not null default '',            -- sha1 dos pedidos: sem mudança, só lido_em é gravado
  usuario_nome  text not null default '',
  pedidos       jsonb not null default '[]'
);

create table if not exists est_pv_parametros (
  id                int primary key default 1 check (id = 1),
  grupos_papelaria  int[] not null default '{125}',
  atualizado_em     timestamptz not null default now(),
  usuario_nome      text not null default ''
);
insert into est_pv_parametros (id) values (1) on conflict (id) do nothing;

alter table est_pv_leituras enable row level security;
alter table est_pv_parametros enable row level security;
drop policy if exists leitura on est_pv_leituras;
drop policy if exists leitura on est_pv_parametros;
create policy leitura on est_pv_leituras for select using (papel_estoque_atual() is not null);
create policy leitura on est_pv_parametros for select using (papel_estoque_atual() is not null);
