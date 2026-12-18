import 'server-only';
import { sessaoSig, type LinhaSig } from '@/lib/comum/sig2000';
import type { supabaseAdmin } from '@/lib/supabase/servidor';

/**
 * Aba Boletos do Cadastro de Clientes (0082, 18/12/2026). Os títulos em aberto vêm do SIG na hora (rota documentos a
 * receber, só modo de cobrança BLT): linha digitável, PIX copia e cola (boletos Itaú), vencimento e saldo.
 * Carteira = clientes com título vencido ou vencendo nos próximos N dias (cli_config boletos_dias_lembrete).
 * E-mail: Microsoft 365 (Graph, credencial de aplicativo) com o remetente liberado pela TI, em BOLETOS_REMETENTE,
 * BOLETOS_MS_TENANT_ID, BOLETOS_MS_CLIENT_ID e BOLETOS_MS_CLIENT_SECRET. Sem elas, a tela mostra o e-mail mas não envia.
 */

const DIA = 86_400_000;
const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
const num = (v: unknown) => Number(v) || 0;
const dataSig = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`;
};
/** "04-01-2027" -> ms ao meio-dia UTC. */
const lerData = (s: unknown) => {
  const m = txt(s).match(/^(\d{2})-(\d{2})-(\d{4})/);
  return m ? Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12) : null;
};
const hojeSP = () => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2], 12);
};

export interface Titulo {
  documento: string;
  parcela: string;
  emissao: string;
  vencimento: string;
  /** Negativo = vencido há N dias; 0 = vence hoje; positivo = vence em N dias. */
  dias: number;
  valor: number;
  saldo: number;
  banco: string;
  linhaDigitavel: string;
  pix: string;
  prorrogado: boolean;
  judicial: boolean;
}

export interface ClienteCarteira {
  codigo: number;
  razao: string;
  email: string;
  vendedor: number;
  titulos: Titulo[];
  vencido: number;
  aVencer: number;
  maiorAtraso: number;
}

export const emailConfigurado = () =>
  !!(process.env.BOLETOS_REMETENTE && process.env.BOLETOS_MS_TENANT_ID && process.env.BOLETOS_MS_CLIENT_ID && process.env.BOLETOS_MS_CLIENT_SECRET);

function titulo(l: LinhaSig, hoje: number): Titulo | null {
  const saldo = num(l.SALDO);
  const venc = lerData(l.VENCTO);
  if (saldo <= 0.005 || venc === null || txt(l.MODO_COBR).toUpperCase() !== 'BLT') return null;
  return {
    documento: txt(l.NUMERO),
    parcela: txt(l.PARCELA),
    emissao: txt(l.EMISSAO),
    vencimento: txt(l.VENCTO),
    dias: Math.round((venc - hoje) / DIA),
    valor: num(l.VALOR),
    saldo,
    banco: txt(l.BANCO_COD),
    linhaDigitavel: txt(l.LINHADIGITAVEL),
    pix: txt(l.EMV),
    prorrogado: /^s/i.test(txt(l.PRORROGADO)),
    judicial: Number(l.JUDICIAL) === 1,
  };
}

function agrupar(linhas: LinhaSig[], hoje: number, dias: number): ClienteCarteira[] {
  const porCliente = new Map<number, ClienteCarteira>();
  for (const l of linhas) {
    const t = titulo(l, hoje);
    if (!t || t.dias > dias) continue;
    const cod = Number(l.CLI_COD);
    const c = porCliente.get(cod) ?? { codigo: cod, razao: txt(l.CLI_RAZ), email: txt(l.CLI_EMAIL), vendedor: Number(l.VEN_COD1) || 0, titulos: [], vencido: 0, aVencer: 0, maiorAtraso: 0 };
    // O mesmo título pode vir de duas empresas na consulta; não repete.
    if (c.titulos.some((x) => x.documento === t.documento && x.parcela === t.parcela && x.banco === t.banco)) continue;
    c.titulos.push(t);
    if (t.dias < 0) {
      c.vencido += t.saldo;
      c.maiorAtraso = Math.max(c.maiorAtraso, -t.dias);
    } else c.aVencer += t.saldo;
    porCliente.set(cod, c);
  }
  for (const c of porCliente.values()) {
    c.titulos.sort((a, b) => a.dias - b.dias);
    c.vencido = Math.round(c.vencido * 100) / 100;
    c.aVencer = Math.round(c.aVencer * 100) / 100;
  }
  return [...porCliente.values()].sort((a, b) => b.maiorAtraso - a.maiorAtraso || b.vencido - a.vencido || a.razao.localeCompare(b.razao));
}

async function lerTitulos(filtro: Record<string, string>, dias: number, ateDias = dias): Promise<LinhaSig[]> {
  const hoje = hojeSP();
  const sig = await sessaoSig({ todasEmpresas: true });
  const linhas: LinhaSig[] = [];
  for (let pagina = 1; pagina <= 15; pagina++) {
    const r = await sig.pagina('financeiro_documentos_a_receber', {
      ...filtro,
      dataInicio: dataSig(hoje - 730 * DIA),
      dataFim: dataSig(hoje + ateDias * DIA),
      tipoData: 'vencto',
      liquidados: 'False',
      qtde: '2000',
      pagina: String(pagina),
    });
    linhas.push(...r.linhas);
    if (r.brutas < 2000) break;
  }
  return linhas;
}

/** Carteira: todos os clientes com boleto vencido ou vencendo nos próximos `dias` dias. */
export async function carteira(dias: number): Promise<{ clientes: ClienteCarteira[]; hoje: string }> {
  const linhas = await lerTitulos({}, dias);
  const hoje = hojeSP();
  return { clientes: agrupar(linhas, hoje, dias), hoje: dataSig(hoje) };
}

/** Um cliente: todos os boletos em aberto (vencidos e a vencer, até 1 ano à frente). */
export async function boletosDoCliente(codigo: number): Promise<ClienteCarteira | null> {
  const linhas = await lerTitulos({ clienteIni: String(codigo), clienteFim: String(codigo) }, 366);
  return agrupar(linhas, hojeSP(), 366)[0] ?? null;
}

/** Lista do dia sem os títulos (a tela abre o cliente e lê os títulos na hora). */
export type ResumoCliente = Omit<ClienteCarteira, 'titulos'> & { qtd: number };

/** Relê a carteira no SIG e grava em cli_boleto_carteira (rotina diária e botão "Atualizar agora"). */
export async function atualizarCarteira(sb: ReturnType<typeof supabaseAdmin>): Promise<{ clientes: number; gerado: string }> {
  const { data: cfg } = await sb.from('cli_config').select('valor').eq('chave', 'boletos_dias_lembrete').maybeSingle();
  const dias = Number(cfg?.valor ?? 5) || 0;
  const { clientes } = await carteira(dias);
  const resumo: ResumoCliente[] = clientes.map(({ titulos, ...c }) => ({ ...c, qtd: titulos.length }));
  const gerado = new Date().toISOString();
  const { error } = await sb.from('cli_boleto_carteira').upsert({ id: 1, dias, gerado_em: gerado, clientes: resumo }, { onConflict: 'id' });
  if (error) throw new Error(error.message);
  return { clientes: resumo.length, gerado };
}

// ---------- E-mail ----------

const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const situacao = (t: Titulo) => (t.dias < 0 ? `Vencido há ${-t.dias} dia${t.dias === -1 ? '' : 's'}` : t.dias === 0 ? 'Vence hoje' : `Vence em ${t.dias} dia${t.dias === 1 ? '' : 's'}`);

export function montarEmail(c: ClienteCarteira, titulos: Titulo[], mensagem: string): { assunto: string; html: string } {
  const vencidos = titulos.filter((t) => t.dias < 0);
  const assunto = vencidos.length
    ? `JAE Descartáveis: boleto${titulos.length > 1 ? 's' : ''} em aberto - ${c.razao}`
    : `JAE Descartáveis: lembrete de vencimento - ${c.razao}`;
  const linhas = titulos
    .map(
      (t) => `<tr>
  <td style="padding:8px;border-bottom:1px solid #e5e5e5">${esc(t.documento)}${t.parcela && t.parcela !== '1' ? `/${esc(t.parcela)}` : ''}</td>
  <td style="padding:8px;border-bottom:1px solid #e5e5e5">${esc(t.vencimento.replace(/-/g, '/'))}<br><span style="color:${t.dias < 0 ? '#b42318' : '#555'};font-size:12px">${situacao(t)}</span></td>
  <td style="padding:8px;border-bottom:1px solid #e5e5e5;text-align:right">${moeda(t.saldo)}</td>
