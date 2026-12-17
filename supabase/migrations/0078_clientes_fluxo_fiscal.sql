-- Cadastro de Clientes (17/12/2026): pontos da bateria de testes do cadastro.
--
--   * Etapa do Fiscal (valor criado na 0077): a solicitação nasce em 'fiscal'. O Fiscal (aba Cadastro de cliente do
--     módulo Fiscal) responde Pessoa e Tipo de contribuinte do SIG e libera; aí ela vai para 'recebida' e o setor de
--     cadastro é avisado. O CST o SIG preenche sozinho pelo tipo de contribuinte. Chave 'etapa_fiscal' em cli_config
--     ('sim'/'nao') liga e desliga a etapa.
--   * Cliente que já está no SIG: a vendedora escolhe atualizar ou recriar o cadastro (motivo, código e vendedor no SIG).
--   * Condição de pagamento vira forma (modo de cobrança) e prazo, nas listas do SIG; a análise reaproveita.
--   * Telefones com etiqueta do SIG (Comercial, Assistente, WhatsApp, Residencial), até 6.
--   * Referências comerciais digitadas (empresa e telefone), não mais em anexo; duas obrigatórias para empresa.
--   * Endereço de entrega opcional (vira a linha da aba Entrega do SIG).
--   * Dados que vieram da Receita ficam travados na tela (dados_receita); o cadastro edita a ficha (cli_editar_dados).
--   * Inscrição estadual obrigatória, digitada: sai o anexo "Inscrição estadual (Sintegra)".
--   * Vendedora só acompanha: não comenta (responde só quando a solicitação volta para ela).
--   * Sino: solicitação devolvida chega como "Retornada"; o aviso de liberado traz o código do SIG no título.

-- ---------- Colunas ----------
alter table public.cli_solicitacoes
  add column if not exists motivo text not null default 'novo' check (motivo in ('novo', 'atualizacao', 'recriacao')),
  add column if not exists codigo_sig_anterior text not null default '',
  add column if not exists vendedor_sig_anterior text not null default '',
  add column if not exists telefones jsonb not null default '[]'::jsonb,
  add column if not exists referencias jsonb not null default '[]'::jsonb,
  add column if not exists entrega jsonb,
  add column if not exists modo_solicitado text not null default '',
  add column if not exists prazo_solicitado text not null default '',
  add column if not exists dados_receita boolean not null default false,
  add column if not exists fiscal_pessoa text not null default '',
  add column if not exists fiscal_contribuinte text not null default '',
  add column if not exists fiscal_por uuid references auth.users (id) on delete set null,
  add column if not exists fiscal_em timestamptz;

-- Colunas do portal usadas para saber quem é do Fiscal (já existem em produção: 0018, 0033, 0049).
alter table public.perfis add column if not exists papel_agendamento papel_usuario;
alter table public.perfis add column if not exists fiscal_agendamento boolean not null default false;
alter table public.perfis add column if not exists papel_fiscal papel_usuario;

-- ---------- Configuração e listas ----------
insert into public.cli_config (chave, valor, explicacao) values
  ('etapa_fiscal', 'sim', 'sim = a solicitação passa primeiro pelo Fiscal (Pessoa e Tipo de contribuinte do SIG); nao = vai direto ao cadastro.')
on conflict (chave) do nothing;

-- Inscrição estadual passa a ser obrigatória (digitada); referências viram campos da ficha.
update public.cli_config set valor = case when btrim(valor) = '' then 'inscricao_estadual' else valor || ',inscricao_estadual' end
where chave = 'campos_obrigatorios' and not ('inscricao_estadual' = any (string_to_array(replace(valor, ' ', ''), ',')));
update public.cli_documentos_exigidos set ativo = false, obrigatorio = false
where nome in ('Inscrição estadual (Sintegra)', 'Referências comerciais');

-- ---------- Quem é do Fiscal ----------
-- Mesma regra do portal (ehFiscal): administrador ou operador do Fiscal, administrador do Agendamento ou Operador + Fiscal.
create or replace function public._cli_eh_fiscal(p_id uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.perfis p where p.id = p_id and p.ativo
    and (p.papel_fiscal in ('admin', 'operador') or p.papel_agendamento = 'admin'
         or (p.papel_agendamento = 'operador' and p.fiscal_agendamento)))
$$;

create or replace function public.cli_sou_fiscal() returns boolean
  language sql stable security definer set search_path = public
as $$ select public._cli_eh_fiscal(auth.uid()) $$;

