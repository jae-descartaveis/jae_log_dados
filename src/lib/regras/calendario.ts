/**
 * Calendário de operação (REGRAS §8, decisão 3):
 * - operação de SEGUNDA a SEXTA;
 * - sábados, domingos e FERIADOS NACIONAIS ficam fora;
 * - se houver dado lançado num dia fora da operação, esse dia entra nos gráficos (só ele).
 *
 * Feriados nacionais por lei (Lei 662/1949 e alterações, Lei 14.759/2023):
 * 01/01, Sexta-feira Santa, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11, 25/12.
 * Carnaval (segunda e terça) e Corpus Christi: ponto facultativo nacional, mas FORA da operação
 * (decisão de 19/11/2026). Se houver operação nesses dias, ela aparece pelas planilhas e entra.
 */

const FIXOS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

const cache = new Map<number, Map<string, string>>();

/** Feriados nacionais do ano: data ISO -> nome. */
export function feriadosNacionais(ano: number): Map<string, string> {
  let m = cache.get(ano);
  if (m) return m;
  const nomes: Record<string, string> = {
    '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência',
    '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados', '11-15': 'Proclamação da República',
    '11-20': 'Dia Nacional de Zumbi e da Consciência Negra', '12-25': 'Natal',
  };
  m = new Map(FIXOS.filter((f) => f !== '11-20' || ano >= 2024).map((f) => [`${ano}-${f}`, nomes[f]]));
  const sexta = pascoa(ano);
  sexta.setUTCDate(sexta.getUTCDate() - 2);
  m.set(sexta.toISOString().slice(0, 10), 'Sexta-feira Santa');
  // Carnaval (47 e 48 dias antes da Páscoa) e Corpus Christi (60 dias depois).
  const relPascoa = (dias: number, nome: string) => {
    const d = pascoa(ano);
    d.setUTCDate(d.getUTCDate() + dias);
    m!.set(d.toISOString().slice(0, 10), nome);
  };
  relPascoa(-48, 'Carnaval (segunda)');
  relPascoa(-47, 'Carnaval (terça)');
  relPascoa(60, 'Corpus Christi');
  cache.set(ano, m);
  return m;
}

/** true = dia normal de operação (seg a sex, fora de feriado nacional). */
export function diaDeOperacao(iso: string): boolean {
  const d = new Date(`${iso}T00:00:00Z`);
  const semana = d.getUTCDay();
  if (semana === 0 || semana === 6) return false;
  return !feriadosNacionais(d.getUTCFullYear()).has(iso);
}

/** Motivo de um dia estar fora da operação (para tooltip), ou null. */
export function motivoForaDeOperacao(iso: string): string | null {
  const d = new Date(`${iso}T00:00:00Z`);
  const f = feriadosNacionais(d.getUTCFullYear()).get(iso);
  if (f) return `Feriado: ${f}`;
  const semana = d.getUTCDay();
  return semana === 0 ? 'Domingo' : semana === 6 ? 'Sábado' : null;
}
