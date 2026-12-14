-- Cadastro de Clientes (14/12/2026): quem analisa (perfil Cadastro) pode excluir uma solicitação, em qualquer etapa.
-- Pedido do usuário: pouco uso na prática, ajuda nos testes. A solicitação some inteira (dados, parecer, histórico,
-- documentos, avisos e os avisos do sino que levavam a ela). Os arquivos saem do Storage pelo servidor logo depois
-- (o Postgres não apaga no Storage); se isso falhar, a limpeza de órfãos da rotina diária (0062) tira em 2 dias.
-- Fica anotado em cli_descartes (sem CNPJ/CPF nem nome do cliente), com o nome de quem excluiu.

alter table public.cli_descartes drop constraint if exists cli_descartes_o_que_check;
alter table public.cli_descartes add constraint cli_descartes_o_que_check check (o_que in ('compilada', 'substituida', 'orfaos', 'excluida'));
alter table public.cli_descartes add column por_nome text not null default '';

-- Devolve os caminhos dos arquivos para o servidor apagar no Storage. p_confirmacao = código CAD-xxxx digitado.
create function public.cli_excluir(p_id uuid, p_confirmacao text) returns text[]
  language plpgsql security definer set search_path = public
as $$
declare
  u public.cli_usuario := public._cli_exigir('cadastro');
  s public.cli_solicitacoes := public._cli_abrir(p_id, u);
  v_caminhos text[];
  v_bytes bigint;
begin
  if upper(btrim(coalesce(p_confirmacao, ''))) <> public.cli_codigo(s.numero) then
    raise exception 'Digite % para confirmar a exclusão.', public.cli_codigo(s.numero);
  end if;
  select coalesce(array_agg(caminho), '{}'), coalesce(sum(tamanho), 0) into v_caminhos, v_bytes
  from public.cli_arquivos where solicitacao_id = p_id;
  insert into public.cli_descartes (o_que, numero, tipo, etapa, codigo_sig, concluida_em, qtd_arquivos, bytes, por_nome)
  values ('excluida', s.numero, s.tipo, s.etapa, s.codigo_sig, (public.cli_guarda(s)).concluida_em, cardinality(v_caminhos), v_bytes, u.nome);
  delete from public.ag_notificacoes where sistema = 'clientes' and link = '/clientes/' || p_id;
  delete from public.cli_solicitacoes where id = p_id;
  return v_caminhos;
end $$;

revoke all on function public.cli_excluir(uuid, text) from anon, public;
grant execute on function public.cli_excluir(uuid, text) to authenticated;
