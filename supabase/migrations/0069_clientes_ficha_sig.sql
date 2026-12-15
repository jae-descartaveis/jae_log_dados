-- Cadastro de Clientes: mais campos do SIG2000 escolhidos na aprovação (15/12/2026, depois do primeiro teste do robô).
-- O cadastro informa, além de modo de cobrança, prazo e vendedor (0060): Atividade (aba Parâmetros), Grau de Risco,
-- Tipo de Contribuinte e CST do Cliente (Ficha Financeira), Isento PIS/COFINS (aba Vendas) e Vencimento do Limite.
-- Ficam juntos em sig_ficha (jsonb): o robô do SIG (src/lib/clientes/planoSig.ts) leva cada um para a tela.
-- Os textos são os das listas da tela do SIG (src/lib/clientes/opcoesSig.ts); aqui só se confere formato e tamanho.

alter table public.cli_solicitacoes
  add column if not exists sig_ficha jsonb not null default '{}'::jsonb;

drop function if exists public.cli_aprovar(uuid, numeric, text, text, text, text, int);

create function public.cli_aprovar(p_id uuid, p_limite numeric, p_condicao text default '', p_parecer text default '',
  p_modo text default '', p_prazo text default '', p_vendedor int default null, p_ficha jsonb default '{}'::jsonb) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_cond text := public._cli_txt(p_condicao, 80);
  v_parecer text := public._cli_txt(p_parecer, 1500);
  v_modo text := upper(btrim(coalesce(p_modo, '')));
  v_prazo text := btrim(coalesce(p_prazo, ''));
  f jsonb := coalesce(p_ficha, '{}'::jsonb);
  v_ativ text := upper(btrim(coalesce(f ->> 'atividade', '')));
  v_grau text := upper(btrim(coalesce(f ->> 'grau_risco', '')));
  v_contrib text := btrim(coalesce(f ->> 'tipo_contribuinte', ''));
  v_cst text := btrim(coalesce(f ->> 'cst', ''));
  v_isento text := btrim(coalesce(f ->> 'isento_pis_cofins', ''));
  v_venc text := btrim(coalesce(f ->> 'vencimento_limite', ''));
begin
  if s.etapa not in ('recebida', 'em_analise', 'aguardando_documentos') then
    raise exception 'Ação indisponível na etapa atual. Atualize a página.';
  end if;
  if p_limite is null or p_limite < 0 or p_limite > 1e9 then
    raise exception 'Informe o limite de crédito aprovado (use 0 para venda só à vista).';
  end if;
  if v_modo = '' or length(v_modo) > 4 then
    raise exception 'Escolha o modo de cobrança do SIG.';
  end if;
  if v_prazo = '' or length(v_prazo) > 6 then
    raise exception 'Escolha o prazo de pagamento do SIG.';
  end if;
  if p_vendedor is null or p_vendedor < 1 or p_vendedor > 99999 then
    raise exception 'Informe o código do vendedor no SIG.';
  end if;
  if v_ativ = '' or length(v_ativ) > 40 then
    raise exception 'Escolha a atividade do cliente (aba Parâmetros do SIG).';
  end if;
  if v_grau not in ('', 'A', 'B', 'C', 'NIVEL') then
    raise exception 'Grau de risco inválido.';
  end if;
  if length(v_contrib) > 40 or length(v_cst) > 60 or v_isento not in ('', 'Sim', 'Não') then
    raise exception 'Campo da ficha do SIG inválido.';
  end if;
  if v_venc <> '' and v_venc !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Vencimento do limite inválido.';
  end if;
  if v_venc <> '' then
    perform v_venc::date;  -- data inexistente (ex.: 31/02) para aqui
  end if;
  update public.cli_solicitacoes set etapa = 'aprovada', limite_aprovado = round(p_limite, 2), condicao_aprovada = v_cond,
    sig_modo_cobranca = v_modo, sig_prazo_pagamento = v_prazo, sig_vendedor = p_vendedor,
    sig_ficha = jsonb_strip_nulls(jsonb_build_object('atividade', v_ativ, 'grau_risco', nullif(v_grau, ''),
      'tipo_contribuinte', nullif(v_contrib, ''), 'cst', nullif(v_cst, ''), 'isento_pis_cofins', nullif(v_isento, ''),
      'vencimento_limite', nullif(v_venc, ''))),
    pendencia = '', motivo_recusa = '', decidida_em = now(), decidida_por = u.id,
    responsavel_id = coalesce(responsavel_id, u.id), analise_em = coalesce(analise_em, now()), atualizada_em = now()
  where id = p_id;
  if v_parecer <> '' then
    insert into public.cli_pareceres (solicitacao_id, texto, autor_id) values (p_id, v_parecer, u.id)
    on conflict (solicitacao_id) do update set texto = excluded.texto, autor_id = excluded.autor_id, em = now();
  end if;
  perform public._cli_hist(p_id, u, 'Aprovada', 'Limite ' || public.cli_moeda(round(p_limite, 2))
    || case when v_cond <> '' then ' — ' || v_cond else '' end
    || ' · SIG: cobrança ' || v_modo || ', prazo ' || v_prazo || ', vendedor ' || p_vendedor || ', atividade ' || v_ativ);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cadastro aprovado', array[
    'Limite de crédito aprovado: ' || public.cli_moeda(round(p_limite, 2)) || case when v_cond <> '' then ' — condição: ' || v_cond else '' end,
    'O cliente ainda vai ser lançado no SIG. Você recebe outro aviso quando estiver liberado para pedido.']);
end $$;

revoke all on function public.cli_aprovar(uuid, numeric, text, text, text, text, int, jsonb) from public, anon;
grant execute on function public.cli_aprovar(uuid, numeric, text, text, text, text, int, jsonb) to authenticated;
