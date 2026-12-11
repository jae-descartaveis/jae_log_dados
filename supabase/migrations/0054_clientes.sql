-- Módulo Cadastro de Clientes (11/12/2026): sexto sistema do portal. Pedido do Kaique; dono do processo: setor de
-- cadastro (financeiro, supervisora Luciene). O vendedor abre a solicitação com os documentos e o cadastro conduz a
-- análise até o cliente entrar no SIG. Regras em docs/clientes/ESPECIFICACAO.md.
--
-- Veio de um pacote pronto (projeto separado, com tabela própria de usuários). Aqui foi adaptado ao portal:
--   * acesso pelo papel no sistema, como os outros: perfis.papel_clientes (null = sem acesso), com o significado
--     admin = Cadastro (setor de cadastro), operador = Vendedor, leitor = Consulta (gerência e diretoria);
--   * tabelas e funções com prefixo cli_; e-mail do usuário vem de auth.users, nome de perfis.
--
-- Ideia central (mantida do pacote): o navegador só LÊ as tabelas (RLS). Toda escrita passa por funções (RPC) que
-- aplicam as regras do fluxo, gravam o histórico e enfileiram os avisos por e-mail.

-- ---------- Acesso ----------

alter table perfis add column if not exists papel_clientes papel_usuario;  -- null = sem acesso ao Cadastro de Clientes
-- Quem administra usuários entra como Cadastro para poder configurar; o resto é liberado na tela Usuários.
update perfis set papel_clientes = 'admin' where administrador and papel_clientes is null;

create or replace function papel_clientes_atual() returns papel_usuario
language sql stable security definer set search_path = public as $$
  select papel_clientes from perfis where id = auth.uid() and ativo
$$;

-- ---------- Tipos ----------

create type public.cli_perfil as enum ('vendedor', 'cadastro', 'consulta');
create type public.cli_etapa as enum ('recebida', 'em_analise', 'aguardando_documentos', 'aprovada', 'cadastrada_sig', 'recusada');
create type public.cli_tipo as enum ('PJ', 'PF');
create type public.cli_estado_documento as enum ('falta', 'recebido', 'ok', 'na');
-- Usuário do sistema como as funções enxergam (montado de perfis + auth.users).
create type public.cli_usuario as (id uuid, email text, nome text, perfil public.cli_perfil);

-- ---------- Tabelas ----------

-- Lista de documentos pedidos, por tipo de cliente. Editável pelo setor de cadastro.
create table public.cli_documentos_exigidos (
  id bigint generated always as identity primary key,
  tipo public.cli_tipo not null,
  nome text not null check (char_length(nome) between 2 and 80),
  ordem int not null default 0,
  ativo boolean not null default true,
  unique (tipo, nome)
);

create table public.cli_config (
  chave text primary key,
  valor text not null,
  explicacao text
);

create sequence public.cli_solicitacoes_numero_seq;

create table public.cli_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  numero int not null unique default nextval('public.cli_solicitacoes_numero_seq'),
  etapa public.cli_etapa not null default 'recebida',
  vendedor_id uuid not null references auth.users (id),
  tipo public.cli_tipo not null,
  doc text not null,                       -- CNPJ/CPF só com letras e números
  razao text not null,
  fantasia text not null default '',
  cidade text not null,
  contato text not null default '',
  telefone text not null default '',
  email_cliente text not null default '',
  ramo text not null default '',
  limite_solicitado numeric(12, 2) not null check (limite_solicitado >= 0),
  condicao_solicitada text not null default '',
  compra_mensal numeric(12, 2) check (compra_mensal >= 0),
  observacoes text not null default '',
  responsavel_id uuid references auth.users (id),
  pendencia text not null default '',      -- o que o cadastro pediu (etapa aguardando_documentos)
  limite_aprovado numeric(12, 2) check (limite_aprovado >= 0),
  condicao_aprovada text not null default '',
  motivo_recusa text not null default '',
  decidida_em timestamptz,
  decidida_por uuid references auth.users (id),
  codigo_sig text not null default '',
  cadastrada_em timestamptz,
  analise_em timestamptz,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now()  -- última movimentação (comentário não conta)
);

