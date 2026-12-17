'use client';

import { Add, Close, Search } from '@carbon/icons-react';
import { useState } from 'react';
import { buscarCep } from '@/app/(clientes)/clientes/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { FORMAS_PAGAMENTO, PRAZOS_PAGAMENTO, rotuloOpcao } from '@/lib/clientes/opcoesSig';
import { MAX_TELEFONES, TIPOS_TELEFONE, fmtCep, type Entrega, type Referencia, type Telefone, type TipoTelefone } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

/**
 * Partes da ficha de cadastro (17/12/2026, migração 0078) usadas na Nova solicitação e na edição pelo cadastro:
 * telefones com a etiqueta do SIG, referências comerciais digitadas, endereço de entrega e forma/prazo de pagamento.
 * Componentes controlados: quem usa guarda o estado e manda junto com o resto da ficha.
 */

export const TELEFONES_INICIAIS: Telefone[] = [
  { numero: '', tipo: 'Comercial' },
  { numero: '', tipo: 'WhatsApp' },
];
export const REFERENCIAS_INICIAIS: Referencia[] = [
  { empresa: '', telefone: '' },
  { empresa: '', telefone: '' },
];
export const ENTREGA_VAZIA: Entrega = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

/** Telefones preenchidos (linha vazia fica de fora). */
export const telefonesPreenchidos = (l: Telefone[]) => l.map((t) => ({ ...t, numero: t.numero.trim() })).filter((t) => t.numero);
export const referenciasPreenchidas = (l: Referencia[]) =>
  l.map((r) => ({ empresa: r.empresa.trim(), telefone: r.telefone.trim() })).filter((r) => r.empresa || r.telefone);

export function CamposTelefones({ valor, mudar, obrigatorio }: { valor: Telefone[]; mudar: (l: Telefone[]) => void; obrigatorio?: boolean }) {
  const trocar = (i: number, p: Partial<Telefone>) => mudar(valor.map((t, j) => (j === i ? { ...t, ...p } : t)));
  return (
    <div className={s.campo}>
      <span>
        Telefones {!obrigatorio && <span className={s.opc}>(opcional)</span>} <span className={s.opc}>— vão para a aba Endereços do SIG, com a etiqueta</span>
      </span>
      {valor.map((t, i) => (
        <span key={i} className={s.linhaFicha}>
          <select value={t.tipo} onChange={(e) => trocar(i, { tipo: e.target.value as TipoTelefone })} aria-label={`Etiqueta do telefone ${i + 1}`}>
            {TIPOS_TELEFONE.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <input type="tel" value={t.numero} maxLength={40} onChange={(e) => trocar(i, { numero: e.target.value })} placeholder="21 99999-0000" aria-label={`Telefone ${i + 1}`} />
          {valor.length > 1 && (
            <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => mudar(valor.filter((_, j) => j !== i))} aria-label={`Tirar o telefone ${i + 1}`}>
              <Close size={14} />
            </button>
          )}
        </span>
      ))}
      {valor.length < MAX_TELEFONES && (
        <span>
          <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => mudar([...valor, { numero: '', tipo: 'Comercial' }])}>
            <Add size={14} /> Adicionar telefone
          </button>
        </span>
      )}
    </div>
  );
}

export function CamposReferencias({ valor, mudar, obrigatorio }: { valor: Referencia[]; mudar: (l: Referencia[]) => void; obrigatorio: boolean }) {
  const trocar = (i: number, p: Partial<Referencia>) => mudar(valor.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className={s.campo}>
      <span>
        Referências comerciais {obrigatorio ? <span className={s.opc}>(duas, com empresa e telefone)</span> : <span className={s.opc}>(opcional)</span>}
      </span>
      {valor.map((r, i) => (
        <span key={i} className={s.linhaFicha}>
          <input value={r.empresa} maxLength={100} onChange={(e) => trocar(i, { empresa: e.target.value })} placeholder={`Empresa ${i + 1}`} aria-label={`Empresa da referência ${i + 1}`} />
          <input type="tel" value={r.telefone} maxLength={40} onChange={(e) => trocar(i, { telefone: e.target.value })} placeholder="Telefone" aria-label={`Telefone da referência ${i + 1}`} />
          {valor.length > 2 && (
            <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => mudar(valor.filter((_, j) => j !== i))} aria-label={`Tirar a referência ${i + 1}`}>
              <Close size={14} />
            </button>
          )}
        </span>
      ))}
      {valor.length < 5 && (
        <span>
          <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => mudar([...valor, { empresa: '', telefone: '' }])}>
            <Add size={14} /> Adicionar referência
          </button>
        </span>
      )}
    </div>
  );
}

