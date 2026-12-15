-- Cadastro de Clientes (15/12/2026): agente de análise de crédito (fase 2 do projeto do Kaique).
--
-- O agente lê a solicitação, consulta os portais (Receita, Sintegra, Serasa) e o histórico do cliente no SIG2000,
-- aplica as REGRAS desta tabela (editáveis pelo setor de cadastro, nunca escondidas num prompt), compara com as
-- decisões anteriores do setor e grava um parecer. Até a alçada, e só com o modo "automatico" ligado, ele aprova
-- sozinho; acima dela, ou com qualquer dúvida, a solicitação segue para o setor de cadastro como hoje.
--
-- O agente NUNCA recusa sozinho: a recomendação de recusa vai para uma pessoa confirmar.
-- A análise é interna, como o parecer: o vendedor não lê (RLS).

-- ---------- Configuração ----------

insert into public.cli_config (chave, valor, explicacao) values
  ('agente_modo', 'sugestao',
   'Agente de crédito: desligado = não roda; sugestao = analisa e só sugere; automatico = aprova sozinho até a alçada.'),
  ('agente_alcada', '0', 'Maior limite (R$) que o agente aprova sozinho no modo automático. 0 = nunca aprova sozinho.'),
  ('agente_confianca_minima', '0.8', 'Confiança mínima (0 a 1) do parecer para o agente aprovar sozinho.'),
  ('agente_fontes_obrigatorias', 'receita,sintegra,serasa,sig',
   'Consultas que precisam ter respondido para o agente aprovar sozinho (receita, sintegra, serasa, sig).'),
  ('agente_usuario_id', '', 'Usuário do portal que assina as ações do agente (perfil Cadastro). Sem ele o agente não aprova.'),
  ('agente_modo_cobranca', 'BLT', 'Modo de cobrança do SIG usado quando o agente aprova.'),
  ('agente_prazo_pagamento', '', 'Prazo de pagamento do SIG usado quando o agente aprova. Em branco = o agente não aprova sozinho.')
on conflict (chave) do nothing;

-- ---------- Regras ----------

create table public.cli_credito_regras (
  id bigint generated always as identity primary key,
  ordem int not null default 0,
  ativo boolean not null default true,
  tipo_cliente text not null default 'todos' check (tipo_cliente in ('PJ', 'PF', 'todos')),
  nome text not null check (char_length(nome) between 3 and 120),
  -- Fator calculado pelo agente, ex.: receita.situacao, serasa.score, sig.titulos_vencidos_valor (lista na tela).
  fator text not null check (fator ~ '^[a-z_]+\.[a-z_0-9]+$'),
  operador text not null check (operador in ('<', '<=', '>', '>=', '=', '<>', 'contem', 'vazio', 'preenchido')),
  valor text not null default '',
  -- recusar: recomenda recusa (uma pessoa confirma); analista: manda para o setor; limite_maximo: teto do limite
  -- (parametro, em R$); pontos: soma ao placar (parametro, positivo ou negativo), só informativo para o parecer.
  efeito text not null check (efeito in ('recusar', 'analista', 'limite_maximo', 'pontos')),
  parametro numeric(12, 2),
  explicacao text not null default '',
  atualizada_em timestamptz not null default now(),
  atualizada_por uuid references auth.users (id),
  check (efeito not in ('limite_maximo', 'pontos') or parametro is not null)
);

