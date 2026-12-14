-- Cadastro de Clientes: na aprovação, o perfil Cadastro informa o que o SIG2000 exige na Ficha Financeira:
-- modo de cobrança, prazo de pagamento e código do vendedor (VEN_COD). As opções vêm das listas da tela do SIG
-- (src/lib/clientes/opcoesSig.ts); aqui só se confere o formato, porque o SIG pode ganhar opção nova.
-- O robô do SIG leva esses valores para a tela (scripts/clientes/robo-sig.ts).

alter table public.cli_solicitacoes
  add column if not exists sig_modo_cobranca text not null default '',
  add column if not exists sig_prazo_pagamento text not null default '',
  add column if not exists sig_vendedor int;

drop function if exists public.cli_aprovar(uuid, numeric, text, text);

create function public.cli_aprovar(p_id uuid, p_limite numeric, p_condicao text default '', p_parecer text default '',
  p_modo text default '', p_prazo text default '', p_vendedor int default null) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_cond text := public._cli_txt(p_condicao, 80);
  v_parecer text := public._cli_txt(p_parecer, 1500);
  v_modo text := upper(btrim(coalesce(p_modo, '')));
  v_prazo text := btrim(coalesce(p_prazo, ''));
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
  update public.cli_solicitacoes set etapa = 'aprovada', limite_aprovado = round(p_limite, 2), condicao_aprovada = v_cond,
    sig_modo_cobranca = v_modo, sig_prazo_pagamento = v_prazo, sig_vendedor = p_vendedor,
    pendencia = '', motivo_recusa = '', decidida_em = now(), decidida_por = u.id,
    responsavel_id = coalesce(responsavel_id, u.id), analise_em = coalesce(analise_em, now()), atualizada_em = now()
  where id = p_id;
  if v_parecer <> '' then
    insert into public.cli_pareceres (solicitacao_id, texto, autor_id) values (p_id, v_parecer, u.id)
    on conflict (solicitacao_id) do update set texto = excluded.texto, autor_id = excluded.autor_id, em = now();
  end if;
  perform public._cli_hist(p_id, u, 'Aprovada', 'Limite ' || public.cli_moeda(round(p_limite, 2))
    || case when v_cond <> '' then ' — ' || v_cond else '' end
    || ' · SIG: cobrança ' || v_modo || ', prazo ' || v_prazo || ', vendedor ' || p_vendedor);
  perform public._cli_aviso(s, u, array[public._cli_email_de(s.vendedor_id)], 'Cadastro aprovado', array[
    'Limite de crédito aprovado: ' || public.cli_moeda(round(p_limite, 2)) || case when v_cond <> '' then ' — condição: ' || v_cond else '' end,
    'O cliente ainda vai ser lançado no SIG. Você recebe outro aviso quando estiver liberado para pedido.']);
end $$;

revoke all on function public.cli_aprovar(uuid, numeric, text, text, text, text, int) from public, anon;
grant execute on function public.cli_aprovar(uuid, numeric, text, text, text, text, int) to authenticated;
