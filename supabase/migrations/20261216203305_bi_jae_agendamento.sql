-- Copia do historico do Supabase: migracao do BI Vendas aplicada direto no banco em 16/12/2026 (ja esta no ar).
-- A chave publica (anon) foi trocada por <CHAVE_ANON>: para recriar num banco novo, preencher antes.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function bi.chamar_sync() returns void language sql security definer set search_path = bi, extensions, public as $$
  select net.http_post(
    url := 'https://qnkuinphcjhtnrnjwoxq.supabase.co/functions/v1/bi-sig-sync',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <CHAVE_ANON>'),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000);
$$;
revoke all on function bi.chamar_sync() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname like 'bi-%';
-- 06:30 BRT (09:30 UTC) sincroniza dias; repete 3x para dar tempo de revisão + clientes; 06:50 BRT recalcula o BI
select cron.schedule('bi-sync-1', '30 9 * * *', $$select bi.chamar_sync()$$);
select cron.schedule('bi-sync-2', '34 9 * * *', $$select bi.chamar_sync()$$);
select cron.schedule('bi-sync-3', '38 9 * * *', $$select bi.chamar_sync()$$);
select cron.schedule('bi-gerar', '50 9 * * *', $$select bi.gerar_bi()$$);