-- Não pode haver duas solicitações em andamento para o mesmo CNPJ/CPF.
create unique index cli_solicitacoes_doc_em_andamento on public.cli_solicitacoes (doc)
  where etapa not in ('recusada', 'cadastrada_sig');
create index cli_solicitacoes_vendedor on public.cli_solicitacoes (vendedor_id);
create index cli_solicitacoes_etapa on public.cli_solicitacoes (etapa);

-- Parecer interno: tabela separada para o vendedor nunca receber esse texto.
create table public.cli_pareceres (
  solicitacao_id uuid primary key references public.cli_solicitacoes (id) on delete cascade,
  texto text not null,
  autor_id uuid not null references auth.users (id),
  em timestamptz not null default now()
);

-- Situação de cada documento da lista, por solicitação. Sem linha = falta.
create table public.cli_solicitacao_documentos (
  solicitacao_id uuid not null references public.cli_solicitacoes (id) on delete cascade,
  nome text not null,
  estado public.cli_estado_documento not null,
  primary key (solicitacao_id, nome)
);

-- Arquivos enviados. O conteúdo fica no Storage (bucket "clientes-documentos"); aqui fica o registro.
create table public.cli_arquivos (
  id uuid primary key default gen_random_uuid(),
  solicitacao_id uuid not null references public.cli_solicitacoes (id) on delete cascade,
  documento text not null,
  nome text not null,
  caminho text not null unique,            -- caminho no bucket: <solicitacao_id>/<uuid>.<ext>
  tamanho int not null check (tamanho > 0),
  enviado_por uuid not null references auth.users (id),
  enviado_por_nome text not null default '',
  enviado_em timestamptz not null default now()
);
create index cli_arquivos_solicitacao on public.cli_arquivos (solicitacao_id);

create table public.cli_historico (
  id bigint generated always as identity primary key,
  solicitacao_id uuid not null references public.cli_solicitacoes (id) on delete cascade,
  autor_id uuid not null references auth.users (id),
  autor_nome text not null,
  perfil public.cli_perfil not null,
  evento text not null,
  detalhe text not null default '',
  em timestamptz not null default now()
);
create index cli_historico_solicitacao on public.cli_historico (solicitacao_id, em);

-- Fila de e-mails a enviar. As funções só enfileiram; o envio entra quando o serviço for definido (ESPECIFICACAO 9.2).
create table public.cli_avisos (
  id bigint generated always as identity primary key,
  solicitacao_id uuid references public.cli_solicitacoes (id) on delete cascade,
  destinatarios text[] not null,
  assunto text not null,
  linhas text[] not null,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  erro text
);
create index cli_avisos_pendentes on public.cli_avisos (criado_em) where enviado_em is null;

-- ---------- Dados iniciais ----------

insert into public.cli_config (chave, valor, explicacao) values
  ('emails_cadastro', '', 'Quem recebe o aviso de solicitação nova, separados por vírgula. Em branco = todos os usuários de perfil Cadastro.'),
  ('dias_alerta_parada', '2', 'Depois de quantos dias sem movimentação a solicitação aparece como parada.');

-- Lista SUGERIDA no pacote, ainda não validada com o setor de cadastro. Trocar pela lista real na tela Parâmetros.
insert into public.cli_documentos_exigidos (tipo, nome, ordem) values
  ('PJ', 'Cartão CNPJ', 1),
  ('PJ', 'Contrato social e última alteração', 2),
  ('PJ', 'Inscrição estadual (Sintegra)', 3),
  ('PJ', 'Comprovante de endereço', 4),
  ('PJ', 'Documento do sócio (RG e CPF)', 5),
  ('PJ', 'Referências comerciais', 6),
  ('PJ', 'Ficha cadastral assinada', 7),
  ('PF', 'RG e CPF', 1),
  ('PF', 'Comprovante de endereço', 2),
  ('PF', 'Comprovante de renda', 3),
  ('PF', 'Referências comerciais', 4),
  ('PF', 'Ficha cadastral assinada', 5);

