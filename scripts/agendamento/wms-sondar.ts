/**
 * Sondagem do WMS (passo 2 da integração, 26/11/2026). SÓ LEITURA, direto na API do Protheus (sem navegador).
 * 1) Pede o token (OAuth2, grant_type=password) com WMS_USUARIO / WMS_SENHA.
 * 2) Consulta conferencia_nf_entrada/status do dia (empresa 31, filial 0101).
 * 3) Anota, por NF: quantos produtos, quantos conferidos, menor e maior horaConf, checked, userFinaliz.
 * Nomes de fornecedor e de usuário NÃO são anotados. A senha e o token nunca são impressos.
 *
 * Uso: npx tsx --env-file=.env.local scripts/agendamento/wms-sondar.ts [AAAA-MM-DD]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API = 'https://nexustecnologia222840.protheus.cloudtotvs.com.br:10857/rest31';

async function main() {
  const dia = process.argv[2] ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const t = await fetch(`${API}/api/oauth2/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: process.env.WMS_USUARIO ?? '', password: process.env.WMS_SENHA ?? '' }),
  });
  const tok = (await t.json()) as { access_token?: string; expires_in?: number };
  console.log('token', t.status, tok.access_token ? `ok (expira em ${tok.expires_in}s)` : 'falhou');
  if (!tok.access_token) process.exit(1);

  // Formato da data: a tela manda no padrão do Protheus; testa AAAAMMDD e AAAA-MM-DD.
  for (const fmt of [dia.replace(/-/g, ''), dia]) {
    const r = await fetch(`${API}/conferencia_nf_entrada/status?empresa=31&filial=0101&dataIni=${fmt}&dataFim=${fmt}`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const corpo = await r.text();
    let nfs: Record<string, unknown>[] = [];
    try {
      nfs = JSON.parse(corpo);
    } catch {
      /* não é JSON */
    }
    console.log(`data=${fmt}`, r.status, Array.isArray(nfs) ? `${nfs.length} NF(s)` : corpo.slice(0, 120));
    if (!Array.isArray(nfs) || !nfs.length) continue;
    const porNF = nfs.map((n) => {
      const p = (n.produtos as Record<string, unknown>[]) ?? [];
      const horas = p.map((x) => String(x.horaConf ?? '')).filter(Boolean).sort();
      return {
        nf: n.NotaFiscal,
        serie: n.Serie,
        produtos: p.length,
        checked: [...new Set(p.map((x) => x.checked))],
        conferidos: horas.length,
        primeira: horas[0] ?? null,
        ultima: horas[horas.length - 1] ?? null,
        datasConf: [...new Set(p.map((x) => x.dataConf).filter(Boolean))],
        comFinaliz: p.filter((x) => x.userFinaliz).length,
        comJustif: p.filter((x) => x.justifFinaliz).length,
        camposNF: Object.keys(n).filter((k) => k !== 'produtos'),
      };
    });
    mkdirSync(resolve('dados-locais/wms'), { recursive: true });
    writeFileSync(resolve('dados-locais/wms/sondagem.json'), JSON.stringify({ em: new Date().toISOString(), dia, formatoData: fmt, porNF }, null, 2));
    console.log(JSON.stringify(porNF, null, 1));
    break;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