-- Regras INICIAIS sugeridas, a validar com o setor de cadastro (ajustar na tela Parâmetros, sem programação).
insert into public.cli_credito_regras (ordem, tipo_cliente, nome, fator, operador, valor, efeito, parametro, explicacao) values
  (1, 'PJ', 'CNPJ não está ativo na Receita', 'receita.situacao', '<>', 'ATIVA', 'recusar', null, 'Empresa suspensa, inapta ou baixada não compra a prazo.'),
  (2, 'PJ', 'Inscrição estadual não habilitada', 'sintegra.situacao', '=', 'nao_habilitada', 'analista', null, 'IE bloqueada impede a emissão da NF-e para contribuinte.'),
  (3, 'todos', 'Recuperação judicial ou falência', 'serasa.recuperacao_judicial', '=', 'sim', 'recusar', null, ''),
  (4, 'todos', 'Score Serasa baixo', 'serasa.score', '<', '400', 'analista', null, ''),
  (5, 'todos', 'Protestos', 'serasa.protestos_qtd', '>', '0', 'analista', null, ''),
  (6, 'todos', 'Pendências financeiras acima de R$ 5.000', 'serasa.pendencias_valor', '>', '5000', 'analista', null, ''),
  (7, 'todos', 'Já tem título vencido com a JAE', 'sig.titulos_vencidos_valor', '>', '0', 'analista', null, 'Cliente reativado com débito em aberto.'),
  (8, 'todos', 'Atrasou mais de 30 dias nos últimos 12 meses', 'sig.maior_atraso_dias', '>', '30', 'analista', null, ''),
  (9, 'todos', 'Título em cobrança judicial', 'sig.judicial', '=', 'sim', 'recusar', null, ''),
  (10, 'PJ', 'Empresa com menos de 6 meses', 'receita.idade_meses', '<', '6', 'limite_maximo', 1000, 'Empresa nova começa com limite baixo.'),
  (11, 'PJ', 'Empresa com menos de 2 anos', 'receita.idade_meses', '<', '24', 'limite_maximo', 5000, ''),
  (12, 'todos', 'Documento obrigatório sem arquivo', 'documentos.obrigatorios_faltando', '>', '0', 'analista', null, ''),
  (13, 'todos', 'Bom pagador na JAE', 'sig.pago_em_dia_pct', '>=', '95', 'pontos', 20, 'Pagou 95% ou mais dos títulos em dia nos últimos 12 meses.');

-- ---------- Análises ----------

create table public.cli_credito_analises (
  id uuid primary key default gen_random_uuid(),
  solicitacao_id uuid not null references public.cli_solicitacoes (id) on delete cascade,
  origem text not null check (origem in ('automatica', 'manual')),
  pedida_por uuid references auth.users (id),
  situacao text not null default 'rodando' check (situacao in ('rodando', 'concluida', 'erro')),
  criada_em timestamptz not null default now(),
  concluida_em timestamptz,
  -- Resposta de cada portal: [{ fonte, ok, configurada, erro, resumo, ms }]
  consultas jsonb not null default '[]',
  -- Fatores normalizados que as regras leem: { "receita.situacao": "ATIVA", "serasa.score": 712, ... }
  fatores jsonb not null default '{}',
  -- Regras avaliadas: [{ id, nome, efeito, resultado: acionada | nao_acionada | sem_dado, valor }]
  regras jsonb not null default '[]',
  -- Decisões anteriores parecidas usadas como referência: [{ numero, decisao, limite..., semelhanca }]
  casos jsonb not null default '[]',
  recomendacao text check (recomendacao in ('aprovar', 'recusar', 'analista')),
  limite_sugerido numeric(12, 2) check (limite_sugerido >= 0),
  condicao_sugerida text not null default '',
  confianca numeric(3, 2) check (confianca between 0 and 1),
  parecer text not null default '',
  -- Por que não aprovou sozinho (ou "Aprovada automaticamente").
  encaminhamento text not null default '',
  aprovada_automaticamente boolean not null default false,
  modelo text not null default '',
  erro text not null default ''
);
create index cli_credito_analises_solicitacao on public.cli_credito_analises (solicitacao_id, criada_em desc);

-- Só uma análise rodando por solicitação (o servidor ignora o segundo pedido).
create unique index cli_credito_analises_rodando on public.cli_credito_analises (solicitacao_id) where situacao = 'rodando';

-- ---------- Leitura (RLS) ----------

alter table public.cli_credito_regras enable row level security;
alter table public.cli_credito_analises enable row level security;
create policy cli_credito_regras_ler on public.cli_credito_regras for select using (public.cli_meu_perfil() in ('cadastro', 'consulta'));
create policy cli_credito_analises_ler on public.cli_credito_analises for select using (public.cli_meu_perfil() in ('cadastro', 'consulta'));
grant select on public.cli_credito_regras, public.cli_credito_analises to authenticated;

-- ---------- Regras: gravar (perfil Cadastro) ----------

-- p: { id?, ordem, ativo, tipo_cliente, nome, fator, operador, valor, efeito, parametro, explicacao }. Devolve o id.
create function public.cli_salvar_regra(p jsonb) returns bigint
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  v_id bigint := nullif(p ->> 'id', '')::bigint;
  v_param numeric := nullif(p ->> 'parametro', '')::numeric;
