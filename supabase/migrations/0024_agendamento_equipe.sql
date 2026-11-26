-- Agendamento, 26/11/2026: equipe de conferência no Recebimento.
--
-- 1) Conferentes com o usuário de cada um no WMS (ex.: "Jorge Henrique" = jorge.henrique), editáveis nos
--    Parâmetros. Passam a ser a lista de conferentes do sistema (antes em ag_cadastros, tipo 'conferente').
create table ag_conferentes (
  nome        text primary key,
  usuario_wms text not null default '',
  ativo       boolean not null default true
);

insert into ag_conferentes (nome, usuario_wms) values
  ('Cicero', 'cicero'),
  ('Jorge Henrique', 'jorge.henrique'),
  ('Hallace', 'hallace'),
  ('Fellipe', 'fellipe'),
  ('Silas', 'silas'),
  ('Wanderson', 'wanderson'),
  ('Luis Claudio', 'luis.claudio');

-- Conferentes antigos (do sistema anterior) ficam guardados, inativos: não aparecem na equipe nem nas listas.
insert into ag_conferentes (nome, ativo)
select valor, false from ag_cadastros where tipo = 'conferente'
on conflict (nome) do nothing;

-- 2) Situação de cada conferente no dia. Sem linha = livre.
--    conferindo: alocado num recebimento (à mão ou pelo WMS, que mostra quem está com a conferência iniciada);
--    ocupado: em outra demanda, fica assim até alguém mudar (o WMS não mexe);
--    faltou: ausente no dia (o WMS não mexe).
create table ag_equipe_dia (
  dia             date not null,
  conferente      text not null references ag_conferentes(nome) on update cascade on delete cascade,
  status          text not null default 'livre' check (status in ('livre', 'conferindo', 'ocupado', 'faltou')),
  agendamento_id  bigint references ag_agendamentos(id) on delete set null,
  fornecedor      text not null default '',
  nf              text not null default '',
  origem          text not null default 'manual' check (origem in ('manual', 'wms')),
  atualizado_em   timestamptz not null default now(),
  primary key (dia, conferente)
);

alter table ag_conferentes enable row level security;
alter table ag_equipe_dia enable row level security;
create policy leitura on ag_conferentes for select using (papel_agendamento_atual() is not null);
create policy leitura on ag_equipe_dia for select using (papel_agendamento_atual() is not null);
-- Lista de conferentes: só admin (Parâmetros). Situação do dia: operador e admin.
create policy escrita on ag_conferentes for all using (papel_agendamento_atual() = 'admin') with check (papel_agendamento_atual() = 'admin');
create policy escrita on ag_equipe_dia for all using (papel_agendamento_atual() in ('admin', 'operador')) with check (papel_agendamento_atual() in ('admin', 'operador'));