-- Sino do Fiscal (sistema 'fiscal' de ag_notificacoes), menos quem fez a ação.
create or replace function public._cli_sino_fiscal(s public.cli_solicitacoes, p_autor uuid, p_titulo text, p_texto text) returns void
  language sql security definer set search_path = public
as $$
  insert into public.ag_notificacoes (usuario_id, sistema, tipo, titulo, texto, link)
  select p.id, 'fiscal', 'cliente', left(p_titulo || ' · ' || public.cli_codigo(s.numero), 200),
    left(s.razao || '. ' || coalesce(p_texto, ''), 600), '/fiscal/clientes/' || s.id
  from public.perfis p
  where public._cli_eh_fiscal(p.id) and p.id is distinct from p_autor
$$;

-- ---------- Dados da ficha: limpeza e validação (criar e editar usam a mesma) ----------
-- Recebe os campos com os nomes das colunas e devolve só os campos de dados, limpos. Lança erro em português.
create or replace function public._cli_dados(p jsonb, v_tipo public.cli_tipo) returns jsonb
  language plpgsql security definer set search_path = public
as $$
declare
  v_razao text := public._cli_txt(p ->> 'razao', 150);
  v_cidade text := public._cli_txt(p ->> 'cidade', 80);
  v_email text := lower(public._cli_txt(p ->> 'email_cliente', 120));
  v_email_nfe text := lower(public._cli_txt(p ->> 'email_nfe', 120));
  v_cep text := regexp_replace(coalesce(p ->> 'cep', ''), '\D', '', 'g');
  v_uf text := upper(public._cli_txt(p ->> 'uf', 2));
  v_ie text := upper(public._cli_txt(p ->> 'inscricao_estadual', 20));
  v_modo text := upper(public._cli_txt(p ->> 'modo_solicitado', 4));
  v_prazo text := public._cli_txt(p ->> 'prazo_solicitado', 6);
  v_fundacao date;
  v_limite numeric;
  v_mensal numeric;
  v_tels jsonb := '[]'::jsonb;
  v_refs jsonb := '[]'::jsonb;
  v_ent jsonb;
  v_tel text;
  v_whats text;
  e jsonb;
  n text;
  t text;
