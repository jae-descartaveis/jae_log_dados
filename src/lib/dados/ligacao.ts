import type { Devolucao, Entrega } from './tipos';
import { chaveRota } from '@/lib/regras/rotas';

const placa = (v: string) => (v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const IGNORAR = new Set(['AJU', 'AGR', 'MOT']);
const palavras = (v: string) =>
  (v || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Z]+/)
    .filter((w) => w.length > 3 && !IGNORAR.has(w));
const ehCancel = (d: Devolucao) => d.tratativa === 'CANCELAR';

/**
 * Liga as devoluções às operações (REGRAS §8, regra 43):
 *  1. mesmo dia + mesma placa (placa comparada sem espaço/hífen);
 *  2. se a operação tem mais cancel./reentr. do que notas ligadas: devolução do MESMO DIA cuja placa não
 *     é de nenhuma operação do dia (placa digitada diferente), com a mesma rota ou o mesmo motorista;
 *  3. o que ainda faltar aparece na operação como "sem NF na base de devoluções" (motivo não informado).
 */
export function ligarDevolucoes(ops: Entrega[], todasOps: Entrega[], devolucoes: Devolucao[]) {
  const usadas = new Set<Devolucao>();
  const aproximadas = new Set<Devolucao>();
  const porOp = ops.map((op) => {
    const devs = devolucoes.filter((d) => d.data === op.data && placa(d.veiculo) && placa(d.veiculo) === placa(op.veiculo));
    devs.forEach((d) => usadas.add(d));
    return { op, devs };
  });
  const placasDoDia = new Map<string, Set<string>>();
  for (const e of todasOps) {
    const s = placasDoDia.get(e.data) ?? new Set<string>();
    s.add(placa(e.veiculo));
    placasDoDia.set(e.data, s);
  }
  for (const x of porOp) {
    const { op } = x;
    let faltaC = op.cancelamento - x.devs.filter(ehCancel).length;
    let faltaR = op.reentrega - x.devs.filter((d) => !ehCancel(d)).length;
    if (faltaC <= 0 && faltaR <= 0) continue;
    const rotaOp = chaveRota(op.rota);
    const nomes = palavras(op.motorista);
    const candidatas = devolucoes.filter(
      (d) =>
        d.data === op.data &&
        !usadas.has(d) &&
        !placasDoDia.get(op.data)?.has(placa(d.veiculo)) &&
        (chaveRota(d.rota) === rotaOp || palavras(d.motorista).some((w) => nomes.includes(w))),
    );
    for (const d of candidatas) {
      if (ehCancel(d) ? faltaC <= 0 : faltaR <= 0) continue;
      if (ehCancel(d)) faltaC--;
      else faltaR--;
      x.devs.push(d);
      usadas.add(d);
      aproximadas.add(d);
    }
  }
  return {
    usadas,
    aproximadas,
    porOp: porOp.map((x) => ({
      ...x,
      semNfCancel: Math.max(0, x.op.cancelamento - x.devs.filter(ehCancel).length),
      semNfReent: Math.max(0, x.op.reentrega - x.devs.filter((d) => !ehCancel(d)).length),
    })),
  };
}