-- ---------- Funções de apoio ----------

-- Qualquer usuário (ativo, com acesso ao sistema) pelo id. Linha vazia se não existir.
create function public._cli_usuario(p_id uuid) returns public.cli_usuario
  language sql stable security definer set search_path = public
as $$
  select row(p.id, coalesce(u.email, ''), p.nome,
    case p.papel_clientes when 'admin' then 'cadastro' when 'operador' then 'vendedor' else 'consulta' end)::public.cli_usuario
  from public.perfis p join auth.users u on u.id = p.id
  where p.id = p_id and p.ativo and p.papel_clientes is not null
$$;

-- Usuário da sessão (linha vazia se não tiver acesso ou estiver inativo).
create function public.cli_eu() returns public.cli_usuario
  language sql stable security definer set search_path = public
as $$ select public._cli_usuario(auth.uid()) $$;

create function public.cli_meu_perfil() returns public.cli_perfil
  language sql stable security definer set search_path = public
as $$ select (public.cli_eu()).perfil $$;

-- Pessoas com acesso ao sistema (nome e perfil), para mostrar vendedor e responsável e escolher o vendedor.
create function public.cli_pessoas() returns table (id uuid, nome text, perfil public.cli_perfil)
  language sql stable security definer set search_path = public
as $$
  select p.id, p.nome,
    case p.papel_clientes when 'admin' then 'cadastro' when 'operador' then 'vendedor' else 'consulta' end::public.cli_perfil
  from public.perfis p
  where p.ativo and p.papel_clientes is not null and public.cli_meu_perfil() is not null
  order by p.nome
$$;

create function public.cli_pode_ver(p_solicitacao uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.cli_solicitacoes s
    where s.id = p_solicitacao
      and (public.cli_meu_perfil() in ('cadastro', 'consulta')
           or (public.cli_meu_perfil() = 'vendedor' and s.vendedor_id = auth.uid()))
  )
$$;

-- Quem pode anexar: vendedor dono enquanto em aberto; cadastro enquanto em aberto ou aprovada.
create function public.cli_pode_enviar_arquivo(p_solicitacao uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.cli_solicitacoes s
    where s.id = p_solicitacao
      and ((public.cli_meu_perfil() = 'vendedor' and s.vendedor_id = auth.uid()
            and s.etapa in ('recebida', 'em_analise', 'aguardando_documentos'))
        or (public.cli_meu_perfil() = 'cadastro'
            and s.etapa in ('recebida', 'em_analise', 'aguardando_documentos', 'aprovada')))
  )
$$;

-- CNPJ (inclusive o formato alfanumérico, em vigor desde 07/2026) e CPF, com dígitos verificadores.
create function public.cli_doc_valido(p_tipo public.cli_tipo, p_doc text) returns boolean
  language plpgsql immutable
as $$
declare
  soma int; peso int; r int; i int; n int;
begin
  if p_tipo = 'PF' then
    if p_doc !~ '^\d{11}$' or p_doc ~ '^(\d)\1{10}$' then return false; end if;
    foreach n in array array[9, 10] loop
      soma := 0;
      for i in 1..n loop soma := soma + substr(p_doc, i, 1)::int * (n + 2 - i); end loop;
      if (soma * 10) % 11 % 10 <> substr(p_doc, n + 1, 1)::int then return false; end if;
    end loop;
    return true;
  end if;
  if p_doc !~ '^[A-Z0-9]{12}\d{2}$' or p_doc ~ '^(.)\1{13}$' then return false; end if;
  foreach n in array array[12, 13] loop
    soma := 0; peso := 2;
    for i in reverse n..1 loop
      soma := soma + (ascii(substr(p_doc, i, 1)) - 48) * peso;
      peso := case when peso = 9 then 2 else peso + 1 end;
    end loop;
    r := soma % 11;
    if (case when r < 2 then 0 else 11 - r end) <> substr(p_doc, n + 1, 1)::int then return false; end if;
  end loop;
  return true;