begin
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
  if v_modo !~ '^[A-Z0-9/:\[\]]{0,4}$' then raise exception 'Forma de pagamento inválida.'; end if;
  -- Pessoa física sem inscrição: ISENTO (como o SIG espera).
  if v_ie = '' and v_tipo = 'PF' then v_ie := 'ISENTO'; end if;

  -- Telefones: [{numero, tipo}], até 6, etiquetas do SIG. Sem a lista (telas antigas), monta de telefone e whatsapp.
  if jsonb_typeof(p -> 'telefones') = 'array' and jsonb_array_length(p -> 'telefones') > 0 then
    for e in select * from jsonb_array_elements(p -> 'telefones') loop
      n := public._cli_txt(e ->> 'numero', 40);
      t := coalesce(e ->> 'tipo', 'Comercial');
      continue when n = '';
      if t not in ('Comercial', 'Assistente', 'WhatsApp', 'Residencial') then raise exception 'Tipo de telefone inválido: %.', t; end if;
      if length(regexp_replace(n, '\D', '', 'g')) < 8 then raise exception 'Telefone incompleto: %.', n; end if;
      v_tels := v_tels || jsonb_build_array(jsonb_build_object('numero', n, 'tipo', t));
    end loop;
  else
    if public._cli_txt(p ->> 'telefone', 40) <> '' then
      v_tels := v_tels || jsonb_build_array(jsonb_build_object('numero', public._cli_txt(p ->> 'telefone', 40), 'tipo', 'Comercial'));
    end if;
    if public._cli_txt(p ->> 'whatsapp', 40) <> '' then
      v_tels := v_tels || jsonb_build_array(jsonb_build_object('numero', public._cli_txt(p ->> 'whatsapp', 40), 'tipo', 'WhatsApp'));
    end if;
  end if;
  if jsonb_array_length(v_tels) > 6 then raise exception 'No máximo 6 telefones (o SIG tem 6 linhas).'; end if;
  -- Colunas antigas continuam preenchidas (lista, agente, avisos): o primeiro telefone e o primeiro WhatsApp.
  v_tel := coalesce((select x ->> 'numero' from jsonb_array_elements(v_tels) x where x ->> 'tipo' <> 'WhatsApp' limit 1),
                    v_tels -> 0 ->> 'numero', '');
  v_whats := coalesce((select x ->> 'numero' from jsonb_array_elements(v_tels) x where x ->> 'tipo' = 'WhatsApp' limit 1), '');

  -- Referências comerciais: [{empresa, telefone}], até 5; linha só com um dos dois barra.
  if jsonb_typeof(p -> 'referencias') = 'array' then
    for e in select * from jsonb_array_elements(p -> 'referencias') loop
      n := public._cli_txt(e ->> 'empresa', 100);
      t := public._cli_txt(e ->> 'telefone', 40);
      continue when n = '' and t = '';
      if n = '' or t = '' then raise exception 'Referência comercial: informe a empresa e o telefone.'; end if;
      v_refs := v_refs || jsonb_build_array(jsonb_build_object('empresa', upper(n), 'telefone', t));
    end loop;
  end if;
  if jsonb_array_length(v_refs) > 5 then raise exception 'No máximo 5 referências comerciais.'; end if;

  -- Endereço de entrega (opcional).
  if jsonb_typeof(p -> 'entrega') = 'object' then
    v_ent := jsonb_build_object(
      'cep', regexp_replace(coalesce(p -> 'entrega' ->> 'cep', ''), '\D', '', 'g'),
      'logradouro', upper(public._cli_txt(p -> 'entrega' ->> 'logradouro', 120)),
      'numero', upper(public._cli_txt(p -> 'entrega' ->> 'numero', 10)),
      'complemento', upper(public._cli_txt(p -> 'entrega' ->> 'complemento', 60)),
      'bairro', upper(public._cli_txt(p -> 'entrega' ->> 'bairro', 60)),
      'cidade', upper(public._cli_txt(p -> 'entrega' ->> 'cidade', 80)),
      'uf', upper(public._cli_txt(p -> 'entrega' ->> 'uf', 2)));
    if v_ent ->> 'cep' !~ '^\d{8}$' then raise exception 'Endereço de entrega: o CEP deve ter 8 números.'; end if;
    if v_ent ->> 'logradouro' = '' or v_ent ->> 'numero' = '' or v_ent ->> 'bairro' = '' or v_ent ->> 'cidade' = '' then
      raise exception 'Endereço de entrega: preencha logradouro, número, bairro e cidade.';
    end if;
    if v_ent ->> 'uf' !~ '^[A-Z]{2}$' then raise exception 'Endereço de entrega: estado (UF) inválido.'; end if;
  end if;

  return jsonb_build_object(
    'razao', v_razao, 'fantasia', public._cli_txt(p ->> 'fantasia', 100), 'cidade', v_cidade,
    'contato', public._cli_txt(p ->> 'contato', 80), 'telefone', v_tel, 'whatsapp', v_whats, 'telefones', v_tels,
    'email_cliente', v_email, 'ramo', public._cli_txt(p ->> 'ramo', 80), 'limite_solicitado', v_limite,
    'condicao_solicitada', public._cli_txt(p ->> 'condicao_solicitada', 80), 'compra_mensal', v_mensal,
    'observacoes', public._cli_txt(p ->> 'observacoes', 1500), 'fundacao', v_fundacao, 'inscricao_estadual', v_ie,
    'inscricao_municipal', upper(public._cli_txt(p ->> 'inscricao_municipal', 20)), 'email_nfe', v_email_nfe,
    'cep', v_cep, 'logradouro', upper(public._cli_txt(p ->> 'logradouro', 120)),
    'endereco_numero', upper(public._cli_txt(p ->> 'endereco_numero', 10)), 'complemento', upper(public._cli_txt(p ->> 'complemento', 60)),
    'bairro', upper(public._cli_txt(p ->> 'bairro', 60)), 'uf', v_uf,
    'cnae', public._cli_txt(p ->> 'cnae', 200), 'situacao_receita', upper(public._cli_txt(p ->> 'situacao_receita', 30)),
    'referencias', v_refs, 'entrega', v_ent, 'modo_solicitado', v_modo, 'prazo_solicitado', v_prazo);
end $$;

-- Colunas que _cli_dados devolve (a ordem não importa; usada no insert e no update).
-- razao fantasia cidade contato telefone whatsapp telefones email_cliente ramo limite_solicitado condicao_solicitada
-- compra_mensal observacoes fundacao inscricao_estadual inscricao_municipal email_nfe cep logradouro endereco_numero
-- complemento bairro uf cnae situacao_receita referencias entrega modo_solicitado prazo_solicitado

