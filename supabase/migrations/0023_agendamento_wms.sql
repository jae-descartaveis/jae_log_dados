-- Agendamento, 26/11/2026: integração com o WMS Nexus (API do Protheus, só leitura).
--
-- 1) Contagem POR NF: o WMS tem uma conferência por nota fiscal. Início = horário do primeiro produto
--    lançado; fim = horário do último, quando todos foram lançados ou a conferência foi salva (até parcial).
--    No recebimento (carro), hora_inicio_contagem / hora_fim_contagem passam a ser o primeiro início e o
--    último fim das NFs, gravados pela mesma sincronização.
alter table ag_notas
  add column hora_inicio_contagem text not null default '',
  add column hora_fim_contagem    text not null default '',
  add column wms_em               timestamptz;  -- última vez que o WMS atualizou esta nota

-- 2) Controle da sincronização (uma linha por dia consultado): evita consultar o WMS mais de uma vez por
--    minuto quando várias telas estão abertas e guarda o último resultado para mostrar na tela.
create table ag_wms_sincronizacao (
  dia          date primary key,
  executado_em timestamptz not null default now(),
  ok           boolean not null default true,
  nfs_wms      int not null default 0,   -- NFs com conferência no WMS no dia
  nfs_casadas  int not null default 0,   -- dessas, quantas acharam nota no agendamento do dia
  erro         text
);
alter table ag_wms_sincronizacao enable row level security;
create policy leitura on ag_wms_sincronizacao for select using (papel_agendamento_atual() is not null);
-- Gravação só pelo servidor (chave secreta): sem política de escrita para usuários.

-- 3) Token do WMS reaproveitado entre execuções (vale 1 hora). Sem nenhuma política: só a chave secreta lê.
create table ag_wms_token (
  id         int primary key default 1 check (id = 1),
  token      text not null,
  expira_em  timestamptz not null
);
alter table ag_wms_token enable row level security;