</tr>
<tr><td colspan="3" style="padding:4px 8px 12px;border-bottom:1px solid #e5e5e5;font-size:12px;color:#333">
  Linha digitável: <span style="font-family:monospace">${esc(t.linhaDigitavel) || '-'}</span>
  ${t.pix ? `<br>PIX copia e cola: <span style="font-family:monospace;word-break:break-all">${esc(t.pix)}</span>` : ''}
</td></tr>`,
    )
    .join('\n');
  const total = titulos.reduce((s, t) => s + t.saldo, 0);
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222;max-width:680px">
<p>Olá, ${esc(c.razao)}.</p>
${mensagem.trim() ? `<p>${esc(mensagem.trim()).replace(/\n/g, '<br>')}</p>` : `<p>${vencidos.length ? 'Identificamos boleto(s) em aberto no seu cadastro.' : 'Lembramos que há boleto(s) com vencimento próximo.'} Seguem os dados para pagamento:</p>`}
<table style="border-collapse:collapse;width:100%">
<thead><tr><th style="text-align:left;padding:8px;border-bottom:2px solid #222">Documento</th><th style="text-align:left;padding:8px;border-bottom:2px solid #222">Vencimento</th><th style="text-align:right;padding:8px;border-bottom:2px solid #222">Valor</th></tr></thead>
<tbody>${linhas}</tbody>
<tfoot><tr><td colspan="2" style="padding:8px;font-weight:bold">Total</td><td style="padding:8px;text-align:right;font-weight:bold">${moeda(total)}</td></tr></tfoot>
</table>
<p style="font-size:12px;color:#555">Se o pagamento já foi feito, por favor desconsidere esta mensagem. Dúvidas: responda este e-mail.</p>
<p>JAE Ilha Descartáveis e Limpeza</p>
</div>`;
  return { assunto, html };
}