end $$;

create function public.cli_codigo(p_numero int) returns text
  language sql immutable
as $$ select 'CAD-' || lpad(p_numero::text, 4, '0') $$;

create function public.cli_moeda(p_valor numeric) returns text
  language sql immutable
as $$ select 'R$ ' || replace(replace(replace(to_char(p_valor, 'FM999G999G999G990D00'), ',', '#'), '.', ','), '#', '.') $$;

-- Internas (prefixo _cli_): não são chamadas pelo navegador; a permissão de execução é retirada no fim.

create function public._cli_exigir(variadic p_perfis public.cli_perfil[]) returns public.cli_usuario
  language plpgsql stable security definer set search_path = public
as $$
declare u public.cli_usuario;
begin
  u := public.cli_eu();
  if u.id is null then
    raise exception 'Sessão inválida ou acesso desativado.' using errcode = '42501';
  end if;
  if not (u.perfil = any (p_perfis)) then
    raise exception 'Esta ação não está disponível para o seu perfil.' using errcode = '42501';
  end if;
  return u;
end $$;

-- Trava a solicitação para alteração e confere se o usuário pode vê-la.
create function public._cli_abrir(p_id uuid, u public.cli_usuario) returns public.cli_solicitacoes
  language plpgsql security definer set search_path = public
as $$
declare s public.cli_solicitacoes;
begin
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found or (u.perfil = 'vendedor' and s.vendedor_id <> u.id) then
    raise exception 'Solicitação não encontrada.' using errcode = 'P0002';
  end if;
  return s;
end $$;

create function public._cli_txt(p_valor text, p_max int) returns text
  language sql immutable
as $$ select left(btrim(regexp_replace(coalesce(p_valor, ''), '[\x01-\x08\x0b-\x1f]', ' ', 'g')), p_max) $$;

create function public._cli_hist(p_id uuid, u public.cli_usuario, p_evento text, p_detalhe text) returns void
  language sql security definer set search_path = public
as $$
  insert into public.cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe)
  values (p_id, u.id, u.nome, u.perfil, p_evento, coalesce(p_detalhe, ''))
$$;

create function public._cli_emails_cadastro() returns text[]
  language plpgsql stable security definer set search_path = public
as $$
declare fixos text[];
begin
  select array_agg(lower(btrim(e))) into fixos
  from unnest(string_to_array((select valor from public.cli_config where chave = 'emails_cadastro'), ',')) e
  where btrim(e) <> '';
  if fixos is not null then return fixos; end if;
  return coalesce((select array_agg(u.email) from public.perfis p join auth.users u on u.id = p.id
                   where p.ativo and p.papel_clientes = 'admin'), '{}');
end $$;

-- Enfileira um e-mail. Quem praticou a ação não recebe aviso da própria ação.
create function public._cli_aviso(s public.cli_solicitacoes, u public.cli_usuario, p_para text[], p_titulo text, p_linhas text[]) returns void
  language plpgsql security definer set search_path = public
as $$
declare para text[];
begin
  select array_agg(distinct e) into para from unnest(p_para) e where e is not null and e <> '' and e <> u.email;
  if para is null then return; end if;
  insert into public.cli_avisos (solicitacao_id, destinatarios, assunto, linhas)
  values (s.id, para, left(p_titulo || ' — ' || public.cli_codigo(s.numero) || ' (' || s.razao || ')', 200), p_linhas);
end $$;

create function public._cli_email_de(p_id uuid) returns text
  language sql stable security definer set search_path = public