begin
  if v_id is null then
    insert into public.cli_credito_regras (ordem, ativo, tipo_cliente, nome, fator, operador, valor, efeito, parametro, explicacao, atualizada_por)
    values (coalesce(nullif(p ->> 'ordem', '')::int, (select coalesce(max(ordem), 0) + 1 from public.cli_credito_regras)),
      coalesce((p ->> 'ativo')::boolean, true), coalesce(nullif(p ->> 'tipo_cliente', ''), 'todos'), public._cli_txt(p ->> 'nome', 120),
      lower(btrim(p ->> 'fator')), p ->> 'operador', public._cli_txt(p ->> 'valor', 80), p ->> 'efeito', v_param,
      public._cli_txt(p ->> 'explicacao', 300), u.id)
    returning id into v_id;
  else
    -- Alteração: campo ausente no p mantém o valor atual.
    update public.cli_credito_regras set
      ordem = case when p ? 'ordem' then (p ->> 'ordem')::int else ordem end,
      ativo = case when p ? 'ativo' then (p ->> 'ativo')::boolean else ativo end,
      tipo_cliente = case when p ? 'tipo_cliente' then p ->> 'tipo_cliente' else tipo_cliente end,
      nome = case when p ? 'nome' then public._cli_txt(p ->> 'nome', 120) else nome end,
      fator = case when p ? 'fator' then lower(btrim(p ->> 'fator')) else fator end,
      operador = case when p ? 'operador' then p ->> 'operador' else operador end,
      valor = case when p ? 'valor' then public._cli_txt(p ->> 'valor', 80) else valor end,
      efeito = case when p ? 'efeito' then p ->> 'efeito' else efeito end,
      parametro = case when p ? 'parametro' then v_param else parametro end,
      explicacao = case when p ? 'explicacao' then public._cli_txt(p ->> 'explicacao', 300) else explicacao end,
      atualizada_em = now(), atualizada_por = u.id
    where id = v_id;
    if not found then raise exception 'Regra não encontrada.'; end if;
  end if;
  return v_id;
exception
  when check_violation or not_null_violation then raise exception 'Regra incompleta: confira o fator, a comparação, o efeito e o valor do efeito.';
  when invalid_text_representation then raise exception 'Valor inválido. Use só números no valor do efeito.';
end $$;

-- ---------- Ações do agente (só o servidor, com a chave secreta) ----------

create function public._cli_agente_cfg(p_chave text) returns text
  language sql stable security definer set search_path = public
as $$ select coalesce((select valor from public.cli_config where chave = p_chave), '') $$;

-- Usuário que assina pelo agente: precisa existir, estar ativo e ser do perfil Cadastro.
create function public._cli_agente_usuario() returns public.cli_usuario
  language plpgsql stable security definer set search_path = public
as $$
declare u public.cli_usuario;
begin
  begin
    u := public._cli_usuario(nullif(public._cli_agente_cfg('agente_usuario_id'), '')::uuid);
  exception when invalid_text_representation then return null;
  end;
  if u.id is null or u.perfil <> 'cadastro' then return null; end if;
  return u;
end $$;

-- Registra no histórico o resultado da análise (texto curto: o vendedor também lê o histórico). Sem usuário do
-- agente configurado, não grava (devolve false).
create function public._cli_agente_registrar(p_id uuid, p_detalhe text) returns boolean
  language plpgsql security definer set search_path = public
as $$
declare u public.cli_usuario := public._cli_agente_usuario();
begin
  if u.id is null then return false; end if;
  insert into public.cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe)
  values (p_id, u.id, 'Agente de crédito', 'cadastro', 'Análise de crédito', public._cli_txt(p_detalhe, 300));
  return true;
end $$;

-- Aprovação pelo agente. O banco confere de novo tudo o que importa (modo, alçada, etapa, Ficha do SIG), para uma
-- falha no servidor nunca aprovar além do combinado. Só solicitação ainda RECEBIDA: se uma pessoa já pegou, é dela.
-- p_ficha: os mesmos campos da Ficha do SIG da aprovação manual (0069/0070); atividade é obrigatória.
create function public._cli_agente_aprovar(p_id uuid, p_analise uuid, p_limite numeric, p_condicao text, p_parecer text,
  p_modo text, p_prazo text, p_vendedor int, p_ficha jsonb) returns boolean
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_agente_usuario();
  s public.cli_solicitacoes;
  v_alcada numeric;
  v_cond text := public._cli_txt(p_condicao, 80);
  v_modo text := upper(btrim(coalesce(p_modo, '')));
  v_prazo text := btrim(coalesce(p_prazo, ''));
  f jsonb := coalesce(p_ficha, '{}'::jsonb);
  v_ativ text := upper(btrim(coalesce(f ->> 'atividade', '')));
  v_contrib text := btrim(coalesce(f ->> 'tipo_contribuinte', ''));
  v_cst text := btrim(coalesce(f ->> 'cst', ''));
  v_grupo text := btrim(coalesce(f ->> 'grupo_clientes', ''));
