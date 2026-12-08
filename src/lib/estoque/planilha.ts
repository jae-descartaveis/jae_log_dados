import * as XLSX from 'xlsx';
import { ehGalpao, erroEndereco, fmtEndereco, normalizarCodigo, type Galpao, type NovaPosicao } from './picking';

/**
 * Leitura das abas PICKING e PORTA PALETE (esta desde 08/12/2026) das planilhas "GP xx Armazenagem & Endereçamento" (07/12/2026). Roda no navegador (tela
 * Estoque → Importar: só as linhas vão ao servidor) e no terminal (scripts/estoque/importar-picking.ts).
 *
 * As colunas são achadas pelo nome do cabeçalho, porque cada galpão tem uma ordem diferente: CODIGO, DEP ou GALPÃO,
 * RUA, PRED, NIV, APT. Descrição, saldo, lado, último recebimento e as demais colunas da planilha não são lidas: vêm
 * do SIG2000 ou são calculadas.
 * Regras: posição sem código ou com "DISPONIVEL" fica disponível; endereço incompleto é descartado (com aviso);
 * código fora do formato 000000-0 vira posição disponível (com aviso); linha repetida (mesmo endereço e código) entra uma vez.
 */

const norm = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const numero = (v: unknown) => {
  const s = String(v ?? '').trim();
  return /^\d+$/.test(s) ? Number(s) : typeof v === 'number' && Number.isInteger(v) ? v : NaN;
};

/** Posição da aba PORTA PALETE (08/12/2026): endereço de pallet (níveis 1 em diante), com o produto e o status. */
export interface PosicaoPortaPalete {
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  codigo: string | null;
  /** STATUS da planilha (OCUPADO ou VAZIO). */
  status: string | null;
  lastro: number | null;
  altura: number | null;
  /** PLT da planilha. */
  plt: number | null;
}

export interface PlanilhaPicking {
  galpao: Galpao;
  linhas: NovaPosicao[];
  avisos: string[];
  disponiveis: number;
  /** Aba PORTA PALETE (só a planilha do GP 85 tem, em 08/12/2026); null quando a planilha não tem a aba. */
  portaPalete: PosicaoPortaPalete[] | null;
}

export function lerPlanilhaPicking(arquivo: ArrayBuffer | Uint8Array): PlanilhaPicking {
  const wb = XLSX.read(arquivo instanceof Uint8Array ? arquivo : new Uint8Array(arquivo), { type: 'array', bookVBA: false });
  const nomeAba = wb.SheetNames.find((n) => norm(n) === 'picking');
  if (!nomeAba) throw new Error(`O arquivo não tem a aba "PICKING" (abas: ${wb.SheetNames.join(', ')}).`);
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nomeAba], { header: 1, defval: '', raw: true });
  const iCab = matriz.findIndex((l) => norm(l[0]) === 'codigo');
  if (iCab < 0) throw new Error('Não achei o cabeçalho da aba PICKING (coluna "CODIGO").');
  const cab = matriz[iCab].map(norm);
  const col = (...nomes: string[]) => cab.findIndex((c) => nomes.includes(c));
  const c = { codigo: col('codigo'), galpao: col('dep', 'galpao'), rua: col('rua'), predio: col('pred', 'predio'), nivel: col('niv', 'nivel'), apto: col('apt', 'apto') };
  const falta = Object.entries(c).filter(([, i]) => i < 0);
  if (falta.length) throw new Error(`Faltam colunas na aba PICKING: ${falta.map(([k]) => k.toUpperCase()).join(', ')}.`);

  // O galpão do arquivo: cada planilha é de um galpão só. Linha com a coluna do galpão vazia assume o do arquivo.
  const galpoes = new Map<number, number>();
  for (const l of matriz.slice(iCab + 1)) {
    const g = numero(l[c.galpao]);
    if (!Number.isNaN(g)) galpoes.set(g, (galpoes.get(g) ?? 0) + 1);
  }
  if (!galpoes.size) throw new Error('Nenhuma linha com o galpão preenchido na aba PICKING.');
  const galpao = [...galpoes.entries()].sort((a, b) => b[1] - a[1])[0][0];
  if (!ehGalpao(galpao)) throw new Error(`Galpão ${galpao} não é um dos galpões do sistema (85, 101, 661).`);

  const avisos: string[] = [];
  const linhas: NovaPosicao[] = [];
  const vistos = new Set<string>();
  for (let i = iCab + 1; i < matriz.length; i++) {
    const l = matriz[i];
    const nLinha = i + 1;
    const codTexto = String(l[c.codigo] ?? '').trim();
    const end = { rua: numero(l[c.rua]), predio: numero(l[c.predio]), nivel: numero(l[c.nivel]), apto: numero(l[c.apto]) };
    const vazia = !codTexto && [l[c.galpao], l[c.rua], l[c.predio], l[c.nivel], l[c.apto]].every((v) => String(v ?? '').trim() === '');
    if (vazia) continue;
    const gTexto = String(l[c.galpao] ?? '').trim();
    if (gTexto && numero(gTexto) !== galpao) {
      avisos.push(`Linha ${nLinha}: galpão ${gTexto} diferente do arquivo (${galpao}); não importada.`);
      continue;
    }
    if (erroEndereco(end)) {
      avisos.push(`Linha ${nLinha}: endereço incompleto (${[l[c.galpao], l[c.rua], l[c.predio], l[c.nivel], l[c.apto]].map((v) => String(v ?? '').trim() || '?').join(' . ')})${codTexto ? `, código ${codTexto}` : ''}; não importada.`);
      continue;
    }
    let codigo: string | null = null;
    if (codTexto && !/dispon/i.test(norm(codTexto))) {
      codigo = normalizarCodigo(codTexto);
      if (!codigo) avisos.push(`Linha ${nLinha}: código "${codTexto}" fora do formato 000000-0; a posição ${fmtEndereco(end)} entra como disponível.`);
    }
    const chave = `${fmtEndereco(end)}|${codigo ?? ''}`;
    if (vistos.has(chave)) {
      avisos.push(`Linha ${nLinha}: ${fmtEndereco(end)} ${codigo ?? 'disponível'} repetida; entra uma vez.`);
      continue;
    }
    vistos.add(chave);
    linhas.push({ ...end, codigo });
  }
  if (!linhas.length) throw new Error('Nenhuma posição com endereço completo na aba PICKING.');
  const portaPalete = lerPortaPalete(wb, galpao as Galpao, avisos);
  return { galpao: galpao as Galpao, linhas, avisos, disponiveis: linhas.filter((x) => !x.codigo).length, portaPalete };
}