as $$ select nullif((public._cli_usuario(p_id)).email, '') $$;

-- Para onde vai o aviso destinado ao cadastro: o responsável, se houver; senão a lista geral.
create function public._cli_para_cadastro(s public.cli_solicitacoes) returns text[]
  language sql stable security definer set search_path = public
as $$
  select case when public._cli_email_de(s.responsavel_id) is not null
              then array[public._cli_email_de(s.responsavel_id)]
              else public._cli_emails_cadastro() end
$$;

-- ---------- Ações (RPC chamadas pela aplicação) ----------

-- Abre uma solicitação. p: { tipo, doc, razao, fantasia, cidade, contato, telefone, email_cliente, ramo,
--   limite_solicitado, condicao_solicitada, compra_mensal, observacoes, vendedor_id (só cadastro, opcional) }
create function public.cli_criar_solicitacao(p jsonb) returns uuid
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

  -- Serializa as criações do mesmo documento para a mensagem de duplicidade sair sempre amigável.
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

  perform public._cli_hist(s.id, u, 'Solicitação aberta', case when v_vendedor.id <> u.id then 'Em nome de ' || v_vendedor.nome else '' end);
  perform public._cli_aviso(s, u, public._cli_emails_cadastro(), 'Nova solicitação de cadastro', array[
    v_vendedor.nome || ' abriu uma solicitação de cadastro.',
    'Cliente: ' || s.razao || ' (' || s.doc || ') — ' || s.cidade,
    'Limite solicitado: ' || public.cli_moeda(s.limite_solicitado)]);
  return s.id;
end $$;

-- Registra um arquivo já enviado ao Storage (a aplicação faz o upload e depois chama esta função).
create function public.cli_registrar_arquivo(p_id uuid, p_documento text, p_nome text, p_caminho text, p_tamanho int) returns uuid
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
  -- Documento fora da lista vai para "Outros documentos".
  if not exists (select 1 from public.cli_documentos_exigidos d where d.tipo = s.tipo and d.nome = v_doc)
     and not exists (select 1 from public.cli_solicitacao_documentos d where d.solicitacao_id = p_id and d.nome = v_doc) then
    v_doc := 'Outros documentos';
  end if;

  insert into public.cli_arquivos (solicitacao_id, documento, nome, caminho, tamanho, enviado_por, enviado_por_nome)
  values (p_id, v_doc, v_nome, p_caminho, p_tamanho, u.id, u.nome) returning id into v_id;
  -- Marca como "enviado, a conferir", sem desfazer uma conferência já feita.
  insert into public.cli_solicitacao_documentos (solicitacao_id, nome, estado) values (p_id, v_doc, 'recebido')
  on conflict (solicitacao_id, nome) do update set estado = 'recebido' where cli_solicitacao_documentos.estado <> 'ok';
  update public.cli_solicitacoes set atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Arquivo enviado', v_doc || ': ' || v_nome);
  return v_id;
end $$;

create function public.cli_comentar(p_id uuid, p_texto text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('vendedor', 'cadastro', 'consulta');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_texto, 1500);
begin
  if t = '' then raise exception 'Escreva o comentário.'; end if;
  perform public._cli_hist(p_id, u, 'Comentário', t);
  if u.perfil = 'vendedor' then
    perform public._cli_aviso(s, u, public._cli_para_cadastro(s), 'Comentário do vendedor', array[t]);
  elsif u.perfil = 'cadastro' then
    perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Comentário do cadastro', array[t]);
  end if;
end $$;

create function public.cli_iniciar_analise(p_id uuid) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
begin
  if s.etapa <> 'recebida' then raise exception 'Ação indisponível na etapa atual. Atualize a página.'; end if;
  update public.cli_solicitacoes set etapa = 'em_analise', responsavel_id = u.id,
    analise_em = coalesce(analise_em, now()), atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Análise iniciada', '');
end $$;