begin
  if u.id is null then raise exception 'Agente sem usuário configurado (agente_usuario_id).'; end if;
  if public._cli_agente_cfg('agente_modo') <> 'automatico' then raise exception 'Agente fora do modo automático.'; end if;
  begin
    v_alcada := public._cli_agente_cfg('agente_alcada')::numeric;
  exception when others then v_alcada := 0;
  end;
  if p_limite is null or p_limite < 0 or p_limite > coalesce(v_alcada, 0) then
    raise exception 'Limite acima da alçada do agente.';
  end if;
  if v_modo = '' or length(v_modo) > 4 or v_prazo = '' or length(v_prazo) > 6 or p_vendedor is null or p_vendedor < 1 then
    raise exception 'Ficha do SIG incompleta para o agente aprovar.';
  end if;
  if v_ativ = '' or length(v_ativ) > 40 or length(v_contrib) > 40 or length(v_cst) > 60
     or (v_grupo <> '' and v_grupo !~ '^[1-9][0-9]{0,4}$') then
    raise exception 'Ficha do SIG incompleta para o agente aprovar.';
  end if;
  select * into s from public.cli_solicitacoes where id = p_id for update;
  if not found or s.etapa <> 'recebida' then return false; end if;
  if not exists (select 1 from public.cli_credito_analises a where a.id = p_analise and a.solicitacao_id = p_id) then
    raise exception 'Análise não encontrada.';
  end if;

  update public.cli_solicitacoes set etapa = 'aprovada', limite_aprovado = round(p_limite, 2), condicao_aprovada = v_cond,
    sig_modo_cobranca = v_modo, sig_prazo_pagamento = v_prazo, sig_vendedor = p_vendedor,
    sig_ficha = jsonb_strip_nulls(jsonb_build_object('atividade', v_ativ, 'tipo_contribuinte', nullif(v_contrib, ''),
      'cst', nullif(v_cst, ''), 'grupo_clientes', nullif(v_grupo, ''))),
    pendencia = '', motivo_recusa = '', decidida_em = now(), decidida_por = u.id, responsavel_id = u.id,
    analise_em = now(), atualizada_em = now()
  where id = p_id;
  insert into public.cli_pareceres (solicitacao_id, texto, autor_id) values (p_id, public._cli_txt(p_parecer, 1500), u.id)
  on conflict (solicitacao_id) do update set texto = excluded.texto, autor_id = excluded.autor_id, em = now();
  update public.cli_credito_analises set aprovada_automaticamente = true where id = p_analise;
  insert into public.cli_historico (solicitacao_id, autor_id, autor_nome, perfil, evento, detalhe)
  values (p_id, u.id, 'Agente de crédito', 'cadastro', 'Aprovada', 'Aprovada automaticamente. Limite ' || public.cli_moeda(round(p_limite, 2))
    || case when v_cond <> '' then ' — ' || v_cond else '' end || ' · SIG: cobrança ' || v_modo || ', prazo ' || v_prazo || ', vendedor ' || p_vendedor || ', atividade ' || v_ativ);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cadastro aprovado', array[
    'Limite de crédito aprovado: ' || public.cli_moeda(round(p_limite, 2)) || case when v_cond <> '' then ' — condição: ' || v_cond else '' end,
    'O cliente ainda vai ser lançado no SIG. Você recebe outro aviso quando estiver liberado para pedido.']);
  return true;
end $$;

-- ---------- Permissões (mesmo padrão da 0059) ----------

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
    execute 'grant execute on function public._cli_agente_aprovar(uuid, uuid, numeric, text, text, text, text, int, jsonb) to service_role';
    execute 'grant execute on function public._cli_agente_registrar(uuid, text) to service_role';
    execute 'grant all on public.cli_credito_analises, public.cli_credito_regras to service_role';
  end if;
end $$;