const numOuNulo = (v: unknown) => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/**
 * Aba PORTA PALETE (08/12/2026): DEP, RUA, PRED, NIV, AP, COD, LASTRO, ALTURA, PLT, STATUS (colunas pelo nome do
 * cabeçalho). Mesmas regras do Picking: endereço incompleto não entra; código fora do formato vira vazio (com aviso);
 * a descrição vem do SIG. A linha de outro galpão não entra.
 */
function lerPortaPalete(wb: XLSX.WorkBook, galpao: Galpao, avisos: string[]): PosicaoPortaPalete[] | null {
  const nomeAba = wb.SheetNames.find((n) => norm(n) === 'porta palete');
  if (!nomeAba) return null;
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nomeAba], { header: 1, defval: '', raw: true });
  const iCab = matriz.findIndex((l) => l.some((v) => norm(v) === 'dep') && l.some((v) => norm(v) === 'rua'));
  if (iCab < 0) {
    avisos.push('Aba PORTA PALETE sem o cabeçalho (DEP, RUA...); não importada.');
    return null;
  }
  const cab = matriz[iCab].map(norm);
  const col = (...nomes: string[]) => cab.findIndex((c) => nomes.includes(c));
  const c = { galpao: col('dep', 'galpao'), rua: col('rua'), predio: col('pred', 'predio'), nivel: col('niv', 'nivel'), apto: col('ap', 'apt', 'apto'), codigo: col('cod', 'codigo') };
  const falta = Object.entries(c).filter(([, i]) => i < 0);
  if (falta.length) {
    avisos.push(`Aba PORTA PALETE sem as colunas ${falta.map(([k]) => k.toUpperCase()).join(', ')}; não importada.`);
    return null;
  }
  const cLastro = col('lastro');
  const cAltura = col('altura');
  const cPlt = col('plt');
  const cStatus = col('status');
  const linhas: PosicaoPortaPalete[] = [];
  const vistos = new Set<string>();
  for (let i = iCab + 1; i < matriz.length; i++) {
    const l = matriz[i];
    const end = { rua: numero(l[c.rua]), predio: numero(l[c.predio]), nivel: numero(l[c.nivel]), apto: numero(l[c.apto]) };
    const codTexto = String(l[c.codigo] ?? '').trim();
    if (!codTexto && [l[c.galpao], l[c.rua], l[c.predio], l[c.nivel], l[c.apto]].every((v) => String(v ?? '').trim() === '')) continue;
    const g = numero(l[c.galpao]);
    if (!Number.isNaN(g) && g !== galpao) continue;
    if (erroEndereco(end)) {
      avisos.push(`PORTA PALETE linha ${i + 1}: endereço incompleto; não importada.`);
      continue;
    }
    let codigo: string | null = null;
    if (codTexto && !/dispon|vazio/i.test(norm(codTexto))) {
      codigo = normalizarCodigo(codTexto);
      if (!codigo) avisos.push(`PORTA PALETE linha ${i + 1}: código "${codTexto}" fora do formato 000000-0; entra sem produto.`);
    }
    const chave = `${fmtEndereco(end)}|${codigo ?? ''}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const status = cStatus >= 0 ? String(l[cStatus] ?? '').trim().toUpperCase() || null : null;
    linhas.push({ ...end, codigo, status, lastro: cLastro >= 0 ? numOuNulo(l[cLastro]) : null, altura: cAltura >= 0 ? numOuNulo(l[cAltura]) : null, plt: cPlt >= 0 ? numOuNulo(l[cPlt]) : null });
  }
  return linhas;
}