-- ---------- Abrir solicitação ----------
-- p: campos de _cli_dados + tipo, doc, vendedor_id (só cadastro), documentos (títulos incluídos), motivo,
--    codigo_sig_anterior, vendedor_sig_anterior, dados_receita.
create or replace function public.cli_criar_solicitacao(p jsonb) returns uuid
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('vendedor', 'cadastro');
  v_tipo public.cli_tipo := case when p ->> 'tipo' = 'PF' then 'PF' else 'PJ' end;
  v_doc text := regexp_replace(upper(coalesce(p ->> 'doc', '')), '[^A-Z0-9]', '', 'g');
  v_motivo text := coalesce(nullif(p ->> 'motivo', ''), 'novo');
  v_fiscal boolean := coalesce((select valor from public.cli_config where chave = 'etapa_fiscal'), 'sim') = 'sim';
  d jsonb;
  r public.cli_solicitacoes;
  v_vendedor public.cli_usuario := u;
  v_incluidos text[] := '{}';
  v_titulo text;
  dup public.cli_solicitacoes;
  s public.cli_solicitacoes;
begin
  if not public.cli_doc_valido(v_tipo, v_doc) then
    raise exception '% inválido. Confira os números.', case when v_tipo = 'PF' then 'CPF' else 'CNPJ' end;
  end if;
  if v_motivo not in ('novo', 'atualizacao', 'recriacao') then raise exception 'Motivo da solicitação inválido.'; end if;
  d := public._cli_dados(p, v_tipo);
  if v_tipo = 'PJ' and d ->> 'inscricao_estadual' = '' then
    raise exception 'Informe a inscrição estadual (ou ISENTO).';
  end if;
  if v_tipo = 'PJ' and jsonb_array_length(d -> 'referencias') < 2 then
    raise exception 'Informe duas referências comerciais (empresa e telefone).';
  end if;
  r := jsonb_populate_record(null::public.cli_solicitacoes, d);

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

  insert into public.cli_solicitacoes (etapa, vendedor_id, tipo, doc, razao, fantasia, cidade, contato, telefone, whatsapp, telefones,
    email_cliente, ramo, limite_solicitado, condicao_solicitada, compra_mensal, observacoes, fundacao, inscricao_estadual,
    inscricao_municipal, email_nfe, cep, logradouro, endereco_numero, complemento, bairro, uf, cnae, situacao_receita,
    referencias, entrega, modo_solicitado, prazo_solicitado, motivo, codigo_sig_anterior, vendedor_sig_anterior, dados_receita)
  values (case when v_fiscal then 'fiscal' else 'recebida' end::public.cli_etapa, v_vendedor.id, v_tipo, v_doc, r.razao, r.fantasia,
    r.cidade, r.contato, r.telefone, r.whatsapp, r.telefones, r.email_cliente, r.ramo, r.limite_solicitado, r.condicao_solicitada,
    r.compra_mensal, r.observacoes, r.fundacao, r.inscricao_estadual, r.inscricao_municipal, r.email_nfe, r.cep, r.logradouro,
    r.endereco_numero, r.complemento, r.bairro, r.uf, r.cnae, r.situacao_receita, r.referencias, r.entrega, r.modo_solicitado,
    r.prazo_solicitado, v_motivo,
    case when v_motivo = 'novo' then '' else public._cli_txt(p ->> 'codigo_sig_anterior', 20) end,
    case when v_motivo = 'novo' then '' else public._cli_txt(p ->> 'vendedor_sig_anterior', 80) end,
    coalesce((p ->> 'dados_receita')::boolean, false))
  returning * into s;

  if jsonb_typeof(p -> 'documentos') = 'array' then
    for v_titulo in select jsonb_array_elements_text(p -> 'documentos') loop
      v_incluidos := v_incluidos || public._cli_incluir_documento(s, u, v_titulo);
    end loop;
  end if;

  perform public._cli_hist(s.id, u, 'Solicitação aberta', concat_ws(' · ',
    case when v_vendedor.id <> u.id then 'Em nome de ' || v_vendedor.nome end,
    case s.motivo when 'atualizacao' then 'Atualização do cadastro ' || s.codigo_sig_anterior || ' do SIG'
                  when 'recriacao' then 'Recriação do cadastro ' || s.codigo_sig_anterior || ' do SIG' end,
    case when v_fiscal then 'Aguardando o Fiscal' end));
  if cardinality(v_incluidos) > 0 then
    perform public._cli_hist(s.id, u, 'Documento incluído', array_to_string(v_incluidos, ', '));
  end if;
  if v_fiscal then
    perform public._cli_sino_fiscal(s, u.id, 'Cliente para liberar',
      v_vendedor.nome || ' abriu uma solicitação de cadastro. Responda Pessoa e Tipo de contribuinte e libere.');
  else
    perform public._cli_aviso(s, u, public._cli_emails_cadastro(), 'Nova solicitação de cadastro', array[
      v_vendedor.nome || ' abriu uma solicitação de cadastro.',
      'Cliente: ' || s.razao || ' (' || s.doc || ') — ' || s.cidade,
      'Limite solicitado: ' || public.cli_moeda(s.limite_solicitado)]);
  end if;
  return s.id;
