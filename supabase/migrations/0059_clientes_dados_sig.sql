-- Cadastro de Clientes (14/12/2026): dados que a tela Clientes 1/11 do SIG2000 pede e baixa automática no SIG.
--
-- 1. A solicitação passa a guardar os campos do cadastro do SIG (fundação, inscrições, e-mail da NF-e, endereço
--    separado, WhatsApp) e o que veio da consulta pública do CNPJ (CNAE, situação na Receita). A Nova solicitação
--    preenche sozinha pelo CNPJ (Receita) ou pelo CEP; o detalhe mostra a "Ficha para o SIG" na ordem da tela 1/11.
-- 2. Depois de aprovada, o sistema procura o CNPJ/CPF no SIG2000. Achando cliente cadastrado a partir do dia em que a
--    solicitação foi aberta, grava o código e passa para "Cadastrada no SIG" sem ninguém digitar o código.
--    Função interna: só o servidor (chave secreta) chama.
-- Regras em docs/clientes/ESPECIFICACAO.md (itens 4 e 10).

alter table public.cli_solicitacoes
  add column fundacao date,                      -- nascimento (PF) ou fundação (PJ)
  add column inscricao_estadual text not null default '',
  add column inscricao_municipal text not null default '',
  add column email_nfe text not null default '',
  add column cep text not null default '',
  add column logradouro text not null default '',
  add column endereco_numero text not null default '',
  add column complemento text not null default '',
  add column bairro text not null default '',
  add column uf text not null default '',
  add column whatsapp text not null default '',
  add column cnae text not null default '',
  add column situacao_receita text not null default '',  -- ex.: ATIVA, BAIXADA (consulta pública do CNPJ)
  add column cadastro_automatico boolean not null default false;  -- código do SIG achado pelo sistema

-- Igual à 0058, mais os campos novos.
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
  v_email_nfe text := lower(public._cli_txt(p ->> 'email_nfe', 120));
  v_cep text := regexp_replace(coalesce(p ->> 'cep', ''), '\D', '', 'g');
  v_uf text := upper(public._cli_txt(p ->> 'uf', 2));
  v_fundacao date;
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
  begin
    v_fundacao := nullif(p ->> 'fundacao', '')::date;
  exception when others then
    raise exception 'Data de fundação/nascimento inválida.';
  end;
  if v_fundacao > current_date or v_fundacao < date '1850-01-01' then raise exception 'Data de fundação/nascimento inválida.'; end if;
  if v_limite is null or v_limite < 0 or v_limite > 1e9 then raise exception 'Informe o limite de crédito solicitado.'; end if;
  if v_mensal < 0 or v_mensal > 1e9 then raise exception 'A compra mensal prevista é inválida.'; end if;
  if v_email <> '' and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'O e-mail do cliente parece incorreto.'; end if;
  if v_email_nfe <> '' and v_email_nfe !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'O e-mail para a NF-e parece incorreto.'; end if;
  if v_cep <> '' and v_cep !~ '^\d{8}$' then raise exception 'O CEP deve ter 8 números.'; end if;
  if v_uf <> '' and v_uf !~ '^[A-Z]{2}$' then raise exception 'Estado (UF) inválido.'; end if;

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
    limite_solicitado, condicao_solicitada, compra_mensal, observacoes,
    fundacao, inscricao_estadual, inscricao_municipal, email_nfe, cep, logradouro, endereco_numero, complemento, bairro, uf, whatsapp,
    cnae, situacao_receita)
  values (v_vendedor.id, v_tipo, v_doc, v_razao, public._cli_txt(p ->> 'fantasia', 100), v_cidade, public._cli_txt(p ->> 'contato', 80),
    public._cli_txt(p ->> 'telefone', 40), v_email, public._cli_txt(p ->> 'ramo', 80), v_limite, public._cli_txt(p ->> 'condicao_solicitada', 80),
    v_mensal, public._cli_txt(p ->> 'observacoes', 1500),
    v_fundacao, upper(public._cli_txt(p ->> 'inscricao_estadual', 20)), upper(public._cli_txt(p ->> 'inscricao_municipal', 20)), v_email_nfe,
    v_cep, upper(public._cli_txt(p ->> 'logradouro', 120)), upper(public._cli_txt(p ->> 'endereco_numero', 10)), upper(public._cli_txt(p ->> 'complemento', 60)),
    upper(public._cli_txt(p ->> 'bairro', 60)), v_uf, public._cli_txt(p ->> 'whatsapp', 40),
    public._cli_txt(p ->> 'cnae', 200), upper(public._cli_txt(p ->> 'situacao_receita', 30)))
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

-- O servidor achou o cliente no SIG2000 (mesmo CNPJ/CPF, cadastrado a partir do dia em que a solicitação foi aberta).
-- Só para aprovada; o histórico fica em nome de quem aprovou, marcado como automático. Devolve se marcou.
create function public._cli_marcar_cadastrado_auto(p_id uuid, p_codigo_sig text) returns boolean
  language plpgsql security definer set search_path = public
as $$
declare
  s public.cli_solicitacoes;
  v_cod text := public._cli_txt(p_codigo_sig, 20);
  u public.cli_usuario;
begin
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found or s.etapa <> 'aprovada' or v_cod = '' then return false; end if;
  update public.cli_solicitacoes set etapa = 'cadastrada_sig', codigo_sig = v_cod, cadastrada_em = now(), atualizada_em = now(),
    cadastro_automatico = true where id = p_id;
  u := public._cli_usuario(s.decidida_por);
  insert into public.cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe)
  values (p_id, s.decidida_por, 'Sistema (SIG2000)', 'cadastro', 'Cadastrada no SIG', 'Código ' || v_cod || ', encontrado automaticamente pelo CNPJ/CPF');
  -- Aviso ao vendedor, como na marcação manual (u = quem aprovou, para o aviso não voltar para essa pessoa).
  perform public._cli_aviso(s, coalesce(u, row(null, '', '', 'cadastro')::public.cli_usuario),
    array[public._cli_email_de(s.vendedor_id)], 'Cliente liberado para pedido', array[
    'O cliente já está no SIG com o código ' || v_cod || '.',
    'Limite de crédito: ' || public.cli_moeda(s.limite_aprovado) || case when s.condicao_aprovada <> '' then ' — condição: ' || s.condicao_aprovada else '' end]);
  return true;
end $$;

-- Mesma regra de permissão da 0054: _cli_* fora do alcance do navegador (o servidor chama com a chave secreta).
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
    execute 'grant execute on function public._cli_marcar_cadastrado_auto(uuid, text) to service_role';
  end if;
end $$;
