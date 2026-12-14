-- Cadastro de Clientes (14/12/2026): Arquivo de cadastros e regra de guarda (descarte).
-- Pedido: um banco para guardar documentos e informações e fazer consultas, com acesso só de quem aprova (perfil
-- Cadastro) e dos administradores do portal; sem guardar para sempre, com regra que mantenha o banco saudável.
--
-- REGRA DE GUARDA (prazos contados da conclusão da solicitação):
--   * Cadastrada no SIG: arquivos e registro por 5 anos depois da entrada no SIG (prazo para cobrar dívida
--     de documento, art. 206 §5º I do Código Civil). Depois disso o cliente segue só no SIG.
--   * Recusada: arquivos por 180 dias depois da decisão; o registro (dados, parecer, histórico) por 2 anos, para
--     consultar se o cliente pedir de novo.
--   * Em andamento: nada é descartado.
--   * Guardar: o cadastro (ou um administrador) suspende o descarte com motivo (ex.: cobrança na justiça) até liberar.
--   * 30 dias antes do prazo a solicitação aparece em "A descartar" no Arquivo.
--   * Limpeza técnica: arquivo enviado e nunca registrado (envio que caiu no meio) sai em 2 dias; aviso de e-mail já
--     enviado sai em 90 dias.
-- Os prazos ficam AQUI (mudar = migração nova), não numa tela: ninguém encurta por engano.
-- Quem descarta é a rotina diária do servidor (api/clientes/descarte, com a chave secreta): apaga o arquivo no
-- Storage e só depois o registro dele; e anota em cli_descartes número, tipo, etapa, código SIG e quantidades —
-- sem CNPJ/CPF nem nome (LGPD: o que foi descartado não volta pela porta dos fundos).
--
-- ACESSO: o Arquivo (lista, busca, guarda) e os documentos/parecer de solicitação CONCLUÍDA ficam só com Cadastro e
-- administradores. A Consulta continua acompanhando o que está em andamento (documentos e parecer inclusos) e os
-- números do painel; o vendedor continua vendo só as próprias, sem abrir arquivos.

-- ---------- Colunas ----------

alter table public.cli_solicitacoes
  add column guardar_motivo text not null default '',
  add column guardar_por uuid references auth.users (id),
  add column guardar_em timestamptz,
  add column arquivos_descartados_em timestamptz;

-- Registro do que a rotina descartou. Sem dado pessoal.
create table public.cli_descartes (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  o_que text not null check (o_que in ('arquivos', 'registro', 'orfaos')),
  numero int,
  tipo public.cli_tipo,
  etapa public.cli_etapa,
  codigo_sig text not null default '',
  concluida_em timestamptz,
  qtd_arquivos int not null default 0,
  bytes bigint not null default 0
);
create index cli_descartes_em on public.cli_descartes (em desc);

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

-- Data de conclusão e prazos da regra de guarda. null = em andamento (não descarta).
create function public.cli_guarda(s public.cli_solicitacoes, out concluida_em timestamptz, out arquivos_ate timestamptz, out registro_ate timestamptz)
  language sql stable
as $$
  select c,
    case s.etapa when 'recusada' then c + interval '180 days' when 'cadastrada_sig' then c + interval '5 years' end,
    case s.etapa when 'recusada' then c + interval '2 years' when 'cadastrada_sig' then c + interval '5 years' end
  from (select case s.etapa
                 when 'recusada' then coalesce(s.decidida_em, s.atualizada_em)
                 when 'cadastrada_sig' then coalesce(s.cadastrada_em, s.atualizada_em)
               end as c) x
$$;

-- Caminho no bucket (<id>/<arquivo>) de solicitação ainda em andamento.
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

-- Todas as solicitações com o que o Arquivo mostra (arquivos guardados e prazos). Só Cadastro e administradores.
create function public.cli_arquivo()
returns table (id uuid, numero int, tipo public.cli_tipo, doc text, razao text, fantasia text, cidade text, uf text,
  etapa public.cli_etapa, vendedor text, criada_em timestamptz, concluida_em timestamptz, codigo_sig text,
  limite_aprovado numeric, motivo_recusa text, qtd_arquivos int, bytes bigint, arquivos_descartados_em timestamptz,
  arquivos_ate timestamptz, registro_ate timestamptz, guardar_motivo text, guardar_por text, guardar_em timestamptz)
  language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.cli_pode_arquivo() then
    raise exception 'O Arquivo é só do setor de cadastro e dos administradores.' using errcode = '42501';
  end if;
  return query
  select s.id, s.numero, s.tipo, s.doc, s.razao, s.fantasia, s.cidade, s.uf, s.etapa, coalesce(pv.nome, ''),
    s.criada_em, g.concluida_em, s.codigo_sig, s.limite_aprovado, s.motivo_recusa,
    coalesce(a.qtd, 0), coalesce(a.bytes, 0), s.arquivos_descartados_em, g.arquivos_ate, g.registro_ate,
    s.guardar_motivo, coalesce(pg.nome, ''), s.guardar_em
  from public.cli_solicitacoes s
  cross join lateral public.cli_guarda(s) g
  left join (select solicitacao_id, count(*)::int qtd, sum(tamanho)::bigint bytes from public.cli_arquivos group by 1) a on a.solicitacao_id = s.id
  left join public.perfis pv on pv.id = s.vendedor_id
  left join public.perfis pg on pg.id = s.guardar_por
  order by s.numero desc;
end $$;