end $$;

-- ---------- Fiscal ----------
-- Solicitações que o Fiscal vê: as que esperam por ele e as que ele liberou nos últimos 60 dias.
-- Cada linha é a solicitação (colunas de cli_solicitacoes) mais vendedor_nome e fiscal_nome.
create or replace function public.cli_fiscal_solicitacoes() returns setof jsonb
  language sql stable security definer set search_path = public
as $$
  select to_jsonb(s) || jsonb_build_object('vendedor_nome', coalesce(v.nome, ''), 'fiscal_nome', coalesce(f.nome, ''))
  from public.cli_solicitacoes s
  left join public.perfis v on v.id = s.vendedor_id
  left join public.perfis f on f.id = s.fiscal_por
  where public._cli_eh_fiscal(auth.uid()) and (s.etapa = 'fiscal' or s.fiscal_em > now() - interval '60 days')
  order by (s.etapa = 'fiscal') desc, s.criada_em desc
$$;

create or replace function public.cli_fiscal_liberar(p_id uuid, p_pessoa text, p_contribuinte text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  s public.cli_solicitacoes;
  u public.cli_usuario;
  v_pessoa text := btrim(coalesce(p_pessoa, ''));
  v_contrib text := btrim(coalesce(p_contribuinte, ''));
begin
  if not public._cli_eh_fiscal(auth.uid()) then
    raise exception 'Esta ação é do Fiscal.' using errcode = '42501';
  end if;
  select p.id, coalesce(au.email, ''), p.nome, 'fiscal'::public.cli_perfil into u
  from public.perfis p join auth.users au on au.id = p.id where p.id = auth.uid();
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found then raise exception 'Solicitação não encontrada.' using errcode = 'P0002'; end if;
  if s.etapa <> 'fiscal' then raise exception 'Esta solicitação já foi liberada. Atualize a página.'; end if;
  if v_pessoa not in ('Jurídica', 'Física', 'CEI', 'Jurídica não contribuinte') then
    raise exception 'Escolha a Pessoa (Jurídica, Física, CEI ou Jurídica não contribuinte).';
  end if;
  if v_contrib not in ('Todos/CONTRB', 'Pessoa Jurídica Ltda.', 'Não Contrib PJ S/A', 'CONSUMIDOR FINAL') then
    raise exception 'Escolha o Tipo de contribuinte.';
  end if;
  update public.cli_solicitacoes set etapa = 'recebida', fiscal_pessoa = v_pessoa, fiscal_contribuinte = v_contrib,
    fiscal_por = u.id, fiscal_em = now(), atualizada_em = now()
  where id = p_id returning * into s;
  perform public._cli_hist(p_id, u, 'Liberada pelo Fiscal', 'Pessoa: ' || v_pessoa || ' · Tipo de contribuinte: ' || v_contrib);
  -- Agora sim o setor de cadastro recebe a solicitação nova (sino e e-mail).
  perform public._cli_aviso(s, u, public._cli_emails_cadastro(), 'Nova solicitação de cadastro', array[
    'O Fiscal liberou a solicitação de ' || coalesce((select nome from public.perfis where id = s.vendedor_id), 'vendedor') || '.',
    'Cliente: ' || s.razao || ' (' || s.doc || ') — ' || s.cidade,
    'Limite solicitado: ' || public.cli_moeda(s.limite_solicitado)]);
  perform public._cli_sino(s, u.id, array[s.vendedor_id], 'andamento', 'Liberada pelo Fiscal', 'O Fiscal liberou; a solicitação foi para o setor de cadastro.');
end $$;

-- ---------- Edição da ficha pelo cadastro ----------
create or replace function public.cli_editar_dados(p_id uuid, p jsonb) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  antes jsonb := to_jsonb(s);
  d jsonb;
  r public.cli_solicitacoes;
  mudou text[];
begin
  if s.etapa not in ('fiscal', 'recebida', 'em_analise', 'aguardando_documentos', 'aprovada') then
    raise exception 'Solicitação concluída não é editada.';
  end if;
  -- Só os campos de dados entram; o que não veio fica como está.
  d := public._cli_dados(antes || coalesce(p, '{}'::jsonb), s.tipo);
  select array_agg(k order by k) into mudou from jsonb_object_keys(d) k where d -> k is distinct from antes -> k;
  if mudou is null then return; end if;
  r := jsonb_populate_record(null::public.cli_solicitacoes, d);
  update public.cli_solicitacoes set razao = r.razao, fantasia = r.fantasia, cidade = r.cidade, contato = r.contato,
    telefone = r.telefone, whatsapp = r.whatsapp, telefones = r.telefones, email_cliente = r.email_cliente, ramo = r.ramo,
    limite_solicitado = r.limite_solicitado, condicao_solicitada = r.condicao_solicitada, compra_mensal = r.compra_mensal,
    observacoes = r.observacoes, fundacao = r.fundacao, inscricao_estadual = r.inscricao_estadual,
    inscricao_municipal = r.inscricao_municipal, email_nfe = r.email_nfe, cep = r.cep, logradouro = r.logradouro,
    endereco_numero = r.endereco_numero, complemento = r.complemento, bairro = r.bairro, uf = r.uf, cnae = r.cnae,
    situacao_receita = r.situacao_receita, referencias = r.referencias, entrega = r.entrega,
    modo_solicitado = r.modo_solicitado, prazo_solicitado = r.prazo_solicitado, atualizada_em = now()
  where id = p_id;
  perform public._cli_hist(p_id, u, 'Ficha editada pelo cadastro', 'Campos: ' || array_to_string(mudou, ', '));
end $$;

-- ---------- Vendedora só acompanha ----------
-- Comentário: cadastro e consulta. A vendedora fala com o cadastro só respondendo quando a solicitação volta para ela.
create or replace function public.cli_comentar(p_id uuid, p_texto text) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro', 'consulta');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  t text := public._cli_txt(p_texto, 1500);
begin
  if t = '' then raise exception 'Escreva o comentário.'; end if;
  perform public._cli_hist(p_id, u, 'Comentário', t);
  if u.perfil = 'cadastro' then
    perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Comentário do cadastro', array[t]);
  end if;
end $$;

-- Anexos: a vendedora anexa ao abrir (até 1 hora, inclusive enquanto está no Fiscal) e quando a solicitação volta.
create or replace function public.cli_pode_enviar_arquivo(p_solicitacao uuid) returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.cli_solicitacoes s
    where s.id = p_solicitacao
      and ((public.cli_meu_perfil() = 'vendedor' and s.vendedor_id = auth.uid()
            and (s.etapa = 'aguardando_documentos'
                 or (s.etapa in ('fiscal', 'recebida') and s.criada_em > now() - interval '1 hour')))
        or (public.cli_meu_perfil() = 'cadastro'
            and s.etapa in ('fiscal', 'recebida', 'em_analise', 'aguardando_documentos', 'aprovada')))
  )
$$;

-- ---------- Sino: "Retornada" e código do SIG no título ----------
create or replace function public._cli_sino(s public.cli_solicitacoes, p_autor uuid, p_ids uuid[], p_tipo text, p_titulo text, p_texto text) returns void
  language sql security definer set search_path = public
as $$
  insert into public.ag_notificacoes (usuario_id, sistema, tipo, titulo, texto, link)
  select distinct p.id, 'clientes', p_tipo,
    left(case p_tipo
           when 'pendencia' then 'Retornada: ' || p_titulo
           when 'liberado' then p_titulo || ' · código SIG ' || coalesce(nullif((select c.codigo_sig from public.cli_solicitacoes c where c.id = s.id), ''), s.codigo_sig)
           else p_titulo end || ' · ' || public.cli_codigo(s.numero), 200),
    left(s.razao || '. ' || coalesce(p_texto, ''), 600), '/clientes/' || s.id
  from public.perfis p
  where p.id = any (p_ids) and p.ativo and p.papel_clientes is not null and p.id is distinct from p_autor
$$;

-- ---------- Permissões (mesma regra da 0054) ----------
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
