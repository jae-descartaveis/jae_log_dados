-- Usuários (16/12/2026): setor de origem da conta, escolhido na tela Usuários. Só informativo (não dá nem tira acesso).
alter table perfis add column if not exists setor text;
alter table perfis drop constraint if exists perfis_setor_valido;
alter table perfis add constraint perfis_setor_valido
  check (setor is null or setor in ('logistica', 'comercial', 'compras', 'fiscal', 'financeiro', 'admin'));
