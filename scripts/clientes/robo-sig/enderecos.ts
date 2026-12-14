/**
 * Códigos de bairro e cidade do SIG2000 para o robô (14/12/2026). Ver docs/clientes/ROBO_SIG.md, "Bairro e cidade".
 *
 * A tela 1/11 pede o CÓDIGO do bairro e da cidade (ex.: 12282 SAMPAIO, 7043 RIO DE JANEIRO). O robô aprende os
 * códigos com os endereços dos clientes que já estão no SIG (rota clientes_enderecos, empresa 1), guardados em
 * dados-locais/clientes/robo/enderecos-sig.json e atualizados a cada 7 dias (leva ~3 minutos).
 *
 * Ordem de busca (a primeira que decidir vale):
 *   1. CEP exato: clientes no mesmo CEP → bairro e cidade mais frequentes.
 *   2. Cidade pelos 5 primeiros números do CEP (mesma região) e bairro pelo NOME dentro dessa cidade.
 * Só decide com folga (o mais frequente com pelo menos 70% dos casos). Sem decisão = campo fica para a lupa.
 * Depois de digitar, o robô ainda relê o nome que o SIG mostra ao lado do código e compara com a solicitação.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sessaoSig } from '../../../src/lib/comum/sig2000';

export interface EnderecoSig {
  cep: string; // só números
  bairro: string; // nome normalizado
  bai: number;
  cid: number;
  uf: string;
  rota: string;
}

export interface CodigosEndereco {
  bairroCodigo: number | null;
  cidadeCodigo: number | null;
  roteiro: string;
  /** De onde veio a decisão, para o relatório. */
  fonte: string;
}

const ARQUIVO = join(process.cwd(), 'dados-locais', 'clientes', 'robo', 'enderecos-sig.json');
const VALIDADE_MS = 7 * 86_400_000;
const POR_PAGINA = 5000;

/** Sem acento, maiúscula, espaços simples. */
export const normal = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export async function tabelaEnderecos(forcar = false, aviso: (t: string) => void = () => {}): Promise<EnderecoSig[]> {
  if (!forcar && existsSync(ARQUIVO) && Date.now() - statSync(ARQUIVO).mtimeMs < VALIDADE_MS) {
    return JSON.parse(readFileSync(ARQUIVO, 'utf8')) as EnderecoSig[];
  }
  aviso('Atualizando a tabela de bairros e cidades do SIG (uma vez por semana, ~3 minutos)...');
  const sig = await sessaoSig();
  const lista: EnderecoSig[] = [];
  for (let pagina = 1; pagina < 500; pagina++) {
    const { linhas, brutas } = await sig.pagina('clientes_enderecos', { qtde: String(POR_PAGINA), pagina: String(pagina) });
    for (const l of linhas) {
      const bai = Number(l.BAI_COD);
      const cid = Number(l.CID_COD);
      if (!bai || !cid) continue;
      lista.push({ cep: String(l.CLI_CEP ?? '').replace(/\D/g, ''), bairro: normal(String(l.CLI_BAI ?? '')), bai, cid, uf: String(l.CLI_EST ?? '').trim(), rota: String(l.ROTA_COD ?? '').trim() });
    }
    if (brutas < POR_PAGINA) break;
  }
  mkdirSync(dirname(ARQUIVO), { recursive: true });
  writeFileSync(ARQUIVO, JSON.stringify(lista), 'utf8');
  aviso(`Tabela atualizada: ${lista.length} endereço(s) de clientes.`);
  return lista;
}

/** O valor mais frequente, se tiver pelo menos `folga` dos casos. */
function maioria<T>(valores: T[], folga = 0.7): T | null {
  if (!valores.length) return null;
  const n = new Map<T, number>();
  for (const v of valores) n.set(v, (n.get(v) ?? 0) + 1);
  const [v, q] = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
  return q / valores.length >= folga ? v : null;
}

export function codigosDoEndereco(tabela: EnderecoSig[], cep: string, bairro: string, uf: string): CodigosEndereco {
  const c = cep.replace(/\D/g, '');
  const b = normal(bairro);
  const vazio: CodigosEndereco = { bairroCodigo: null, cidadeCodigo: null, roteiro: '', fonte: 'sem referência no SIG' };
  if (c.length !== 8) return { ...vazio, fonte: 'sem CEP' };

  // 1. Mesmo CEP.
  const mesmoCep = tabela.filter((x) => x.cep === c && (!uf || x.uf === uf));
  if (mesmoCep.length) {
    const par = maioria(mesmoCep.map((x) => `${x.bai}|${x.cid}`));
    if (par) {
      const [bai, cid] = par.split('|').map(Number);
      return { bairroCodigo: bai, cidadeCodigo: cid, roteiro: maioria(mesmoCep.map((x) => x.rota).filter(Boolean)) ?? '', fonte: `CEP igual em ${mesmoCep.length} cliente(s)` };
    }
  }

  // 2. Cidade pela região do CEP; bairro pelo nome dentro da cidade.
  const regiao = tabela.filter((x) => x.cep.slice(0, 5) === c.slice(0, 5) && (!uf || x.uf === uf));
  const cid = regiao.length >= 3 ? maioria(regiao.map((x) => x.cid)) : null;
  if (!cid) return vazio;
  if (!b) return { ...vazio, cidadeCodigo: cid, fonte: 'cidade pela região do CEP; bairro em branco' };
  const doBairro = tabela.filter((x) => x.cid === cid && x.bairro === b);
  const bai = maioria(doBairro.map((x) => x.bai));
  return {
    bairroCodigo: bai,
    cidadeCodigo: cid,
    roteiro: bai ? (maioria(doBairro.map((x) => x.rota).filter(Boolean)) ?? '') : '',
    fonte: bai ? `cidade pela região do CEP; bairro pelo nome (${doBairro.length} cliente(s))` : 'cidade pela região do CEP; bairro não achado pelo nome',
  };
}
