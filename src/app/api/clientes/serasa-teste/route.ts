import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { serasaAmbiente, testarSerasaHomologacao } from '@/lib/clientes/credito/fontes';

/**
 * Teste da integração Serasa em HOMOLOGAÇÃO (18/12/2026). Fora do login, protegida por AGENTE_TESTE_TOKEN (header
 * x-teste-token). Só responde com SERASA_AMBIENTE=uat: em produção some (404), para não gerar consulta cobrada.
 * Até 5 documentos por chamada. Nunca devolve credencial.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function POST(req: Request) {
  const token = process.env.AGENTE_TESTE_TOKEN ?? '';
  if (serasaAmbiente() !== 'uat' || token.length < 32) return new NextResponse(null, { status: 404 });
  if (!igual(req.headers.get('x-teste-token') ?? '', token)) return NextResponse.json({ erro: 'Sem acesso.' }, { status: 401 });
  const corpo = (await req.json().catch(() => null)) as { docs?: unknown; relatorio?: unknown; recursos?: unknown; semParametros?: unknown } | null;
  // Para descobrir o que o contrato libera: outro relatório ou recursos opcionais (score, limite...) só neste teste.
  const teste = {
    relatorio: typeof corpo?.relatorio === 'string' ? corpo.relatorio.replace(/[^A-Z0-9_]/g, '') : undefined,
    recursos: typeof corpo?.recursos === 'string' ? corpo.recursos.replace(/[^A-Z0-9_,]/g, '') : undefined,
    semParametros: corpo?.semParametros === true,
  };
  const docs = (Array.isArray(corpo?.docs) ? corpo.docs : []).map((d) => String(d).replace(/\D/g, '')).filter((d) => d.length === 11 || d.length === 14).slice(0, 5);
  if (!docs.length) return NextResponse.json({ erro: 'Mande docs: [CNPJ ou CPF].' }, { status: 400 });
  const resultados = [];
  for (const d of docs) resultados.push(await testarSerasaHomologacao(d, d.length === 14 ? 'PJ' : 'PF', teste));
  return NextResponse.json({ ambiente: serasaAmbiente(), resultados });
}