let tokenGraph: { valor: string; ate: number } | null = null;
async function tokenMicrosoft(): Promise<string> {
  if (tokenGraph && tokenGraph.ate > Date.now() + 60_000) return tokenGraph.valor;
  const corpo = new URLSearchParams({
    client_id: process.env.BOLETOS_MS_CLIENT_ID!,
    client_secret: process.env.BOLETOS_MS_CLIENT_SECRET!,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });
  const r = await fetch(`https://login.microsoftonline.com/${process.env.BOLETOS_MS_TENANT_ID}/oauth2/v2.0/token`, { method: 'POST', body: corpo, cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!r.ok || !j.access_token) throw new Error('Microsoft 365 recusou a credencial de envio (confira BOLETOS_MS_*).');
  tokenGraph = { valor: j.access_token, ate: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return j.access_token;
}

export async function enviarEmail(para: string[], assunto: string, html: string, anexos: { nome: string; pdfBase64: string }[] = []): Promise<void> {
  if (!emailConfigurado()) throw new Error('Envio de e-mail ainda não configurado (falta o remetente liberado pela TI).');
  const token = await tokenMicrosoft();
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(process.env.BOLETOS_REMETENTE!)}/sendMail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        subject: assunto,
        body: { contentType: 'HTML', content: html },
        toRecipients: para.map((address) => ({ emailAddress: { address } })),
        attachments: anexos.map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.nome, contentType: 'application/pdf', contentBytes: a.pdfBase64 })),
      },
      saveToSentItems: true,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Microsoft 365 não enviou (${r.status}): ${(await r.text()).slice(0, 200)}`);
}

/** E-mails do cadastro do SIG (pode vir mais de um, separado por ; ou ,). */
export const emailsDoCliente = (email: string) =>
  email
    .split(/[;,\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
