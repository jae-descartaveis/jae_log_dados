/**
 * Comparativo de entregas feitas por COLABORADORES PRÓPRIOS × EXTERNOS (aba Equipe).
 *
 * STATUS: preparado, aguardando a informação (pedido do usuário, 17/11/2026).
 * Caminho da informação:
 *   cadastro `colaboradores` no banco (migração 0006): nome como aparece no sistema
 *   ("MAURICIO (MARCONI)"), função (motorista/ajudante) e vínculo (proprio/externo)
 *   -> carregado em BaseDados.colaboradores
 *   -> esta função -> indicador "Próprios × externos" da aba Equipe.
 * Enquanto o cadastro estiver vazio, o indicador mostra "YY x ZZ".
 *
 * Regra provisória (a confirmar quando a informação chegar): a operação conta para o
 * vínculo do MOTORISTA, e o valor comparado é o número de entregas realizadas.
 */
import type { Entrega } from '@/lib/monitoramento/dados/tipos';
import { rotuloPessoa } from './normalizacao';

export type Vinculo = 'proprio' | 'externo';

export interface Colaborador {
  nome: string;
  funcao: 'motorista' | 'ajudante';
  vinculo: Vinculo;
}

export interface Comparativo {
  proprio: number;
  externo: number;
  semCadastro: number;
}

/** null = cadastro ainda vazio (mostrar "YY x ZZ"). */
export function comparativoVinculo(fe: Entrega[], colaboradores: Colaborador[]): Comparativo | null {
  if (!colaboradores.length) return null;
  const vinculo = new Map(colaboradores.filter((c) => c.funcao === 'motorista').map((c) => [c.nome, c.vinculo]));
  const r: Comparativo = { proprio: 0, externo: 0, semCadastro: 0 };
  for (const e of fe) {
    const v = vinculo.get(rotuloPessoa(e.motorista, e.transportadoras.motorista));
    if (v === 'proprio') r.proprio += e.realizadas;
    else if (v === 'externo') r.externo += e.realizadas;
    else r.semCadastro += e.realizadas;
  }
  return r;
}
