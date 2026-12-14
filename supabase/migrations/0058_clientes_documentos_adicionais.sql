-- Cadastro de Clientes (14/12/2026): documentos incluídos na própria solicitação e anexo do vendedor restrito.
--
-- 1. Documento adicional: além da lista exigida (Parâmetros), cada solicitação pode ganhar linhas de documento
--    com título próprio. O vendedor inclui ao abrir a solicitação; o cadastro inclui depois, sozinho ou junto com
--    "Pedir documentos ou correção", que devolve ao vendedor com o documento novo como Falta.
-- 2. O vendedor só anexa arquivo ao abrir a solicitação (até 1 hora depois, para refazer um envio que falhou) e
--    quando o cadastro devolve (etapa aguardando_documentos). No resto, só acompanha e comenta.
-- Regras em docs/clientes/ESPECIFICACAO.md (itens 3 e 5).

create table public.cli_documentos_adicionais (
  solicitacao_id uuid not null references public.cli_solicitacoes (id) on delete cascade,
  nome text not null,
  incluido_por uuid not null references auth.users (id),
  incluido_por_nome text not null default '',
  incluido_em timestamptz not null default now(),
  primary key (solicitacao_id, nome)
);

alter table public.cli_documentos_adicionais enable row level security;
create policy cli_documentos_adicionais_ler on public.cli_documentos_adicionais for select to authenticated
  using (public.cli_pode_ver(solicitacao_id));
revoke all on public.cli_documentos_adicionais from anon, authenticated, public;
grant select on public.cli_documentos_adicionais to authenticated;

-- Vendedor dono: ao abrir (etapa recebida, até 1 hora depois de criada) e quando devolvida; cadastro: em aberto ou aprovada.
create or replace function public.cli_pode_enviar_arquivo(p_solicitacao uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.cli_solicitacoes s
    where s.id = p_solicitacao
      and ((public.cli_meu_perfil() = 'vendedor' and s.vendedor_id = auth.uid()
            and (s.etapa = 'aguardando_documentos'
                 or (s.etapa = 'recebida' and s.criada_em > now() - interval '1 hour')))
        or (public.cli_meu_perfil() = 'cadastro'
            and s.etapa in ('recebida', 'em_analise', 'aguardando_documentos', 'aprovada')))
  )
$$;

-- Inclui uma linha de documento na solicitação (sem histórico: quem chama grava). Devolve o nome limpo.
create function public._cli_incluir_documento(s public.cli_solicitacoes, u public.cli_usuario, p_nome text) returns text
  language plpgsql security definer set search_path = public
as $$
declare v_nome text := regexp_replace(public._cli_txt(p_nome, 200), '\s+', ' ', 'g');
begin
  if char_length(v_nome) < 2 or char_length(v_nome) > 80 then
    raise exception 'O título do documento deve ter de 2 a 80 caracteres.';
  end if;
  if lower(v_nome) = 'outros documentos' then
    raise exception '"Outros documentos" já existe em toda solicitação.';
  end if;
  if exists (select 1 from public.cli_documentos_exigidos d where d.tipo = s.tipo and d.ativo and lower(d.nome) = lower(v_nome))
     or exists (select 1 from public.cli_documentos_adicionais d where d.solicitacao_id = s.id and lower(d.nome) = lower(v_nome)) then
    raise exception 'O documento "%" já está nesta solicitação.', v_nome;
  end if;
  if (select count(*) from public.cli_documentos_adicionais where solicitacao_id = s.id) >= 20 then
    raise exception 'Limite de 20 documentos incluídos por solicitação.';
  end if;
  insert into public.cli_documentos_adicionais (solicitacao_id, nome, incluido_por, incluido_por_nome) values (s.id, v_nome, u.id, u.nome);
  return v_nome;
end $$;

-- Igual à 0054, mais p.documentos: títulos de documentos incluídos pelo vendedor ao abrir.
create or replace function public.cli_criar_solicitacao(p jsonb) returns uuid
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('vendedor', 'cadastro');
  v_tipo public.cli_tipo := case when p ->> 'tipo' = 'PF' then 'PF' else 'PJ' end;
  v_doc text := regexp_replace(upper(coalesce(p ->> 'doc', '')), '[^A-Z0-9]', '', 'g');
  v_razao text := public._cli_txt(p ->> 'razao', 150);
  v_cidade text := public._cli_txt(p ->> 'cidade', 80);
  v_email text := lower(public._cli_txt(p ->> 'email_cliente', 120));
  v_limite numeric;
  v_mensal numeric;
  v_vendedor public.cli_usuario := u;
  v_incluidos text[] := '{}';
  v_titulo text;
  dup public.cli_solicitacoes;
  s public.cli_solicitacoes;