-- Guardar (suspende o descarte) e liberar. Motivo obrigatório; fica no histórico.
create function public.cli_guardar(p_id uuid, p_motivo text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  v_motivo text := public._cli_txt(p_motivo, 300);
  u public.cli_usuario;
  s public.cli_solicitacoes;
begin
  if not public.cli_pode_arquivo() then
    raise exception 'Só o setor de cadastro e os administradores guardam documentos.' using errcode = '42501';
  end if;
  if char_length(v_motivo) < 5 then raise exception 'Escreva o motivo para guardar (pelo menos 5 letras).'; end if;
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.' using errcode = 'P0002'; end if;
  update public.cli_solicitacoes set guardar_motivo = v_motivo, guardar_por = auth.uid(), guardar_em = now() where id = p_id;
  u := public.cli_eu();
  insert into public.cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe)
  select p_id, p.id, p.nome, coalesce(u.perfil, 'cadastro'), 'Guardada (descarte suspenso)', v_motivo from public.perfis p where p.id = auth.uid();
end $$;

create function public.cli_liberar_guarda(p_id uuid) returns void
  language plpgsql security definer set search_path = public
as $$
declare u public.cli_usuario;
begin
  if not public.cli_pode_arquivo() then
    raise exception 'Só o setor de cadastro e os administradores liberam a guarda.' using errcode = '42501';
  end if;
  update public.cli_solicitacoes set guardar_motivo = '', guardar_por = null, guardar_em = null where id = p_id and guardar_motivo <> '';
  if not found then raise exception 'Esta solicitação não está guardada.'; end if;
  u := public.cli_eu();
  insert into public.cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe)
  select p_id, p.id, p.nome, coalesce(u.perfil, 'cadastro'), 'Guarda liberada', 'Volta a valer a regra de descarte.' from public.perfis p where p.id = auth.uid();
end $$;

-- ---------- Rotina de descarte (só o servidor, com a chave secreta) ----------

-- O que vence hoje. o_que = 'arquivos' (com os caminhos a apagar no Storage) ou 'registro'.
create function public._cli_descarte_vencido(p_limite int default 300)
returns table (o_que text, solicitacao_id uuid, numero int, caminhos text[])
  language sql stable security definer set search_path = public
as $$
  (select 'arquivos', s.id, s.numero, coalesce((select array_agg(a.caminho order by a.caminho) from public.cli_arquivos a where a.solicitacao_id = s.id), '{}')
   from public.cli_solicitacoes s cross join lateral public.cli_guarda(s) g
   where g.arquivos_ate <= now() and s.guardar_motivo = '' and s.arquivos_descartados_em is null
   order by g.arquivos_ate limit p_limite)
  union all
  (select 'registro', s.id, s.numero, '{}'::text[]
   from public.cli_solicitacoes s cross join lateral public.cli_guarda(s) g
   where g.registro_ate <= now() and s.guardar_motivo = '' and s.arquivos_descartados_em is not null
   order by g.registro_ate limit p_limite)
$$;

-- Depois de apagar no Storage: tira o registro dos arquivos que SAÍRAM de fato. Se não sobrou nenhum, marca a
-- solicitação. Confere de novo a regra (alguém pode ter guardado no meio). Devolve quantos registros tirou.
create function public._cli_marcar_arquivos_descartados(p_id uuid, p_caminhos text[]) returns int
  language plpgsql security definer set search_path = public
as $$
declare
  s public.cli_solicitacoes;
  g record;
  n int := 0;
  b bigint := 0;
begin
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found then return 0; end if;
  select * into g from public.cli_guarda(s);
  if g.arquivos_ate is null or g.arquivos_ate > now() or s.guardar_motivo <> '' then
    raise exception 'CAD-% não está vencida para descarte.', s.numero;
  end if;
  with d as (delete from public.cli_arquivos where solicitacao_id = p_id and caminho = any (coalesce(p_caminhos, '{}')) returning tamanho)
  select count(*), coalesce(sum(tamanho), 0) into n, b from d;
  if not exists (select 1 from public.cli_arquivos where solicitacao_id = p_id) then
    update public.cli_solicitacoes set arquivos_descartados_em = now() where id = p_id;
    insert into public.cli_descartes (o_que, numero, tipo, etapa, codigo_sig, concluida_em, qtd_arquivos, bytes)
    values ('arquivos', s.numero, s.tipo, s.etapa, s.codigo_sig, g.concluida_em, n, b);
  end if;
  return n;
end $$;

-- Apaga a solicitação inteira (dados, parecer, histórico, avisos) quando o registro venceu e os arquivos já saíram.
create function public._cli_descartar_registro(p_id uuid) returns boolean
  language plpgsql security definer set search_path = public
as $$
declare
  s public.cli_solicitacoes;
  g record;
begin
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found then return false; end if;
  select * into g from public.cli_guarda(s);
  if g.registro_ate is null or g.registro_ate > now() or s.guardar_motivo <> '' or s.arquivos_descartados_em is null
     or exists (select 1 from public.cli_arquivos where solicitacao_id = p_id) then
    return false;
  end if;
  insert into public.cli_descartes (o_que, numero, tipo, etapa, codigo_sig, concluida_em)
  values ('registro', s.numero, s.tipo, s.etapa, s.codigo_sig, g.concluida_em);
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
    execute 'grant execute on function public._cli_descarte_vencido(int), public._cli_marcar_arquivos_descartados(uuid, text[]),
      public._cli_descartar_registro(uuid), public._cli_orfaos(int), public._cli_anotar_orfaos(int), public._cli_limpar_avisos(),
      public._cli_marcar_cadastrado_auto(uuid, text) to service_role';
  end if;
end $$;
