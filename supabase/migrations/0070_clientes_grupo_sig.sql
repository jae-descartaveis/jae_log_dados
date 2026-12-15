-- Cadastro de Clientes: Grupo de Clientes do SIG (aba Vendas) na aprovação (15/12/2026). 2 = VAGO (sem grupo); os
-- outros são redes (ANDORRA, SPOLETO...). Para sinalizar ao analista que o CNPJ faz parte de um grupo, o portal procura
-- clientes do SIG com a mesma raiz de CNPJ (8 primeiros números: matriz e filiais) que estejam num grupo.
-- cli_sig_grupos guarda só raiz, código do cliente no SIG e grupo (sem nome nem endereço); só o servidor lê.
-- Carga: npm run robo-sig -- --atualizar-grupos (lê clientes_buscar do SIG e substitui tudo; junto com os endereços).

create table if not exists public.cli_sig_grupos (
  raiz text not null check (raiz ~ '^\d{8}$'),
  cliente int not null,
  grupo int not null,
  primary key (raiz, cliente)
);
alter table public.cli_sig_grupos enable row level security;
revoke all on public.cli_sig_grupos from anon, authenticated;


create or replace function public.cli_aprovar(p_id uuid, p_limite numeric, p_condicao text default '', p_parecer text default '',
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
  v_grupo text := btrim(coalesce(f ->> 'grupo_clientes', ''));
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
  if v_grupo <> '' and v_grupo !~ '^[1-9][0-9]{0,4}$' then
    raise exception 'Grupo de clientes inválido (código do SIG; 2 = VAGO).';
  end if;
  if v_venc <> '' then
    perform v_venc::date;  -- data inexistente (ex.: 31/02) para aqui
  end if;
  update public.cli_solicitacoes set etapa = 'aprovada', limite_aprovado = round(p_limite, 2), condicao_aprovada = v_cond,
    sig_modo_cobranca = v_modo, sig_prazo_pagamento = v_prazo, sig_vendedor = p_vendedor,
    sig_ficha = jsonb_strip_nulls(jsonb_build_object('atividade', v_ativ, 'grau_risco', nullif(v_grau, ''),
      'tipo_contribuinte', nullif(v_contrib, ''), 'cst', nullif(v_cst, ''), 'isento_pis_cofins', nullif(v_isento, ''),
      'vencimento_limite', nullif(v_venc, ''), 'grupo_clientes', nullif(v_grupo, ''))),
    pendencia = '', motivo_recusa = '', decidida_em = now(), decidida_por = u.id,
    responsavel_id = coalesce(responsavel_id, u.id), analise_em = coalesce(analise_em, now()), atualizada_em = now()
  where id = p_id;
  if v_parecer <> '' then
    insert into public.cli_pareceres (solicitacao_id, texto, autor_id) values (p_id, v_parecer, u.id)
    on conflict (solicitacao_id) do update set texto = excluded.texto, autor_id = excluded.autor_id, em = now();
  end if;
  perform public._cli_hist(p_id, u, 'Aprovada', 'Limite ' || public.cli_moeda(round(p_limite, 2))
    || case when v_cond <> '' then ' — ' || v_cond else '' end
    || ' · SIG: cobrança ' || v_modo || ', prazo ' || v_prazo || ', vendedor ' || p_vendedor || ', atividade ' || v_ativ
    || case when v_grupo not in ('', '2') then ', grupo ' || v_grupo else '' end);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cadastro aprovado', array[
    'Limite de crédito aprovado: ' || public.cli_moeda(round(p_limite, 2)) || case when v_cond <> '' then ' — condição: ' || v_cond else '' end,
    'O cliente ainda vai ser lançado no SIG. Você recebe outro aviso quando estiver liberado para pedido.']);
end $$;

revoke all on function public.cli_aprovar(uuid, numeric, text, text, text, text, int, jsonb) from public, anon;
grant execute on function public.cli_aprovar(uuid, numeric, text, text, text, text, int, jsonb) to authenticated;
