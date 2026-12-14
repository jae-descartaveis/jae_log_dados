-- Cadastro de Clientes (14/12/2026): Arquivo de cadastros e regra de guarda.
-- Pedido: um banco para guardar documentos e informações e fazer consultas, com acesso só de quem aprova (perfil
-- Cadastro) e dos administradores do portal; sem guardar para sempre.
--
-- REGRA DE GUARDA (decisão do usuário, 14/12): vale para o NOSSO sistema; o cadastro de verdade fica no SIG. Antes do
-- portal nada disso era guardado.
--   * 90 dias depois da conclusão (recusada: data da decisão; cadastrada no SIG: data da entrada no SIG) a
--     solicitação é COMPILADA: os arquivos saem do Storage e os detalhes (histórico, situação de cada documento,
--     documentos incluídos, avisos) viram um resumo em texto. Ficam os dados do cliente, a decisão (limite,
--     condição, motivo, código no SIG), o parecer e o resumo.
--   * Solicitação nova do mesmo CNPJ/CPF (ex.: a futura atualização de cadastro) que for concluída SUBSTITUI a
--     anterior: a anterior é apagada inteira e a nova conta os seus 90 dias. Uma recusada não substitui uma
--     cadastrada no SIG (o cliente continua com o cadastro antigo).
--   * Em andamento: nada muda.
--   * Limpeza técnica: arquivo enviado e nunca registrado (envio que caiu no meio) sai em 2 dias; aviso de e-mail já
--     enviado sai em 90 dias.
-- O prazo fica AQUI (mudar = migração nova), não numa tela.
-- Quem executa é a rotina diária do servidor (api/clientes/descarte, com a chave secreta): apaga o arquivo no
-- Storage e só depois o registro dele; anota em cli_descartes número, tipo, etapa, código SIG e quantidades, sem
-- CNPJ/CPF nem nome.
--
-- ACESSO: o Arquivo e os documentos/parecer de solicitação CONCLUÍDA ficam só com Cadastro e administradores. A
-- Consulta continua acompanhando o que está em andamento (documentos e parecer inclusos) e os números do painel; o
-- vendedor continua vendo só as próprias, sem abrir arquivos.

-- ---------- Colunas ----------

alter table public.cli_solicitacoes
  add column compilada_em timestamptz,
  add column resumo text not null default '';

-- Registro do que a rotina fez. Sem dado pessoal.
create table public.cli_descartes (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  o_que text not null check (o_que in ('compilada', 'substituida', 'orfaos')),
  numero int,
  tipo public.cli_tipo,
  etapa public.cli_etapa,
  codigo_sig text not null default '',
  concluida_em timestamptz,
  qtd_arquivos int not null default 0,
  bytes bigint not null default 0
);
create index cli_descartes_em on public.cli_descartes (em desc);
create index cli_solicitacoes_doc on public.cli_solicitacoes (doc);

-- ---------- Regra ----------

-- Quem entra no Arquivo: perfil Cadastro (papel_clientes admin) ou administrador do portal, ativos.
create function public.cli_pode_arquivo() returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.perfis p where p.id = auth.uid() and p.ativo and (p.papel_clientes = 'admin' or p.administrador))
$$;

create function public.cli_concluida(e public.cli_etapa) returns boolean
  language sql immutable
as $$ select e in ('recusada', 'cadastrada_sig') $$;

-- Data de conclusão e data em que a solicitação é compilada. null = em andamento.
create function public.cli_guarda(s public.cli_solicitacoes, out concluida_em timestamptz, out compilar_em timestamptz)
  language sql stable
as $$
  select c, c + interval '90 days'
  from (select case s.etapa
                 when 'recusada' then coalesce(s.decidida_em, s.atualizada_em)
                 when 'cadastrada_sig' then coalesce(s.cadastrada_em, s.atualizada_em)
               end as c) x
$$;

