/**
 * Dados ILUSTRATIVOS do Compras (04/12/2026): só para a estrutura visual enquanto os cálculos não ficam prontos
 * (dependem do cadastro da planilha). Tudo inventado e sempre igual (gerador com semente fixa): compradores,
 * itens, fornecedores e números não são da JAE. Quando os cálculos entrarem, este arquivo sai.
 */

export const POSICOES = ['RUPTURA', 'CRÍTICO', 'ATENÇÃO', 'ESTOQUE OK', 'EXCESSO', 'VENDA CASADA', 'NOVO'] as const;
export type Posicao = (typeof POSICOES)[number];

/** Cores das posições: as mesmas do artefato original (DESIGN.md: cores dos gráficos do Compras ficam como estão). */
export const COR_POSICAO: Record<Posicao, string> = {
  RUPTURA: '#c23b32',
  CRÍTICO: '#e07b2a',
  ATENÇÃO: '#e3b02f',
  'ESTOQUE OK': '#2f8a66',
  EXCESSO: '#4a6fa5',
  'VENDA CASADA': '#8b6bb1',
  NOVO: '#8a94a3',
};
/** Paleta dos compradores nos gráficos de venda (ordem do artefato). */
export const COR_SERIES = ['#17594a', '#4a6fa5', '#e07b2a', '#2f8a66', '#8b6bb1', '#e3b02f', '#c23b32'];

export const COMPRADORES = ['Comprador A', 'Comprador B', 'Comprador C', 'Comprador D', 'Comprador E', 'Comprador F'];
export const CURVAS = ['A', 'B', 'C'] as const;
export const MESES = ['Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez*'];
const FAMILIAS = ['Copos e tampas', 'Embalagens térmicas', 'Guardanapos', 'Papel toalha', 'Sacos de lixo', 'Luvas', 'Limpeza', 'Talheres', 'Filmes e bobinas', 'Higiene'];
const FORNECEDORES = ['Fornecedor Alfa', 'Fornecedor Beta', 'Fornecedor Gama', 'Fornecedor Delta', 'Fornecedor Ômega', 'Fornecedor Sigma'];

export interface ItemExemplo {
  codigo: string;
  descricao: string;
  comprador: string;
  familia: string;
  fornecedor: string;
  curva: (typeof CURVAS)[number];
  posicao: Posicao;
  estoque: number;
  pendentes: number;
  mediaDiaria: number;
  diasEstoque: number | null;
  custo: number;
  vendas: number[];
  projecao: number;
  comprar: boolean;
  atipica: '' | 'up' | 'down';
  encalhe: '' | 'ENCALHADO' | 'SEM GIRO' | 'ENTRADA ANTIGA';
  ultimaEntrada: string;
  chegada: string | null;
}

/** Gerador pseudoaleatório com semente fixa (mulberry32): os números de exemplo não mudam a cada abertura. */
function gerador(semente: number) {
  let a = semente;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function posicaoPorDias(d: number | null, estoque: number): Posicao {
  if (estoque <= 0 || (d !== null && d < 1)) return 'RUPTURA';
  if (d === null) return 'ESTOQUE OK';
  if (d < 10) return 'CRÍTICO';
  if (d < 40) return 'ATENÇÃO';
  if (d < 65) return 'ESTOQUE OK';
  return 'EXCESSO';
}

export function itensExemplo(hoje: string): ItemExemplo[] {
  const r = gerador(20261204);
  const escolher = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)];
  const itens: ItemExemplo[] = [];
  for (let n = 1; n <= 240; n++) {
    const familia = escolher(FAMILIAS);
    const curva = r() < 0.2 ? 'A' : r() < 0.5 ? 'B' : 'C';
    const base = curva === 'A' ? 800 + r() * 4000 : curva === 'B' ? 150 + r() * 800 : r() * 160;
    const semVenda = r() < 0.08;
    const vendas = MESES.map((_, i) => (semVenda && i > 1 ? 0 : Math.round(base * (0.7 + r() * 0.6) * (i === 6 ? 0.15 : 1))));
    const mediaDiaria = semVenda ? 0 : Math.round(((vendas[3] + vendas[4] + vendas[5] + vendas[6]) / 66) * 100) / 100;
    const estoque = r() < 0.07 ? 0 : Math.round(mediaDiaria * (r() * 110) + (semVenda ? 50 + r() * 400 : 0));
    const diasEstoque = mediaDiaria > 0 ? Math.round((estoque / mediaDiaria) * 10) / 10 : null;
    const especial = r();
    const posicao: Posicao = especial < 0.04 ? 'VENDA CASADA' : especial < 0.08 ? 'NOVO' : posicaoPorDias(diasEstoque, estoque);
    const pendentes = r() < 0.45 ? Math.round(mediaDiaria * (15 + r() * 40)) : 0;
    const dia = Math.floor(r() * 12) - 2;
    const chegada = pendentes > 0 && dia >= 0 ? somar(hoje, dia) : null;
    const projecao = Math.round(vendas[6] * (20 / 3) * (0.6 + r() * 0.9));
    const media6 = vendas.slice(0, 6).reduce((t, v) => t + v, 0) / 6;
    const atipica = media6 >= 10 && projecao >= media6 * 1.6 ? 'up' : media6 >= 10 && projecao <= media6 * 0.45 ? 'down' : '';
    const mesesComVenda = vendas.filter((v) => v > 0).length;
    const encalhe =
      estoque > 0 && posicao !== 'NOVO' ? (pendentes === 0 && vendas[6] === 0 && mesesComVenda < 2 ? 'ENCALHADO' : mesesComVenda <= 2 ? 'SEM GIRO' : r() < 0.04 ? 'ENTRADA ANTIGA' : '') : '';
    itens.push({
      codigo: `${String(1000 + n * 7).padStart(6, '0')}-${n % 10}`,
      descricao: `${familia.split(' ')[0].toUpperCase()} EXEMPLO ${String(n).padStart(3, '0')}`,
      comprador: COMPRADORES[n % COMPRADORES.length],
      familia,
      fornecedor: escolher(FORNECEDORES),
      curva,
      posicao,
      estoque,
      pendentes,
      mediaDiaria,
      diasEstoque,
      custo: Math.round((2 + r() * 60) * 100) / 100,
      vendas,
      projecao,
      comprar: (posicao === 'RUPTURA' || posicao === 'CRÍTICO' || posicao === 'ATENÇÃO') && (diasEstoque ?? 0) + (mediaDiaria ? pendentes / mediaDiaria : 0) < 45,
      atipica,
      encalhe,
      ultimaEntrada: somar(hoje, -Math.floor(r() * (encalhe === 'ENTRADA ANTIGA' ? 400 : 120))),
      chegada,
    });
  }
  return itens;
}

function somar(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
