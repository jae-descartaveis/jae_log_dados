-- Otimização do dashboard (item 51): consultas leves para o que precisa do histórico inteiro.
-- As funções rodam com as permissões de quem chama (RLS continua valendo).

-- Datas com dados (para os seletores de dia/semana/mês e a faixa de informações).
create or replace function datas_disponiveis()
returns table (data date, operacoes bigint, devolucoes bigint)
language sql stable
as $$
  select d, sum(o)::bigint, sum(v)::bigint
  from (
    select data as d, count(*) as o, 0 as v from entregas group by data
    union all
    select data, 0, count(*) from devolucoes group by data
  ) x
  group by d
  order by d
$$;

-- Frequência de cada grafia de rota no histórico (unificação de nomes estável entre períodos).
create or replace function rotas_frequencia()
returns table (rota text, n bigint)
language sql stable
as $$
  select rota, count(*)::bigint
  from (
    select rota from entregas
    union all
    select rota from devolucoes where rota is not null and rota <> ''
  ) x
  group by rota
$$;

grant execute on function datas_disponiveis() to authenticated;
grant execute on function rotas_frequencia() to authenticated;
