-- Copia do historico do Supabase: migracao do BI Vendas aplicada direto no banco em 16/12/2026 (ja esta no ar).

create or replace function bi.gerar_bi() returns jsonb
language plpgsql security definer set search_path = bi, public as $fn$
declare
  ini date; ate date; res jsonb; nlin bigint;
begin
  ini := (date_trunc('month', (now() at time zone 'America/Sao_Paulo')::date) - interval '3 months')::date;
  select max(dia) into ate from bi.sync_dias where status = 'ok' and dia >= ini;

  create temp table w on commit drop as
  select v.dia, v.ven_cod1, v.sup_nome, v.ven_nome, v.cli_cod, v.cli_raz, v.nfs_doc, v.multiplicador,
         v.sum_venda venda, v.sum_custo custo, v.sum_qtd qtd, coalesce(v.sum_peso,0) peso,
         -coalesce(v.dv_sum_venda,0) dev, coalesce(v.media_prazo_dias,0) * v.sum_venda pxv,
         v.pro_outro, v.pro_desc, v.grupo_cod, v.grupo_desc, v.subgrupo_cod, v.subgrupo_desc,
         v.prazo_pag, v.modo_cobr,
         case when v.for_cod in (3306,3307,3320) or v.pro_desc ~* '\y(chamex|hp)\y' then 1 else 0 end linha,
         date_trunc('month', v.dia)::date mes
  from bi.vendas_itens v join bi.sync_dias s on s.dia = v.dia and s.status = 'ok'
  where v.dia >= ini;
  select count(*) into nlin from w;

  create temp table tm on commit drop as select mes, (row_number() over (order by mes) - 1)::int mi from (select distinct mes from w) x;
  create temp table td on commit drop as select dia, (row_number() over (order by dia) - 1)::int di from (select distinct dia from w) x;

  create temp table tsup on commit drop as
    select nome, (row_number() over (order by nome) - 1)::int si from (
      select distinct coalesce(h.supervisora, lv.sup_nome, '?') nome
      from (select ven_cod1, (array_agg(sup_nome order by dia desc))[1] sup_nome from w group by 1) lv
      left join bi.ref_hier h on h.ven_cod = lv.ven_cod1) x;
  create temp table tvv on commit drop as
    select lv.ven_cod1 cod, (row_number() over (order by lv.ven_cod1) - 1)::int vi,
           coalesce(h.vendedor, lv.ven_nome) nome,
           coalesce(h.supervisora, lv.sup_nome, '?') sup,
           coalesce(h.gerente, sg.ger, 'NÃO CLASSIFICADO') ger
    from (select ven_cod1, (array_agg(ven_nome order by dia desc))[1] ven_nome, (array_agg(sup_nome order by dia desc))[1] sup_nome from w group by 1) lv
    left join bi.ref_hier h on h.ven_cod = lv.ven_cod1
    left join (select supervisora, (array_agg(gerente order by c desc))[1] ger
               from (select supervisora, gerente, count(*) c from bi.ref_hier group by 1,2) q group by 1) sg
           on sg.supervisora = lv.sup_nome;
  create temp table tger on commit drop as
    select ger nome, (row_number() over (order by ger))::int gi from (select distinct ger from tvv) x;

  create temp table cmx on commit drop as
  select c.mes, mi.mi, c.cli_cod, c.d1,
         coalesce((select (c.d1 - max(p.dia)) from bi.compras_dia p where p.cli_cod = c.cli_cod and p.dia < c.d1), 999) gap,
         (row_number() over (order by c.mes, c.cli_cod) - 1)::int cmi
  from (select mes, cli_cod, min(dia) d1 from w where cli_cod is not null group by 1,2) c
  join tm mi on mi.mes = c.mes;
  create temp table cmf on commit drop as
  select x.*, case when k.data_primeira_compra is not null and date_trunc('month', k.data_primeira_compra)::date = x.mes and x.gap = 999 then 1 else 0 end novo
  from cmx x left join bi.clientes k on k.cli_cod = x.cli_cod;

  create temp table tcli on commit drop as
  select q.cli_cod, (row_number() over (order by q.cli_cod) - 1)::int ci,
         btrim(coalesce(nullif(k.cli_raz,''), q.rz, '')) nome,
         coalesce(sg.nome, 'Sem segmento') seg,
         case when coalesce(k.gru_cli, 2) = 2 then 'Sem grupo' else coalesce(gc.nome, 'Sem grupo') end grupo,
         coalesce(k.cli_est, '') uf, coalesce(k.dat_cad::text, '') cad, coalesce(k.data_primeira_compra::text, '') pc
  from (select cli_cod, (array_agg(cli_raz order by dia desc))[1] rz from w where cli_cod is not null group by 1) q
  left join bi.clientes k on k.cli_cod = q.cli_cod
  left join bi.ref_seg sg on sg.cod = k.cli_par1
  left join bi.ref_gcli gc on gc.cod = k.gru_cli;

  create temp table tprod on commit drop as
  select pro_outro, (row_number() over (order by pro_outro) - 1)::int pi,
         (array_agg(pro_desc order by dia desc))[1] dsc, (array_agg(grupo_cod order by dia desc))[1] g, (array_agg(subgrupo_cod order by dia desc))[1] sgp, max(linha) papel
  from w where pro_outro is not null group by pro_outro;
  create temp table tgrp on commit drop as
  select grupo_cod, subgrupo_cod, (row_number() over (order by grupo_cod, subgrupo_cod) - 1)::int gi2,
         (array_agg(grupo_desc order by dia desc))[1] gd, (array_agg(subgrupo_desc order by dia desc))[1] sd
  from w group by grupo_cod, subgrupo_cod;
  create temp table tpz on commit drop as
  select w.prazo_pag cod, (row_number() over (order by w.prazo_pag) - 1)::int pz, coalesce(r.nome, w.prazo_pag) || ' (' || w.prazo_pag || ')' nome
  from (select distinct prazo_pag from w) w left join bi.ref_prazo r on r.cod = w.prazo_pag;
  create temp table tmo on commit drop as
  select w.modo_cobr cod, (row_number() over (order by w.modo_cobr) - 1)::int mo, replace(coalesce(r.nome, w.modo_cobr), chr(65533), 'Ç') nome
  from (select distinct modo_cobr from w) w left join bi.ref_modo r on r.cod = w.modo_cobr;

  res := jsonb_build_object(
    'meta', jsonb_build_object('gerado', to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), 'ate', ate::text,
        'meses', (select jsonb_agg(to_char(mes, 'YYYY-MM') order by mi) from tm),
        'dias', (select jsonb_agg(dia::text order by di) from td),
        'regra_papel', 'Fornecedor Sylvamo (3306/3307/3320) ou descrição com Chamex/HP', 'linhas', nlin),
    'vend', (select jsonb_agg(jsonb_build_array(v.cod, v.nome, s.si, g.gi,
               (select count(*) from bi.clientes k where k.ven_cod = v.cod and k.data_ultima_compra >= ate - 365)) order by v.vi)
             from tvv v join tsup s on s.nome = v.sup join tger g on g.nome = v.ger),
    'sup', (select jsonb_agg(nome order by si) from tsup),
    'ger', (select jsonb_agg(n order by o) from (select 'TODAS' n, 0 o union all select nome, gi from tger) z),
    'cli', (select jsonb_agg(jsonb_build_array(cli_cod, nome, seg, grupo, uf, cad, pc) order by ci) from tcli),
    'cm', (select jsonb_agg(jsonb_build_array(mi, c.ci, gap, novo) order by cmi) from cmf f join tcli c on c.cli_cod = f.cli_cod),
    'prod', (select jsonb_agg(jsonb_build_array(pro_outro, dsc, g, sgp, papel) order by pi) from tprod),
    'grp', (select jsonb_agg(jsonb_build_array(grupo_cod, gd, subgrupo_cod, sd) order by gi2) from tgrp),
    'prazo', (select jsonb_agg(nome order by pz) from tpz),
    'modo', (select jsonb_agg(nome order by mo) from tmo),
    't1', (select jsonb_agg(jsonb_build_array(a,b,c,d,e,f,g,h,i) order by a,b,c) from (
            select d.di a, v.vi b, w.linha c, round(sum(w.venda),2) d, round(sum(w.custo),2) e, round(sum(w.qtd),2) f, round(sum(w.peso),2) g, round(sum(w.dev),2) h, round(sum(w.pxv),2) i
            from w join td d on d.dia = w.dia join tvv v on v.cod = w.ven_cod1 group by d.di, v.vi, w.linha) q),
    'nf', (select jsonb_agg(jsonb_build_array(a,b,c,d,e) order by a,b) from (
            select d.di a, v.vi b, count(distinct w.nfs_doc) filter (where w.linha = 0) c, count(distinct w.nfs_doc) filter (where w.linha = 1) d, count(distinct w.nfs_doc) e
            from w join td d on d.dia = w.dia join tvv v on v.cod = w.ven_cod1 group by d.di, v.vi) q),
    't2', (select jsonb_agg(jsonb_build_array(a,b,c,d,e,f,g,h,i,j) order by a,b,c) from (
            select f.cmi a, v.vi b, w.linha c, round(sum(w.venda),2) d, round(sum(w.custo),2) e, round(sum(w.qtd),2) f, round(sum(w.peso),2) g, round(sum(w.dev),2) h,
                   count(distinct w.nfs_doc) i, round(coalesce(sum(w.qtd) filter (where w.multiplicador = 1 and w.qtd > 0), 0), 2) j
            from w join cmf f on f.mes = w.mes and f.cli_cod = w.cli_cod join tvv v on v.cod = w.ven_cod1 group by f.cmi, v.vi, w.linha) q),
    't3', (select jsonb_agg(jsonb_build_array(a,b,c,d,e,f,g,h,i,j) order by a,b,c) from (
            select m.mi a, p.pi b, v.vi c, round(sum(w.venda),2) d, round(sum(w.custo),2) e, round(sum(w.qtd),2) f, round(sum(w.peso),2) g, round(sum(w.dev),2) h,
                   count(distinct w.nfs_doc) i, count(distinct w.cli_cod) j
            from w join tm m on m.mes = w.mes join tprod p on p.pro_outro = w.pro_outro join tvv v on v.cod = w.ven_cod1 group by m.mi, p.pi, v.vi) q),
    't4', (select jsonb_agg(jsonb_build_array(a,b,c,d,e,f,g,h,i,j,k) order by a,b,c,d) from (
            select m.mi a, g.gi2 b, v.vi c, w.linha d, round(sum(w.venda),2) e, round(sum(w.custo),2) f, round(sum(w.qtd),2) g, round(sum(w.peso),2) h, round(sum(w.dev),2) i,
                   count(distinct w.nfs_doc) j, count(distinct w.cli_cod) k
            from w join tm m on m.mes = w.mes join tgrp g on g.grupo_cod = w.grupo_cod and g.subgrupo_cod = w.subgrupo_cod join tvv v on v.cod = w.ven_cod1
            group by m.mi, g.gi2, v.vi, w.linha) q),
    't5', (select jsonb_agg(jsonb_build_array(a,b,c,d,e,f,g,h,i,j,k,l) order by a,b,c,d,e) from (
            select m.mi a, z.pz b, o.mo c, v.vi d, w.linha e, round(sum(w.venda),2) f, round(sum(w.custo),2) g, round(sum(w.qtd),2) h, round(sum(w.peso),2) i, round(sum(w.dev),2) j,
                   round(sum(w.pxv),2) k, count(distinct w.nfs_doc) l
            from w join tm m on m.mes = w.mes join tpz z on z.cod = w.prazo_pag join tmo o on o.cod = w.modo_cobr join tvv v on v.cod = w.ven_cod1
            group by m.mi, z.pz, o.mo, v.vi, w.linha) q),
    'hist', (select dados from bi.cache where chave = 'hist')
  );
  insert into bi.cache (chave, dados, gerado_em) values ('bi', res, now())
    on conflict (chave) do update set dados = excluded.dados, gerado_em = now();
  return jsonb_build_object('linhas', nlin, 'ate', ate, 'bytes', length(res::text));
end $fn$;
revoke all on function bi.gerar_bi() from public, anon, authenticated;
