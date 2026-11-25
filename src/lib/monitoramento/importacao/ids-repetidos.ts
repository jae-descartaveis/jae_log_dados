/**
 * ID de carga repetido no mesmo dia com dados diferentes = erro de digitação (REGRAS, regra 49).
 * Decisão de 19/11/2026: os IDs são sequenciais, então o número que "pulou" na sequência é o certo.
 *
 * Para cada grupo (mesmo dia + mesmo ID, linhas diferentes):
 *  1. Quem fica com o ID original: a linha cujo nº de pedidos bate com o romaneio do Fusion; sem
 *     Fusion, decide a posição do número livre (abaixo).
 *  2. A outra linha recebe:
 *     - o vizinho livre, se só UM de ID−1 / ID+1 estiver livre em todo o histórico
 *       (ID−1 livre: a 1ª linha é a ID−1; ID+1 livre: a 2ª linha é a ID+1);
 *     - senão (os dois livres ou nenhum), o mesmo número com um dígito a mais: ID + "1" (depois "2"...).
 *  3. Estável: se o banco já tem, no mesmo dia, uma operação com um desses IDs candidatos e a mesma
 *     placa e rota, ela é reaproveitada (reimportar o mesmo arquivo não gera IDs diferentes).
 * Linhas idênticas em tudo contam uma vez só.
 */
import type { Aviso, Entrega } from '@/lib/monitoramento/dados/tipos';

export interface ContextoIds {
  /** IDs de carga já usados (no arquivo e no banco), para saber quais vizinhos estão livres. */
  usados: Set<string>;
  /** Pedidos de cada romaneio no Fusion: chave "data|id". */
  pedidosNoFusion: Map<string, number>;
  /** Operações já gravadas com IDs candidatos: chave "data|id" -> "placa|rota". */
  jaGravadas: Map<string, string>;
}

const assinatura = (e: Entrega) => `${e.veiculo}|${e.rota}`;
const igual = (a: Entrega, b: Entrega) => JSON.stringify(a) === JSON.stringify(b);

/** IDs que a correção pode consultar no banco (vizinhos e sufixos), para o chamador buscar antes. */
export function idsCandidatos(entregas: Entrega[]): string[] {
  const out = new Set<string>();
  for (const g of grupos(entregas).values()) {
    if (g.length < 2 || !/^\d+$/.test(g[0].idCarga)) continue;
    const x = Number(g[0].idCarga);
    [x - 1, x + 1].forEach((n) => out.add(String(n)));
    for (let i = 1; i <= 3; i++) out.add(`${g[0].idCarga}${i}`);
    out.add(g[0].idCarga);
  }
  return [...out];
}

function grupos(entregas: Entrega[]) {
  const m = new Map<string, Entrega[]>();
  for (const e of entregas) {
    if (!e.idCarga) continue;
    const k = `${e.data}|${e.idCarga}`;
    m.set(k, [...(m.get(k) ?? []), e]);
  }
  return m;
}