create function public.cli_assumir(p_id uuid) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
begin
  if s.etapa not in ('recebida', 'em_analise', 'aguardando_documentos') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  update public.cli_solicitacoes set responsavel_id = u.id, atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Responsável alterado', u.nome);
end $$;

create function public.cli_marcar_documento(p_id uuid, p_nome text, p_estado public.cli_estado_documento) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_nome text := public._cli_txt(p_nome, 80);
begin
  if v_nome = '' or s.etapa in ('recusada', 'cadastrada_sig') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  if p_estado = 'falta' then
    delete from public.cli_solicitacao_documentos where solicitacao_id = p_id and nome = v_nome;
  else
    insert into public.cli_solicitacao_documentos (solicitacao_id, nome, estado) values (p_id, v_nome, p_estado)
    on conflict (solicitacao_id, nome) do update set estado = excluded.estado;
  end if;
  update public.cli_solicitacoes set atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Documento marcado', v_nome || ': ' || case p_estado
    when 'falta' then 'falta' when 'recebido' then 'enviado, a conferir' when 'ok' then 'conferido' else 'não se aplica' end);
end $$;

create function public.cli_pedir_documentos(p_id uuid, p_texto text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_texto, 1500);
begin
  if s.etapa not in ('recebida', 'em_analise', 'aguardando_documentos') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  if t = '' then raise exception 'Descreva o que falta ou o que precisa ser corrigido.'; end if;
  update public.cli_solicitacoes set etapa = 'aguardando_documentos', pendencia = t,
    responsavel_id = coalesce(responsavel_id, u.id), analise_em = coalesce(analise_em, now()), atualizada_em = now()
  where id = p_id;
  perform public._cli_hist(p_id, u, 'Documentação solicitada', t);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'O cadastro pediu documentos ou correções',
    array[t, 'Entre no sistema, anexe o que falta e responda a pendência.']);
end $$;

create function public.cli_responder_pendencia(p_id uuid, p_texto text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('vendedor');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_texto, 1500);
begin
  if s.etapa <> 'aguardando_documentos' then raise exception 'Não há pendência em aberto nesta solicitação.'; end if;
  if t = '' then raise exception 'Escreva o que foi enviado ou corrigido.'; end if;
  update public.cli_solicitacoes set etapa = case when responsavel_id is null then 'recebida' else 'em_analise' end::public.cli_etapa,
    pendencia = '', atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Pendência respondida', t);
  perform public._cli_aviso(s, u, public._cli_para_cadastro(s), 'O vendedor respondeu a pendência', array[t]);
end $$;

-- p_limite = 0 significa venda só à vista.
create function public.cli_aprovar(p_id uuid, p_limite numeric, p_condicao text default '', p_parecer text default '') returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_cond text := public._cli_txt(p_condicao, 80);
  v_parecer text := public._cli_txt(p_parecer, 1500);
begin
  if s.etapa not in ('recebida', 'em_analise', 'aguardando_documentos') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  if p_limite is null or p_limite < 0 or p_limite > 1e9 then
    raise exception 'Informe o limite de crédito aprovado (use 0 para venda só à vista).';
  end if;
  update public.cli_solicitacoes set etapa = 'aprovada', limite_aprovado = round(p_limite, 2), condicao_aprovada = v_cond,
    pendencia = '', motivo_recusa = '', decidida_em = now(), decidida_por = u.id,
    responsavel_id = coalesce(responsavel_id, u.id), analise_em = coalesce(analise_em, now()), atualizada_em = now()
  where id = p_id;
  if v_parecer <> '' then
    insert into public.cli_pareceres (solicitacao_id, texto, autor_id) values (p_id, v_parecer, u.id)
    on conflict (solicitacao_id) do update set texto = excluded.texto, autor_id = excluded.autor_id, em = now();
  end if;
  perform public._cli_hist(p_id, u, 'Aprovada', 'Limite ' || public.cli_moeda(round(p_limite, 2)) || case when v_cond <> '' then ' — ' || v_cond else '' end);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cadastro aprovado', array[
    'Limite de crédito aprovado: ' || public.cli_moeda(round(p_limite, 2)) || case when v_cond <> '' then ' — condição: ' || v_cond else '' end,
    'O cliente ainda vai ser lançado no SIG. Você recebe outro aviso quando estiver liberado para pedido.']);
