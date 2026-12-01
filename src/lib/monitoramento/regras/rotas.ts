import { chave } from './normalizacao';

/**
 * Unificação de rotas descritas da MESMA FORMA (pedido do usuário, 17/11/2026).
 * Duas grafias são a mesma rota quando, depois de tirar acentos, pontuação e expandir
 * abreviações comuns, ficam com exatamente as mesmas palavras:
 *   "JD BOTANICO" = "JARDIM BOTÂNICO"            -> unifica
 *   "ZONA SUL (LAGOA)" = "ZONA SUL LAGOA"         -> unifica
 *   "BARRA" x "BARRA OLIMPICA"                    -> NÃO unifica (palavras diferentes)
 *   "TIJUCA" x "TIJUCA/SAO CRISTOVAO"             -> NÃO unifica ("/" junta outra rota)
 * Rotas unificadas somam pedidos e realizadas, então a pontualidade & entrega é a média ponderada.
 */
const ABREVIACOES: [RegExp, string][] = [
  [/\bJD\b/g, 'JARDIM'],
  [/\bSTA\b/g, 'SANTA'],
  [/\bSTO\b/g, 'SANTO'],
  [/\bVL\b/g, 'VILA'],
  [/\bPQ\b/g, 'PARQUE'],
  [/\bPCA\b/g, 'PRACA'],
  [/\bN\s?SRA\b/g, 'NOSSA SENHORA'],
  // Decisão de 19/11/2026: JPA é Jacarepaguá ("APOIO JPA" = "JPA" = "JACAREPAGUA").
  [/\bJPA\b/g, 'JACAREPAGUA'],
  [/\bJACAREPAG\b/g, 'JACAREPAGUA'],
];

/** Rota escrita só com o começo do nome (decisão de 19/11/2026): "BARRA" sozinha é a Barra da Tijuca. */
const NOME_INTEIRO: Record<string, string> = { BARRA: 'BARRA DA TIJUCA' };

/** Chave de comparação de rota (nunca exibida). */
export function chaveRota(rota: string): string {
  let k = chave(rota)
    .replace(/[().,;:\-_]/g, ' ')
    .replace(/\s*([/+])\s*/g, '$1');
  for (const [re, sub] of ABREVIACOES) k = k.replace(re, sub);
  k = k.replace(/\s+/g, ' ').trim();
  return NOME_INTEIRO[k] ?? k;
}

/**
 * Troca, em todas as listas, cada grafia pela forma mais usada do grupo.
 * Ex.: se "JARDIM BOTANICO" aparece 5 vezes e "JD BOTANICO" 2, todas viram "JARDIM BOTANICO".
 */
export function unificarRotas(listas: { rota: string }[][], frequenciaHistorico?: Map<string, number>): void {
  // Com a frequência do histórico inteiro (vinda do banco), o nome escolhido não muda conforme o período carregado.
  const contagem = new Map<string, Map<string, number>>();
  const somar = (rota: string, n: number) => {
    const k = chaveRota(rota);
    const m = contagem.get(k) ?? new Map<string, number>();
    m.set(rota, (m.get(rota) ?? 0) + n);
    contagem.set(k, m);
  };
  if (frequenciaHistorico?.size) for (const [rota, n] of frequenciaHistorico) somar(rota, n);
  else for (const lista of listas) for (const x of lista) if (x.rota) somar(x.rota, 1);
  const nome = new Map<string, string>();
  for (const [k, m] of contagem) {
    const [melhor] = [...m].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]));
    nome.set(k, melhor[0]);
  }
  for (const lista of listas) for (const x of lista) if (x.rota) x.rota = nome.get(chaveRota(x.rota)) ?? x.rota;
}
