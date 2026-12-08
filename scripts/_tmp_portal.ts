import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
const API = 'https://nexustecnologia222840.protheus.cloudtotvs.com.br:10857/rest31';
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
(async () => {
  const { data } = await sb.from('ag_wms_token').select('token, expira_em').eq('id', 1).maybeSingle();
  if (!data || new Date(data.expira_em).getTime() - Date.now() < 120000) throw new Error('token vencido; espere o robô renovar');
  const get = async (q: Record<string, string>) => {
    const u = `${API}/nexus/v1/wms_endereco/portal?` + new URLSearchParams({ empresa: '31', filial: '0101', ...q });
    const t0 = Date.now();
    const r = await fetch(u, { headers: { Authorization: `Bearer ${data.token}` } });
    const txt = await r.text();
    console.log(JSON.stringify(q), r.status, txt.length, 'bytes', Date.now() - t0, 'ms');
    try { return JSON.parse(txt); } catch { console.log(txt.slice(0, 300)); return null; }
  };
  const status = await get({}).catch(() => null);
  const a = await get({ deposito: '101', armazem: '01', tipo: 'estoque' });
  const lista = Array.isArray(a) ? a : a?.data ?? a?.resultado ?? [];
  console.log('linhas', lista.length, 'chaves', lista[0] && Object.keys(lista[0]));
  fs.mkdirSync('dados-locais/wms', { recursive: true });
  fs.writeFileSync('dados-locais/wms/portal-101.json', JSON.stringify(a));
})().catch((e) => console.error(e.message));