begin
  if not public.cli_doc_valido(v_tipo, v_doc) then
    raise exception '% inválido. Confira os números.', case when v_tipo = 'PF' then 'CPF' else 'CNPJ' end;
  end if;
  if char_length(v_razao) < 3 then raise exception 'Informe a razão social (ou o nome completo).'; end if;
  if v_cidade = '' then raise exception 'Informe a cidade e o estado.'; end if;
  begin
    v_limite := round((p ->> 'limite_solicitado')::numeric, 2);
    v_mensal := round(nullif(p ->> 'compra_mensal', '')::numeric, 2);
  exception when others then
    raise exception 'Valor inválido. Use só números.';
  end;
  if v_limite is null or v_limite < 0 or v_limite > 1e9 then raise exception 'Informe o limite de crédito solicitado.'; end if;
  if v_mensal < 0 or v_mensal > 1e9 then raise exception 'A compra mensal prevista é inválida.'; end if;
  if v_email <> '' and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'O e-mail do cliente parece incorreto.'; end if;

  if u.perfil = 'cadastro' and nullif(p ->> 'vendedor_id', '') is not null then
    v_vendedor := public._cli_usuario((p ->> 'vendedor_id')::uuid);
    if v_vendedor.id is null or v_vendedor.perfil <> 'vendedor' then raise exception 'Vendedor não encontrado.'; end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('cli:' || v_doc));
  select * into dup from public.cli_solicitacoes where doc = v_doc and etapa not in ('recusada', 'cadastrada_sig');
  if found then
    raise exception 'Já existe a solicitação % para este % (etapa: %).', public.cli_codigo(dup.numero),
      case when v_tipo = 'PF' then 'CPF' else 'CNPJ' end, dup.etapa using errcode = '23505';
  end if;

  insert into public.cli_solicitacoes (vendedor_id, tipo, doc, razao, fantasia, cidade, contato, telefone, email_cliente, ramo,
    limite_solicitado, condicao_solicitada, compra_mensal, observacoes)
  values (v_vendedor.id, v_tipo, v_doc, v_razao, public._cli_txt(p ->> 'fantasia', 100), v_cidade, public._cli_txt(p ->> 'contato', 80),
    public._cli_txt(p ->> 'telefone', 40), v_email, public._cli_txt(p ->> 'ramo', 80), v_limite, public._cli_txt(p ->> 'condicao_solicitada', 80),
    v_mensal, public._cli_txt(p ->> 'observacoes', 1500))
  returning * into s;

  if jsonb_typeof(p -> 'documentos') = 'array' then
    for v_titulo in select jsonb_array_elements_text(p -> 'documentos') loop
      v_incluidos := v_incluidos || public._cli_incluir_documento(s, u, v_titulo);
    end loop;
  end if;

  perform public._cli_hist(s.id, u, 'Solicitação aberta', case when v_vendedor.id <> u.id then 'Em nome de ' || v_vendedor.nome else '' end);
  if cardinality(v_incluidos) > 0 then
    perform public._cli_hist(s.id, u, 'Documento incluído', array_to_string(v_incluidos, ', '));
  end if;
  perform public._cli_aviso(s, u, public._cli_emails_cadastro(), 'Nova solicitação de cadastro', array[
    v_vendedor.nome || ' abriu uma solicitação de cadastro.',
    'Cliente: ' || s.razao || ' (' || s.doc || ') — ' || s.cidade,
    'Limite solicitado: ' || public.cli_moeda(s.limite_solicitado)]);
  return s.id;
end $$;

