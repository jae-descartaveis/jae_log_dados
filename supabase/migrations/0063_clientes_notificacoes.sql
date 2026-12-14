-- Cadastro de Clientes (14/12/2026): notificações no sino da barra superior (mesma tabela ag_notificacoes do
-- Agendamento e do Fiscal, com sistema = 'clientes'). Pedido do usuário: quem analisa e cadastra recebe as
-- solicitações novas e as respostas das vendedoras; a vendedora recebe o andamento e o aviso final (aprovado com
-- limite e condição, recusado com motivo, liberado para pedido com o código do SIG).
--
-- Ligação: toda ação que já enfileirava e-mail chama _cli_aviso; agora ela também grava no sino de cada
-- destinatário que é usuário ativo do módulo. O andamento que não tinha e-mail (análise iniciada, reaberta) vem de
-- um gatilho na mudança de etapa. Quem fez a ação nunca é avisado da própria ação.

alter table ag_notificacoes drop constraint if exists ag_notificacoes_sistema_check;
alter table ag_notificacoes add constraint ag_notificacoes_sistema_check check (sistema in ('agendamento', 'fiscal', 'clientes'));

-- Grava no sino de cada pessoa (ativa, com acesso ao módulo), menos quem fez a ação.
create function public._cli_sino(s public.cli_solicitacoes, p_autor uuid, p_ids uuid[], p_tipo text, p_titulo text, p_texto text) returns void
  language sql security definer set search_path = public
as $$
  insert into public.ag_notificacoes (usuario_id, sistema, tipo, titulo, texto, link)
  select distinct p.id, 'clientes', p_tipo, left(p_titulo || ' · ' || public.cli_codigo(s.numero), 200),
    left(s.razao || '. ' || coalesce(p_texto, ''), 600), '/clientes/' || s.id
  from public.perfis p
  where p.id = any (p_ids) and p.ativo and p.papel_clientes is not null and p.id is distinct from p_autor
$$;

-- Mesma assinatura da 0054: continua enfileirando o e-mail e agora também avisa no sino.
create or replace function public._cli_aviso(s public.cli_solicitacoes, u public.cli_usuario, p_para text[], p_titulo text, p_linhas text[]) returns void
  language plpgsql security definer set search_path = public
as $$
declare
  para text[];
  v_tipo text := case p_titulo
    when 'Nova solicitação de cadastro' then 'nova'
    when 'Comentário do vendedor' then 'comentario'
    when 'Comentário do cadastro' then 'comentario'
    when 'O cadastro pediu documentos ou correções' then 'pendencia'
    when 'O vendedor respondeu a pendência' then 'resposta'
    when 'Cadastro aprovado' then 'aprovado'
    when 'Cadastro recusado' then 'recusado'
    when 'Cliente liberado para pedido' then 'liberado'
    else 'andamento' end;
  ids uuid[];
begin
  -- Sino. Solicitação nova vai para todo o setor de cadastro (a lista de e-mails dos Parâmetros pode ter endereços
  -- de fora do portal); o resto vai para quem recebe o e-mail.
  if v_tipo = 'nova' then
    select array_agg(p.id) into ids from public.perfis p where p.ativo and p.papel_clientes = 'admin';
  else
    select array_agg(p.id) into ids from public.perfis p join auth.users au on au.id = p.id
    where lower(au.email) in (select lower(e) from unnest(p_para) e where e is not null);
  end if;
  if ids is not null then
    perform public._cli_sino(s, u.id, ids, v_tipo, p_titulo, array_to_string(p_linhas, ' '));
  end if;
  -- E-mail (fila; o envio entra quando o serviço for definido).
  select array_agg(distinct e) into para from unnest(p_para) e where e is not null and e <> '' and e <> u.email;
  if para is null then return; end if;
  insert into public.cli_avisos (solicitacao_id, destinatarios, assunto, linhas)
  values (s.id, para, left(p_titulo || ' — ' || public.cli_codigo(s.numero) || ' (' || s.razao || ')', 200), p_linhas);
end $$;

-- Andamento sem e-mail: o cadastro começou a analisar ou reabriu. Avisa a vendedora.
create function public._cli_sino_etapa() returns trigger
  language plpgsql security definer set search_path = public
as $$
declare v_resp text := coalesce((select nome from public.perfis where id = new.responsavel_id), 'O cadastro');
begin
  if new.etapa = 'em_analise' and old.etapa = 'recebida' then
    perform public._cli_sino(new, auth.uid(), array[new.vendedor_id], 'andamento', 'Em análise', v_resp || ' começou a analisar a solicitação.');
  elsif new.etapa = 'em_analise' and old.etapa in ('aprovada', 'recusada') then
    perform public._cli_sino(new, auth.uid(), array[new.vendedor_id], 'andamento', 'Solicitação reaberta', v_resp || ' reabriu a solicitação para nova análise.');
  end if;
  return null;
end $$;

create trigger cli_sino_etapa after update of etapa on public.cli_solicitacoes
  for each row when (old.etapa is distinct from new.etapa) execute function public._cli_sino_etapa();

-- Limpeza diária (rotina da 0062): também tira do sino os avisos do módulo com mais de 90 dias.
create or replace function public._cli_limpar_avisos() returns int
  language plpgsql security definer set search_path = public
as $$
declare n int; m int;
begin
  delete from public.cli_avisos where enviado_em < now() - interval '90 days';
  get diagnostics n = row_count;
  delete from public.ag_notificacoes where sistema = 'clientes' and criado_em < now() - interval '90 days';
  get diagnostics m = row_count;
  return n + m;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as assinatura from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('_cli_sino', '_cli_aviso', '_cli_sino_etapa', '_cli_limpar_avisos') loop
    execute format('revoke all on function %s from anon, public, authenticated', f.assinatura);
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public._cli_limpar_avisos() to service_role';
  end if;
end $$;
