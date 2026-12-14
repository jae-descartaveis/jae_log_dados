-- Cadastro de Clientes: prazos de guarda dobrados (decisão de 14/12/2026). Os documentos ficam num espaço próprio do
-- Storage, com 100 GB no plano Pro, e hoje quase nada está guardado: a guarda passa de 90 para 180 dias. Revisar
-- conforme o volume acumular.
--   * Compilação: 180 dias depois da conclusão (era 90).
--   * Avisos de e-mail enviados e avisos do sino do módulo: saem com 180 dias (era 90).
--   * Arquivo enviado sem registro (envio abandonado) continua saindo em 2 dias: é lixo técnico, não guarda.

create or replace function public.cli_guarda(s public.cli_solicitacoes, out concluida_em timestamptz, out compilar_em timestamptz)
  language sql stable
as $$
  select c, c + interval '180 days'
  from (select case s.etapa
                 when 'recusada' then coalesce(s.decidida_em, s.atualizada_em)
                 when 'cadastrada_sig' then coalesce(s.cadastrada_em, s.atualizada_em)
               end as c) x
$$;

create or replace function public._cli_compilar(p_id uuid, p_caminhos text[]) returns int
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
    raise exception 'CAD-% ainda não chegou à data de compilar.', s.numero;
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

create or replace function public._cli_limpar_avisos() returns int
  language plpgsql security definer set search_path = public
as $$
declare n int; m int;
begin
  delete from public.cli_avisos where enviado_em < now() - interval '180 days';
  get diagnostics n = row_count;
  delete from public.ag_notificacoes where sistema = 'clientes' and criado_em < now() - interval '180 days';
  get diagnostics m = row_count;
  return n + m;
end $$;
