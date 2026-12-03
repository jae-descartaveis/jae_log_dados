'use client';

import { useEffect, useRef, useState } from 'react';
import s from './movimentacao.module.css';

/**
 * Campo de assinatura do Relatório de Movimentação (03/12/2026), no canto inferior direito da folha:
 * a assinatura fica sobre a linha; abaixo, "Fiscal" e o nome completo.
 *  - não editável: mostra `imagem` (relatório já assinado);
 *  - editável: começa com a assinatura salva no perfil (`salva`), se houver, ou com a área para assinar com o
 *    mouse (ou o dedo). `aoAssinar` recebe o PNG atual (null = sem assinatura).
 */
export function CampoAssinatura({
  imagem,
  salva,
  nome,
  editavel,
  aoAssinar,
  aoMudarNome,
}: {
  imagem?: string | null;
  salva?: string | null;
  nome: string;
  editavel: boolean;
  aoAssinar?: (png: string | null) => void;
  aoMudarNome?: (nome: string) => void;
}) {
  const [usarSalva, setUsarSalva] = useState(!!salva);
  const [versao, setVersao] = useState(0);
  // Assinatura salva chegou depois de abrir: passa a usá-la.
  useEffect(() => {
    if (salva) {
      setUsarSalva(true);
      aoAssinar?.(salva);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salva]);

  const limpar = () => {
    setUsarSalva(false);
    setVersao((v) => v + 1);
    aoAssinar?.(null);
  };

  return (
    <div className={s.assinatura}>
      <div className={s.assinaturaArea}>
        {!editavel ? (
          imagem && <img src={imagem} alt={`Assinatura de ${nome}`} />
        ) : usarSalva && salva ? (
          <img src={salva} alt="Assinatura salva no perfil" />
        ) : (
          <Quadro key={versao} aoAssinar={aoAssinar} />
        )}
      </div>
      <div className={s.fiscal}>Fiscal</div>
      {editavel ? (
        <input className={s.nomeFiscal} value={nome} onChange={(e) => aoMudarNome?.(e.target.value)} placeholder="Nome completo do fiscal" aria-label="Nome completo do fiscal" />
      ) : (
        <div className={s.nomeFiscalTexto}>{nome}</div>
      )}
      {editavel && (
        <div className={s.assinaturaAcoes}>
          <button type="button" onClick={limpar}>
            {usarSalva && salva ? 'Assinar de novo' : 'Limpar assinatura'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Quadro de desenho: traço em tinta preta, fundo transparente; a cada traço, entrega a imagem. */
function Quadro({ aoAssinar }: { aoAssinar?: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const desenhando = useRef(false);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const [vazio, setVazio] = useState(true);

  useEffect(() => {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000';
  }, []);

  const ponto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <>
      <canvas
        ref={ref}
        aria-label="Assine aqui com o mouse"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          desenhando.current = true;
          ultimo.current = ponto(e);
          const ctx = e.currentTarget.getContext('2d')!;
          ctx.beginPath();
          ctx.arc(ultimo.current.x, ultimo.current.y, 1, 0, Math.PI * 2);
          ctx.fill();
        }}
        onPointerMove={(e) => {
          if (!desenhando.current || !ultimo.current) return;
          const p = ponto(e);
          const ctx = e.currentTarget.getContext('2d')!;
          ctx.beginPath();
          ctx.moveTo(ultimo.current.x, ultimo.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ultimo.current = p;
          if (vazio) setVazio(false);
        }}
        onPointerUp={(e) => {
          if (!desenhando.current) return;
          desenhando.current = false;
          ultimo.current = null;
          setVazio(false);
          aoAssinar?.(e.currentTarget.toDataURL('image/png'));
        }}
      />
      {vazio && <span className={s.assinaturaVazia}>Assine aqui com o mouse</span>}
    </>
  );
}