export function corrigirIdsRepetidos(entregas: Entrega[], ctx: ContextoIds): { entregas: Entrega[]; avisos: Aviso[] } {
  const avisos: Aviso[] = [];
  const saida: Entrega[] = [];
  const tratados = new Set<string>();
  const porGrupo = grupos(entregas);

  for (const e of entregas) {
    const k = `${e.data}|${e.idCarga}`;
    const g = porGrupo.get(k);
    if (!g || g.length < 2) {
      saida.push(e);
      continue;
    }
    if (tratados.has(k)) continue;
    tratados.add(k);

    // Linhas idênticas em tudo: uma só.
    const distintas = g.filter((x, i) => g.findIndex((y) => igual(x, y)) === i);
    if (distintas.length < g.length) {
      avisos.push({ aba: 'operações', linha: 0, tipo: 'duplicada', mensagem: `ID ${e.idCarga} (${e.data}) repetido com os mesmos dados; contado uma vez.` });
    }
    if (distintas.length === 1 || !/^\d+$/.test(e.idCarga)) {
      saida.push(...(distintas.length === 1 ? distintas : distintas.slice(-1)));
      if (distintas.length > 1) avisos.push({ aba: 'operações', linha: 0, tipo: 'duplicada', mensagem: `ID ${e.idCarga} repetido em ${e.data}; vale a última linha.` });
      continue;
    }

    const x = Number(e.idCarga);
    const todosCandidatos = [String(x - 1), String(x + 1), ...[1, 2, 3].map((i) => `${e.idCarga}${i}`)];
    // IDs que a própria correção já gravou para estas linhas (mesma placa e rota) contam como livres:
    // assim a reimportação chega exatamente ao mesmo resultado.
    const deste = new Set(
      todosCandidatos.filter((c) => {
        const s = ctx.jaGravadas.get(`${e.data}|${c}`);
        return s !== undefined && distintas.some((l) => assinatura(l) === s);
      }),
    );
    const livre = (n: string) => !ctx.usados.has(n) || deste.has(n);
    const vizinhos = [String(x - 1), String(x + 1)].filter(livre);

    // 1. Quem fica com o ID original.
    const noFusion = ctx.pedidosNoFusion.get(k);
    const batem = noFusion === undefined ? [] : distintas.filter((l) => l.pedidos === noFusion);
    let dona: Entrega;
    if (batem.length === 1) dona = batem[0];
    else if (vizinhos.length === 1 && vizinhos[0] === String(x - 1)) dona = distintas[distintas.length - 1]; // a 1ª linha é a ID−1
    else dona = distintas[0]; // a 2ª linha é a ID+1 (ou recebe o sufixo)
    saida.push(dona);
    ctx.usados.add(e.idCarga);

    // 2. As demais recebem um ID novo.
    let sufixo = 1;
    for (const l of distintas.filter((d) => d !== dona)) {
      // 3. Estável: candidato já gravado no banco com a mesma placa e rota.
      const reaproveitado = todosCandidatos.find((c) => deste.has(c) && ctx.jaGravadas.get(`${e.data}|${c}`) === assinatura(l) && !saida.some((s) => s.data === e.data && s.idCarga === c));
      // Confirmado pelo Fusion: romaneio vizinho livre com o mesmo nº de pedidos desta linha.
      const confirmados = vizinhos.filter((c) => livre(c) && ctx.pedidosNoFusion.get(`${e.data}|${c}`) === l.pedidos);
      let novo: string;
      let motivo: string;
      if (reaproveitado) {
        novo = reaproveitado;
        motivo = 'mesmo ID já usado antes para esta operação';
      } else if (confirmados.length === 1) {
        novo = confirmados[0];
        motivo = `o romaneio ${novo} do Fusion tem ${l.pedidos} pedido(s), como esta linha`;
      } else if (vizinhos.length === 1 && livre(vizinhos[0])) {
        novo = vizinhos[0];
        motivo = `o ${novo} é o único número livre vizinho na sequência`;
      } else {
        while (ctx.usados.has(`${e.idCarga}${sufixo}`)) sufixo++;
        novo = `${e.idCarga}${sufixo}`;
        motivo = vizinhos.length ? 'mais de um número livre na sequência, não ficou claro qual é' : 'nenhum número livre vizinho';
      }
      ctx.usados.add(novo);
      saida.push({ ...l, idCarga: novo });
      avisos.push({
        aba: 'operações',
        linha: 0,
        tipo: 'duplicada',
        mensagem: `ID ${e.idCarga} repetido em ${e.data} (${dona.rota} e ${l.rota}): ${l.rota} (${l.veiculo}, ${l.pedidos} ped.) recebeu o ID ${novo} (${motivo}).${batem.length === 1 ? ` O romaneio ${e.idCarga} do Fusion tem ${noFusion} pedidos, como ${dona.rota}.` : ''}`,
      });
    }
  }
  return { entregas: saida, avisos };
}