/** Endereço de entrega: fica escondido até o botão; null = entrega no endereço principal. */
export function CamposEntrega({ valor, mudar }: { valor: Entrega | null; mudar: (e: Entrega | null) => void }) {
  const [msg, setMsg] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null);
  const [buscando, setBuscando] = useState(false);
  if (!valor)
    return (
      <div>
        <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => mudar({ ...ENTREGA_VAZIA })}>
          <Add size={14} /> Adicionar endereço de entrega
        </button>
        <span className={s.opc}> Só se a entrega for em outro endereço. Vira a linha da aba Entrega do SIG.</span>
      </div>
    );
  const trocar = (p: Partial<Entrega>) => mudar({ ...valor, ...p });
  async function buscar() {
    if (!valor) return;
    setBuscando(true);
    setMsg(null);
    try {
      const r = await chamarAcao(() => buscarCep(valor.cep));
      if (r.ok) {
        mudar({ ...valor, cep: fmtCep(r.dados.cep), logradouro: r.dados.logradouro, bairro: r.dados.bairro, cidade: r.dados.cidade, uf: r.dados.uf });
        setMsg({ tom: 'ok', texto: 'Endereço do CEP preenchido. Falta o número.' });
      } else setMsg({ tom: 'erro', texto: r.erro });
    } catch (e) {
      setMsg({ tom: 'erro', texto: e instanceof Error ? e.message : 'Erro inesperado.' });
    } finally {
      setBuscando(false);
    }
  }
  return (
    <div className={s.blocoEntrega}>
      <div className={s.cabEntrega}>
        <strong>Endereço de entrega</strong>
        <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => mudar(null)}>
          <Close size={14} /> Tirar endereço de entrega
        </button>
      </div>
      <div className={s.grade2}>
        <label className={s.campo}>
          CEP
          <span className={s.comBotao}>
            <input value={valor.cep} onChange={(e) => trocar({ cep: e.target.value })} inputMode="numeric" maxLength={9} placeholder="00000-000" className="mono" />
            <button type="button" className={`${s.botao} ${s.mini}`} disabled={buscando} onClick={buscar}>
              <Search size={14} /> Buscar CEP
            </button>
          </span>
        </label>
        <label className={s.campo}>
          Logradouro
          <input value={valor.logradouro} onChange={(e) => trocar({ logradouro: e.target.value })} maxLength={120} />
        </label>
        <label className={s.campo}>
          Número
          <input value={valor.numero} onChange={(e) => trocar({ numero: e.target.value })} maxLength={10} />
        </label>
        <label className={s.campo}>
          <span>
            Complemento <span className={s.opc}>(opcional)</span>
          </span>
          <input value={valor.complemento} onChange={(e) => trocar({ complemento: e.target.value })} maxLength={60} />
        </label>
        <label className={s.campo}>
          Bairro
          <input value={valor.bairro} onChange={(e) => trocar({ bairro: e.target.value })} maxLength={60} />
        </label>
        <label className={s.campo}>
          Cidade
          <input value={valor.cidade} onChange={(e) => trocar({ cidade: e.target.value })} maxLength={80} />
        </label>
        <label className={s.campo}>
          Estado (UF)
          <input value={valor.uf} onChange={(e) => trocar({ uf: e.target.value.toUpperCase() })} maxLength={2} placeholder="RJ" />
        </label>
      </div>
      {msg && <div className={msg.tom === 'ok' ? s.ok : s.erro}>{msg.texto}</div>}
    </div>
  );
}

/** Forma de pagamento (modo de cobrança do SIG) e prazo, nas listas do SIG. */
export function CamposPagamento({ modo, prazo, mudarModo, mudarPrazo, opcional }: { modo: string; prazo: string; mudarModo: (v: string) => void; mudarPrazo: (v: string) => void; opcional?: boolean }) {
  const opc = opcional ? <span className={s.opc}>(opcional)</span> : null;
  return (
    <>
      <label className={s.campo}>
        <span>Forma de pagamento {opc}</span>
        <select value={modo} onChange={(e) => mudarModo(e.target.value)}>
          <option value="">Escolha</option>
          {FORMAS_PAGAMENTO.map((o) => (
            <option key={o.codigo} value={o.codigo}>
              {o.descricao || o.codigo}
            </option>
          ))}
        </select>
      </label>
      <label className={s.campo}>
        <span>Prazo de pagamento {opc}</span>
        <select value={prazo} onChange={(e) => mudarPrazo(e.target.value)}>
          <option value="">Escolha</option>
          {PRAZOS_PAGAMENTO.map((o, i) => (
            <option key={o.codigo + i} value={o.codigo}>
              {rotuloOpcao(o.codigo, o.descricao)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

/** "BOLETO · 28 DD" a partir dos códigos (guardado também em condicao_solicitada, que outras telas leem). */
export function textoCondicao(modo: string, prazo: string) {
  const m = FORMAS_PAGAMENTO.find((o) => o.codigo === modo)?.descricao ?? modo;
  const p = PRAZOS_PAGAMENTO.find((o) => o.codigo === prazo)?.descricao ?? prazo;
  return [m, p].filter(Boolean).join(' · ');
}
