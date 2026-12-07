'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { OpcoesReferencia, Referencia } from '@/lib/compras/tipos';
import d from '@/components/monitoramento/dashboard/dashboard.module.css';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const nomeDia = (iso: string, hoje: string) => (iso === hoje ? 'Hoje' : iso.split('-').reverse().join('/'));
const nomeMes = (m: string, hoje: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}${m === hoje.slice(0, 7) ? ' (até hoje)' : ''}`;

/**
 * Escolha do que ver no painel (07/12/2026): um dia (últimos 60 dias, que têm detalhe diário) ou um mês (posição no
 * fechamento). Vai pelo endereço (?dia= ou ?mes=), então dá para mandar o link para alguém.
 */
export function SeletorReferencia({ referencia, hoje, opcoes }: { referencia: Referencia; hoje: string; opcoes: OpcoesReferencia }) {
  const router = useRouter();
  const caminho = usePathname();
  const [carregando, iniciar] = useTransition();
  const ir = (q: string) => iniciar(() => router.push(q ? `${caminho}?${q}` : caminho));
  const dias = opcoes.dias.includes(hoje) ? opcoes.dias : [hoje, ...opcoes.dias];
  const meses = opcoes.meses.includes(hoje.slice(0, 7)) ? opcoes.meses : [hoje.slice(0, 7), ...opcoes.meses];
  const tipo = referencia.tipo;
  return (
    <>
      <div className={d.campo}>
        <span className="rotulo">Visualização{carregando ? ' · carregando...' : ''}</span>
        <div className={d.segmentado}>
          <button aria-pressed={tipo === 'dia'} disabled={carregando} onClick={() => tipo !== 'dia' && ir('')}>
            Dia
          </button>
          <button aria-pressed={tipo === 'mes'} disabled={carregando} onClick={() => tipo !== 'mes' && ir(`mes=${meses[0]}`)}>
            Mês
          </button>
        </div>
      </div>
      <div className={d.campo}>
        <span className="rotulo">{tipo === 'dia' ? 'Dia' : 'Mês'}</span>
        {tipo === 'dia' ? (
          <select value={referencia.valor} disabled={carregando} onChange={(e) => ir(e.target.value === hoje ? '' : `dia=${e.target.value}`)}>
            {dias.map((x) => (
              <option key={x} value={x}>
                {nomeDia(x, hoje)}
              </option>
            ))}
          </select>
        ) : (
          <select value={referencia.valor} disabled={carregando} onChange={(e) => ir(`mes=${e.target.value}`)}>
            {meses.map((x) => (
              <option key={x} value={x}>
                {nomeMes(x, hoje)}
              </option>
            ))}
          </select>
        )}
      </div>
    </>
  );
}
