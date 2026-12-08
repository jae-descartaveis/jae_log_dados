'use client';

import { Close, Printer } from '@carbon/icons-react';
import { useEffect, useMemo, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import { htmlEtiqueta, type CamposEtiqueta } from '@/lib/estoque/etiqueta';
import { fmtEnderecoCompleto, type PosicaoPicking } from '@/lib/estoque/picking';
import e from './estoque.module.css';

/** Pop-up da etiqueta de recebimento; o desenho está em lib/estoque/etiqueta.ts. */
const MEMORIA = 'estoque.etiqueta.pessoas';
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Pop-up "Imprimir etiqueta" de uma linha do Picking: os campos, a prévia ao vivo e o botão que manda imprimir. */
export function PopupEtiqueta({ posicao, onFechar }: { posicao: PosicaoPicking; onFechar: () => void }) {
  const [c, setC] = useState<CamposEtiqueta>(() => {
    let pessoas = { conferente: '', armazenista: '' };
    try {
      pessoas = { ...pessoas, ...JSON.parse(localStorage.getItem(MEMORIA) ?? '{}') };
    } catch {}
    return { altura: '', lastro: '', ponta: '0', fracao: '', chegada: hoje(), validade: '', ...pessoas };
  });
  const [erro, setErro] = useState('');
  const [base, setBase] = useState('');
  useEffect(() => setBase(window.location.origin), []);
  useEffect(() => {
    const tecla = (x: KeyboardEvent) => x.key === 'Escape' && onFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onFechar]);

  const html = useMemo(() => (base ? htmlEtiqueta(posicao, c, base) : ''), [posicao, c, base]);

  const imprimir = (ev: React.FormEvent) => {
    ev.preventDefault();
    const faltam = (
      [
        ['altura', 'altura'],
        ['lastro', 'lastro'],
        ['chegada', 'chegada'],
        ['validade', 'validade'],
        ['conferente', 'conferente'],
        ['armazenista', 'armazenista'],
      ] as const
    ).filter(([k]) => !c[k].trim());
    if (faltam.length) return setErro(`Preencha ${faltam.map(([, n]) => n).join(', ')}.`);
    setErro('');
    try {
      localStorage.setItem(MEMORIA, JSON.stringify({ conferente: c.conferente, armazenista: c.armazenista }));
    } catch {}
    // Imprime por um iframe escondido: a página da etiqueta sai sozinha, sem o resto da tela.
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    f.onload = () => {
      const w = f.contentWindow;
      if (!w) return;
      w.focus();
      w.print();
      setTimeout(() => f.remove(), 60_000);
    };
    f.srcdoc = html;
    document.body.appendChild(f);
  };

  const num = (k: 'altura' | 'lastro' | 'ponta' | 'fracao', rotulo: string) => (
    <label>
      <span className="rotulo">{rotulo}</span>
      <input inputMode="decimal" value={c[k]} onChange={(x) => setC((v) => ({ ...v, [k]: x.target.value.replace(/[^\d,]/g, '').slice(0, 6) }))} aria-label={rotulo} />
    </label>
  );
  const texto = (k: 'conferente' | 'armazenista', rotulo: string) => (
    <label>
      <span className="rotulo">{rotulo}</span>
      <input value={c[k]} onChange={(x) => setC((v) => ({ ...v, [k]: x.target.value.slice(0, 30) }))} aria-label={rotulo} />
    </label>
  );
  const data = (k: 'chegada' | 'validade', rotulo: string) => (
    <label>
      <span className="rotulo">{rotulo}</span>
      <input type="date" value={c[k]} onChange={(x) => setC((v) => ({ ...v, [k]: x.target.value }))} aria-label={rotulo} />
    </label>
  );

  // A prévia é a própria página A4 (297 × 210 mm = 1123 × 794 px) reduzida.
  const ESCALA = 0.5;
  return (
    <div className={e.modalFundo} onMouseDown={(x) => x.target === x.currentTarget && onFechar()}>
      <form className={`${e.modal} ${e.modalEtiqueta}`} role="dialog" aria-modal="true" aria-labelledby="titulo-etiqueta" onSubmit={imprimir} noValidate>
        <h2 id="titulo-etiqueta">Etiqueta de recebimento · {fmtEnderecoCompleto(posicao)}</h2>
        <p>
          {posicao.codigo} {posicao.produto?.descricao ?? ''}. Quantidade = lastro × altura + ponta, como na planilha.
        </p>
        <div className={e.etiquetaCampos}>
          {num('altura', 'Altura')}
          {num('lastro', 'Lastro')}
          {num('ponta', 'Ponta')}
          {num('fracao', 'Fração')}
          {data('chegada', 'Chegada')}
          {data('validade', 'Validade')}
          {texto('conferente', 'Conferente')}
          {texto('armazenista', 'Armazenista')}
        </div>
        <div className={e.etiquetaPrevia} style={{ width: 1123 * ESCALA, height: 794 * ESCALA }}>
          {html && <iframe title="Prévia da etiqueta" srcDoc={html} style={{ width: 1123, height: 794, transform: `scale(${ESCALA})` }} tabIndex={-1} />}
        </div>
        {erro && <div className={p.erro}>{erro}</div>}
        <div className={e.modalAcoes}>
          <button type="button" className={p.botao} onClick={onFechar}>
            <Close size={16} /> Fechar
          </button>
          <button type="submit" className={p.botaoPrim}>
            <Printer size={16} /> Imprimir
          </button>
        </div>
      </form>
    </div>
  );
}