-- Solicitação mais nova, concluída, do mesmo CNPJ/CPF que substitui esta (null = não foi substituída).
create function public.cli_substituida_por(s public.cli_solicitacoes) returns int
  language sql stable security definer set search_path = public
as $$
  select min(n.numero) from public.cli_solicitacoes n
  where n.doc = s.doc and n.numero > s.numero and public.cli_concluida(s.etapa) and public.cli_concluida(n.etapa)
    and (n.etapa = 'cadastrada_sig' or s.etapa = 'recusada')
$$;

-- Caminho no bucket (<id>/<arquivo>) de solicitação ainda em andamento (usado na política do Storage).
create function public.cli_caminho_em_andamento(p_nome text) returns boolean
  language sql stable security definer set search_path = public
as $$
  select case when split_part(p_nome, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    exists (select 1 from public.cli_solicitacoes s where s.id = split_part(p_nome, '/', 1)::uuid and not public.cli_concluida(s.etapa))
  else false end
$$;

-- ---------- Acesso ----------

-- Administrador do portal sem papel no módulo também enxerga tudo (só leitura: as ações pedem o perfil).
create or replace function public.cli_pode_ver(p_solicitacao uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.cli_solicitacoes s
    where s.id = p_solicitacao
      and (public.cli_meu_perfil() in ('cadastro', 'consulta')
           or (public.cli_meu_perfil() = 'vendedor' and s.vendedor_id = auth.uid())
           or public.cli_pode_arquivo())
  )
$$;

drop policy cli_solicitacoes_ler on public.cli_solicitacoes;
create policy cli_solicitacoes_ler on public.cli_solicitacoes for select to authenticated
  using (public.cli_meu_perfil() in ('cadastro', 'consulta')
         or (public.cli_meu_perfil() = 'vendedor' and vendedor_id = auth.uid())
         or public.cli_pode_arquivo());

-- Parecer de concluída: só Cadastro e administradores.
drop policy cli_pareceres_ler on public.cli_pareceres;
create policy cli_pareceres_ler on public.cli_pareceres for select to authenticated
  using (public.cli_pode_arquivo()
         or (public.cli_meu_perfil() = 'consulta'
             and exists (select 1 from public.cli_solicitacoes s where s.id = solicitacao_id and not public.cli_concluida(s.etapa))));

-- Abrir arquivo: Cadastro e administradores sempre; Consulta só de solicitação em andamento; quem enviou, só o
-- próprio arquivo ainda não registrado (como na 0054, para poder apagar envio que falhou).
drop policy cli_documentos_ler on storage.objects;
create policy cli_documentos_ler on storage.objects for select to authenticated
  using (bucket_id = 'clientes-documentos'
         and (public.cli_pode_arquivo()
              or (public.cli_meu_perfil() = 'consulta' and public.cli_caminho_em_andamento(name))
              or (owner_id = auth.uid()::text
                  and not exists (select 1 from public.cli_arquivos a where a.caminho = storage.objects.name))));

alter table public.cli_descartes enable row level security;
create policy cli_descartes_ler on public.cli_descartes for select to authenticated using (public.cli_pode_arquivo());
revoke all on public.cli_descartes from anon, authenticated, public;
grant select on public.cli_descartes to authenticated;

-- ---------- Arquivo: lista para consulta ----------

-- Todas as solicitações com o que o Arquivo mostra. Só Cadastro e administradores.
create function public.cli_arquivo()
returns table (id uuid, numero int, tipo public.cli_tipo, doc text, razao text, fantasia text, cidade text, uf text,
  etapa public.cli_etapa, vendedor text, criada_em timestamptz, concluida_em timestamptz, codigo_sig text,
  limite_aprovado numeric, motivo_recusa text, qtd_arquivos int, bytes bigint, compilar_em timestamptz,
  compilada_em timestamptz, substituida_por int)
  language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.cli_pode_arquivo() then
    raise exception 'O Arquivo é só do setor de cadastro e dos administradores.' using errcode = '42501';
  end if;
  return query
  select s.id, s.numero, s.tipo, s.doc, s.razao, s.fantasia, s.cidade, s.uf, s.etapa, coalesce(pv.nome, ''),
    s.criada_em, g.concluida_em, s.codigo_sig, s.limite_aprovado, s.motivo_recusa,
    coalesce(a.qtd, 0), coalesce(a.bytes, 0), g.compilar_em, s.compilada_em, public.cli_substituida_por(s)
  from public.cli_solicitacoes s
  cross join lateral public.cli_guarda(s) g
  left join (select solicitacao_id, count(*)::int qtd, sum(tamanho)::bigint bytes from public.cli_arquivos group by 1) a on a.solicitacao_id = s.id
  left join public.perfis pv on pv.id = s.vendedor_id
  order by s.numero desc;
end $$;

-- ---------- Rotina diária (só o servidor, com a chave secreta) ----------

-- O que fazer hoje: 'substituida' (apagar inteira) ou 'compilar', com os caminhos a apagar no Storage.
create function public._cli_descarte_vencido(p_limite int default 300)
returns table (o_que text, solicitacao_id uuid, numero int, caminhos text[])
  language sql stable security definer set search_path = public
as $$
  select x.o_que, x.id, x.numero,
    coalesce((select array_agg(a.caminho order by a.caminho) from public.cli_arquivos a where a.solicitacao_id = x.id), '{}')
  from (
    (select 'substituida'::text o_que, s.id, s.numero from public.cli_solicitacoes s
     where public.cli_substituida_por(s) is not null order by s.numero limit p_limite)
    union all
    (select 'compilar', s.id, s.numero from public.cli_solicitacoes s cross join lateral public.cli_guarda(s) g
     where g.compilar_em <= now() and s.compilada_em is null and public.cli_substituida_por(s) is null
     order by g.compilar_em limit p_limite)
  ) x
$$;

-- Texto do resumo: abertura, documentos recebidos, linha do tempo e decisão.
create function public._cli_resumo(s public.cli_solicitacoes) returns text
  language sql stable security definer set search_path = public
as $$
  select left(concat_ws(E'\n',
    'Aberta em ' || to_char(s.criada_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ' por ' || coalesce((select nome from public.perfis where id = s.vendedor_id), 'vendedor') || '.',
    (select 'Documentos recebidos: ' || string_agg(d, ', ' order by d) || '.' from (select distinct documento d from public.cli_arquivos where solicitacao_id = s.id) x),
    (select string_agg(to_char(h.em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') || ' · ' || h.autor_nome || ' · ' || h.evento
                         || case when h.detalhe <> '' then ': ' || left(h.detalhe, 300) else '' end, E'\n' order by h.em, h.id)
     from public.cli_historico h where h.solicitacao_id = s.id)), 12000)
$$;

-- Depois de apagar no Storage: tira o registro dos arquivos que SAÍRAM de fato. Se não sobrou nenhum, compila:
-- grava o resumo e apaga os detalhes. Confere de novo a regra. Devolve quantos arquivos tirou.
create function public._cli_compilar(p_id uuid, p_caminhos text[]) returns int
  language plpgsql security definer set search_path = public
as $$
declare
  s public.cli_solicitacoes;
  g record;
  v_resumo text;
  n int := 0;
  b bigint := 0;
begin
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found or s.compilada_em is not null then return 0; end if;
  select * into g from public.cli_guarda(s);
  if g.compilar_em is null or g.compilar_em > now() then
    raise exception 'CAD-% ainda não completou 90 dias de concluída.', s.numero;
  end if;
  v_resumo := public._cli_resumo(s);  -- antes de apagar: usa a lista de documentos e o histórico
  with d as (delete from public.cli_arquivos where solicitacao_id = p_id and caminho = any (coalesce(p_caminhos, '{}')) returning tamanho)
  select count(*), coalesce(sum(tamanho), 0) into n, b from d;
  if exists (select 1 from public.cli_arquivos where solicitacao_id = p_id) then return n; end if;
  delete from public.cli_historico where solicitacao_id = p_id;
  delete from public.cli_solicitacao_documentos where solicitacao_id = p_id;
  delete from public.cli_documentos_adicionais where solicitacao_id = p_id;
  delete from public.cli_avisos where solicitacao_id = p_id;
  update public.cli_solicitacoes set compilada_em = now(), resumo = v_resumo where id = p_id;
  insert into public.cli_descartes (o_que, numero, tipo, etapa, codigo_sig, concluida_em, qtd_arquivos, bytes)
  values ('compilada', s.numero, s.tipo, s.etapa, s.codigo_sig, g.concluida_em, n, b);
  return n;
end $$;

-- Apaga inteira a solicitação substituída por uma mais nova do mesmo CNPJ/CPF. Os arquivos já devem ter saído do
-- Storage: tira o registro dos que saíram; com arquivo sobrando, não apaga.
create function public._cli_apagar_substituida(p_id uuid, p_caminhos text[]) returns boolean
  language plpgsql security definer set search_path = public
as $$
declare
  s public.cli_solicitacoes;
  g record;
  n int := 0;
  b bigint := 0;
begin
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found or public.cli_substituida_por(s) is null then return false; end if;
  with d as (delete from public.cli_arquivos where solicitacao_id = p_id and caminho = any (coalesce(p_caminhos, '{}')) returning tamanho)
  select count(*), coalesce(sum(tamanho), 0) into n, b from d;
  if exists (select 1 from public.cli_arquivos where solicitacao_id = p_id) then return false; end if;
  select * into g from public.cli_guarda(s);
  insert into public.cli_descartes (o_que, numero, tipo, etapa, codigo_sig, concluida_em, qtd_arquivos, bytes)
  values ('substituida', s.numero, s.tipo, s.etapa, s.codigo_sig, g.concluida_em, n, b);
  delete from public.cli_solicitacoes where id = p_id;
  return true;
end $$;

-- Arquivos no bucket sem registro há mais de 2 dias (envio que caiu no meio).
create function public._cli_orfaos(p_limite int default 500) returns table (caminho text)
  language sql stable security definer set search_path = public, storage
as $$
  select o.name from storage.objects o
  where o.bucket_id = 'clientes-documentos' and o.created_at < now() - interval '2 days'
    and not exists (select 1 from public.cli_arquivos a where a.caminho = o.name)
  order by o.created_at limit p_limite
$$;

create function public._cli_anotar_orfaos(p_qtd int) returns void
  language sql security definer set search_path = public
as $$ insert into public.cli_descartes (o_que, qtd_arquivos) select 'orfaos', p_qtd where p_qtd > 0 $$;

-- Avisos de e-mail já enviados há mais de 90 dias.
create function public._cli_limpar_avisos() returns int
  language plpgsql security definer set search_path = public
as $$
declare n int;
begin
  delete from public.cli_avisos where enviado_em < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;

-- Mesma regra de permissão da 0054: cli_* para o usuário logado, _cli_* só para o servidor.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as assinatura, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'cli\_%' or p.proname like '\_cli\_%') loop
    execute format('revoke all on function %s from anon, public', f.assinatura);
    if f.proname like '\_cli\_%' then
      execute format('revoke all on function %s from authenticated', f.assinatura);
    else
      execute format('grant execute on function %s to authenticated', f.assinatura);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._cli_descarte_vencido(int), public._cli_compilar(uuid, text[]),
      public._cli_apagar_substituida(uuid, text[]), public._cli_orfaos(int), public._cli_anotar_orfaos(int),
      public._cli_limpar_avisos(), public._cli_marcar_cadastrado_auto(uuid, text) to service_role';
  end if;
end $$;