-- Igual à 0054; aceita também os documentos incluídos na solicitação e explica ao vendedor quando ele pode anexar.
create or replace function public.cli_registrar_arquivo(p_id uuid, p_documento text, p_nome text, p_caminho text, p_tamanho int) returns uuid
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('vendedor', 'cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_doc text := public._cli_txt(p_documento, 80);
  v_nome text := right(public._cli_txt(regexp_replace(coalesce(p_nome, ''), '[\\/:*?"<>|]', ' ', 'g'), 500), 120);
  v_id uuid;
begin
  if not public.cli_pode_enviar_arquivo(p_id) then
    if u.perfil = 'vendedor' and s.etapa not in ('recusada', 'cadastrada_sig') then
      raise exception 'Você anexa documentos ao abrir a solicitação ou quando o cadastro devolver pedindo algo. Para o resto, use o comentário.';
    end if;
    raise exception 'Esta solicitação já foi encerrada e não recebe mais arquivos.';
  end if;
  if v_nome !~* '\.(pdf|jpe?g|png|heic|docx?|xlsx?)$' then
    raise exception 'Tipo de arquivo não aceito. Envie PDF, imagem (JPG/PNG), Word ou Excel.';
  end if;
  if p_tamanho is null or p_tamanho <= 0 or p_tamanho > 10 * 1024 * 1024 then raise exception 'Arquivo vazio ou maior que 10 MB.'; end if;
  if p_caminho is null or p_caminho not like p_id::text || '/%' then raise exception 'Caminho de arquivo inválido.'; end if;
  if (select count(*) from public.cli_arquivos where solicitacao_id = p_id) >= 40 then
    raise exception 'Limite de 40 arquivos por solicitação.';
  end if;
  -- Documento fora da lista e fora dos incluídos vai para "Outros documentos".
  if not exists (select 1 from public.cli_documentos_exigidos d where d.tipo = s.tipo and d.nome = v_doc)
     and not exists (select 1 from public.cli_documentos_adicionais d where d.solicitacao_id = p_id and d.nome = v_doc)
     and not exists (select 1 from public.cli_solicitacao_documentos d where d.solicitacao_id = p_id and d.nome = v_doc) then
    v_doc := 'Outros documentos';
  end if;

  insert into public.cli_arquivos (solicitacao_id, documento, nome, caminho, tamanho, enviado_por, enviado_por_nome)
  values (p_id, v_doc, v_nome, p_caminho, p_tamanho, u.id, u.nome) returning id into v_id;
  insert into public.cli_solicitacao_documentos (solicitacao_id, nome, estado) values (p_id, v_doc, 'recebido')
  on conflict (solicitacao_id, nome) do update set estado = 'recebido' where cli_solicitacao_documentos.estado <> 'ok';
  update public.cli_solicitacoes set atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Arquivo enviado', v_doc || ': ' || v_nome);
  return v_id;
end $$;

-- Cadastro inclui um documento na solicitação sem devolver (para devolver, use cli_pedir_documentos com p_novos).
create function public.cli_incluir_documento(p_id uuid, p_nome text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_nome text;
begin
  if s.etapa in ('recusada', 'cadastrada_sig') then raise exception 'Ação indisponível na etapa atual. Atualize a página.'; end if;
  v_nome := public._cli_incluir_documento(s, u, p_nome);
  update public.cli_solicitacoes set atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Documento incluído', v_nome);
end $$;

-- Cadastro tira um documento incluído por engano, desde que não tenha arquivo.
create function public.cli_remover_documento(p_id uuid, p_nome text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
begin
  if s.etapa in ('recusada', 'cadastrada_sig') then raise exception 'Ação indisponível na etapa atual. Atualize a página.'; end if;
  if exists (select 1 from public.cli_arquivos where solicitacao_id = p_id and documento = p_nome) then
    raise exception 'Este documento já tem arquivo e não pode ser tirado.';
  end if;
  delete from public.cli_documentos_adicionais where solicitacao_id = p_id and nome = p_nome;
  if not found then raise exception 'Só um documento incluído na solicitação pode ser tirado.'; end if;
  delete from public.cli_solicitacao_documentos where solicitacao_id = p_id and nome = p_nome;
  update public.cli_solicitacoes set atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Documento tirado', p_nome);
end $$;

-- Igual à 0054, mais p_novos: documentos incluídos na hora e devolvidos ao vendedor como Falta.
-- Com documento novo, o texto pode ficar em branco (a pendência vira a lista dos documentos).
drop function public.cli_pedir_documentos(uuid, text);
create function public.cli_pedir_documentos(p_id uuid, p_texto text, p_novos text[] default '{}') returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_texto, 1500);
  v_incluidos text[] := '{}';
  v_titulo text;
  v_pend text;
begin
  if s.etapa not in ('recebida', 'em_analise', 'aguardando_documentos') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  foreach v_titulo in array coalesce(p_novos, '{}') loop
    if btrim(v_titulo) <> '' then v_incluidos := v_incluidos || public._cli_incluir_documento(s, u, v_titulo); end if;
  end loop;
  if t = '' and cardinality(v_incluidos) = 0 then raise exception 'Descreva o que falta ou o que precisa ser corrigido.'; end if;
  v_pend := left(concat_ws(E'\n', nullif(t, ''),
    case when cardinality(v_incluidos) > 0 then 'Enviar: ' || array_to_string(v_incluidos, ', ') end), 2000);
  update public.cli_solicitacoes set etapa = 'aguardando_documentos', pendencia = v_pend,
    responsavel_id = coalesce(responsavel_id, u.id), analise_em = coalesce(analise_em, now()), atualizada_em = now()
  where id = p_id;
  if cardinality(v_incluidos) > 0 then
    perform public._cli_hist(p_id, u, 'Documento incluído', array_to_string(v_incluidos, ', '));
  end if;
  perform public._cli_hist(p_id, u, 'Documentação solicitada', v_pend);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'O cadastro pediu documentos ou correções',
    array[v_pend, 'Entre no sistema, anexe o que falta e responda a pendência.']);
end $$;

-- Mesma regra de permissão da 0054 para as funções novas e recriadas.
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
end $$;