end $$;

create function public.cli_recusar(p_id uuid, p_motivo text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_motivo, 1500);
begin
  if s.etapa not in ('recebida', 'em_analise', 'aguardando_documentos') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  if t = '' then raise exception 'Informe o motivo da recusa.'; end if;
  update public.cli_solicitacoes set etapa = 'recusada', motivo_recusa = t, pendencia = '', decidida_em = now(), decidida_por = u.id,
    responsavel_id = coalesce(responsavel_id, u.id), atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Recusada', t);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cadastro recusado', array['Motivo: ' || t]);
end $$;

create function public.cli_marcar_cadastrado(p_id uuid, p_codigo_sig text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_cod text := public._cli_txt(p_codigo_sig, 20);
begin
  if s.etapa <> 'aprovada' then raise exception 'Só uma solicitação aprovada pode ser marcada como cadastrada no SIG.'; end if;
  if v_cod = '' then raise exception 'Informe o código do cliente no SIG.'; end if;
  update public.cli_solicitacoes set etapa = 'cadastrada_sig', codigo_sig = v_cod, cadastrada_em = now(), atualizada_em = now() where id = p_id;
  perform public._cli_hist(p_id, u, 'Cadastrada no SIG', 'Código ' || v_cod);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cliente liberado para pedido', array[
    'O cliente já está no SIG com o código ' || v_cod || '.',
    'Limite de crédito: ' || public.cli_moeda(s.limite_aprovado) || case when s.condicao_aprovada <> '' then ' — condição: ' || s.condicao_aprovada else '' end]);
end $$;

create function public.cli_reabrir(p_id uuid, p_motivo text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_motivo, 1500);
begin
  if s.etapa not in ('aprovada', 'recusada') then raise exception 'Só é possível reabrir uma solicitação aprovada ou recusada.'; end if;
  if t = '' then raise exception 'Informe o motivo da reabertura.'; end if;
  -- Se o CNPJ/CPF já ganhou outra solicitação em andamento, o índice único barra a reabertura.
  begin
    update public.cli_solicitacoes set etapa = 'em_analise', decidida_em = null, decidida_por = null, limite_aprovado = null,
      condicao_aprovada = '', motivo_recusa = '', responsavel_id = u.id, atualizada_em = now() where id = p_id;
  exception when unique_violation then
    raise exception 'Já existe outra solicitação em andamento para este CNPJ/CPF.' using errcode = '23505';
  end;
  perform public._cli_hist(p_id, u, 'Reaberta', 'Estava como ' || s.etapa || '. ' || t);
end $$;

-- ---------- Segurança: leitura por RLS, escrita só pelas funções ----------

alter table public.cli_documentos_exigidos enable row level security;
alter table public.cli_config enable row level security;
alter table public.cli_solicitacoes enable row level security;
alter table public.cli_pareceres enable row level security;
alter table public.cli_solicitacao_documentos enable row level security;
alter table public.cli_arquivos enable row level security;
alter table public.cli_historico enable row level security;
alter table public.cli_avisos enable row level security;      -- sem política: só o servidor (chave secreta) lê e envia

create policy cli_documentos_exigidos_ler on public.cli_documentos_exigidos for select to authenticated
  using (public.cli_meu_perfil() is not null);
create policy cli_documentos_exigidos_manter on public.cli_documentos_exigidos for all to authenticated
  using (public.cli_meu_perfil() = 'cadastro') with check (public.cli_meu_perfil() = 'cadastro');

create policy cli_config_ler on public.cli_config for select to authenticated
  using (public.cli_meu_perfil() is not null);
create policy cli_config_alterar on public.cli_config for update to authenticated
  using (public.cli_meu_perfil() = 'cadastro') with check (public.cli_meu_perfil() = 'cadastro');

-- Vendedor só enxerga as próprias solicitações; cadastro e consulta enxergam todas.
create policy cli_solicitacoes_ler on public.cli_solicitacoes for select to authenticated
  using (public.cli_meu_perfil() in ('cadastro', 'consulta')
         or (public.cli_meu_perfil() = 'vendedor' and vendedor_id = auth.uid()));

create policy cli_pareceres_ler on public.cli_pareceres for select to authenticated
  using (public.cli_meu_perfil() in ('cadastro', 'consulta'));

create policy cli_solicitacao_documentos_ler on public.cli_solicitacao_documentos for select to authenticated
  using (public.cli_pode_ver(solicitacao_id));
create policy cli_arquivos_ler on public.cli_arquivos for select to authenticated
  using (public.cli_pode_ver(solicitacao_id));
create policy cli_historico_ler on public.cli_historico for select to authenticated
  using (public.cli_pode_ver(solicitacao_id));

-- Permissões só deste módulo (o banco é dividido com os outros sistemas): visitante sem login não tem nada;
-- usuário logado lê (limitado pelo RLS) e chama as ações. Escrita direta só na lista de documentos e no valor da config.
revoke all on public.cli_documentos_exigidos, public.cli_config, public.cli_solicitacoes, public.cli_pareceres,
  public.cli_solicitacao_documentos, public.cli_arquivos, public.cli_historico, public.cli_avisos from anon, authenticated, public;
revoke all on sequence public.cli_solicitacoes_numero_seq from anon, authenticated, public;
grant select on public.cli_documentos_exigidos, public.cli_config, public.cli_solicitacoes, public.cli_pareceres,
  public.cli_solicitacao_documentos, public.cli_arquivos, public.cli_historico to authenticated;
grant insert, update, delete on public.cli_documentos_exigidos to authenticated;
grant update (valor) on public.cli_config to authenticated;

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

-- ---------- Armazenamento dos documentos (Supabase Storage) ----------
-- Bucket privado. Caminho de cada arquivo: <id da solicitação>/<uuid>.<extensão>
-- Depois do upload, a aplicação chama cli_registrar_arquivo(...) para gravar o registro.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clientes-documentos', 'clientes-documentos', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/heic',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]) on conflict (id) do nothing;

-- Enviar: vendedor dono enquanto a solicitação está em aberto; cadastro enquanto em aberto ou aprovada.
create policy cli_documentos_enviar on storage.objects for insert to authenticated
  with check (
    bucket_id = 'clientes-documentos'
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.cli_pode_enviar_arquivo(((storage.foldername(name))[1])::uuid)
  );

-- Abrir/baixar: só cadastro e consulta. O vendedor vê apenas o nome do que enviou (tabela cli_arquivos).
-- Decisão em aberto (ESPECIFICACAO, item 9.3): liberar o vendedor para abrir os próprios arquivos.
-- Quem enviou enxerga só o próprio arquivo ainda NÃO registrado (sem isso o Postgres não deixa apagá-lo, abaixo).
create policy cli_documentos_ler on storage.objects for select to authenticated
  using (bucket_id = 'clientes-documentos'
         and (public.cli_meu_perfil() in ('cadastro', 'consulta')
              or (owner_id = auth.uid()::text
                  and not exists (select 1 from public.cli_arquivos a where a.caminho = storage.objects.name))));

-- Apagar: só quem enviou, e só arquivo que não chegou a ser registrado (upload que falhou no meio do caminho).
create policy cli_documentos_apagar on storage.objects for delete to authenticated
  using (
    bucket_id = 'clientes-documentos'
    and owner_id = auth.uid()::text
    and not exists (select 1 from public.cli_arquivos a where a.caminho = storage.objects.name)
  );
