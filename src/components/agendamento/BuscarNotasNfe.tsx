'use client';

import { Renew } from '@carbon/icons-react';
import { useEffect, useState } from 'react';
import p from '@/components/comum/painel.module.css';
import type { PedidoNfe } from '@/lib/agendamento/nfe';
import s from './agendamento.module.css';

const URL_GERAL = '/api/agendamento/nfe/geral';
/** Enquanto o pedido está na fila, a tela pergunta de novo a cada N ms. */
const ACOMPANHAR_MS = 10_000;
/** Pedido parado na fila há mais que isso: o computador da empresa provavelmente está desligado. */
const FILA_LENTA_MS = 5 * 60_000;
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * Botão "Buscar notas na contabilidade" (cabeçalho da Agenda e do Recebimento, 10/12/2026): pede na hora a
 * mesma sincronização dos horários fixos (últimos 5 dias: cabeçalhos de todas as notas de fornecedor e itens
 * das NFs agendadas). O robô do computador da empresa atende em até 2 minutos; a tela acompanha até terminar.
 * Leitor vê só a situação.
 */
export function BuscarNotasNfe({ podeEditar }: { podeEditar: boolean }) {
  const [pedido, setPedido] = useState<PedidoNfe | null>(null);
  const [ultima, setUltima] = useState<{ em: string; ok: boolean } | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const aberto = pedido?.situacao === 'pendente' || pedido?.situacao === 'rodando';

  async function ler() {
    try {
      const r = await fetch(URL_GERAL, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) return setErro(j.erro ?? `Erro ${r.status}`);
      setPedido(j.pedido ?? null);
      setUltima(j.ultima ?? null);
    } catch {
      /* sem rede: tenta de novo na próxima */
    }
  }

  useEffect(() => {
    ler();
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const t = setInterval(ler, ACOMPANHAR_MS);
    return () => clearInterval(t);
  }, [aberto]);

  async function pedir() {
    setEnviando(true);
    setErro('');
    try {
      const r = await fetch(URL_GERAL, { method: 'POST' });
      const j = await r.json();
      if (!r.ok) setErro(j.erro ?? `Erro ${r.status}`);
      else setPedido(j.pedido);
    } catch {
      setErro('Falha de conexão.');
    }
    setEnviando(false);
  }

  let situacao = '';
  if (pedido?.situacao === 'pendente')
    situacao =
      Date.now() - new Date(pedido.pedidoEm).getTime() > FILA_LENTA_MS
        ? `Pedido das ${hora(pedido.pedidoEm)} ainda na fila: o computador da empresa que busca na contabilidade pode estar desligado.`
        : `Pedido enviado às ${hora(pedido.pedidoEm)}; a busca começa em até 2 minutos.`;
  else if (pedido?.situacao === 'rodando') situacao = 'Buscando na contabilidade (leva alguns minutos)…';
  else if (pedido?.concluidoEm && pedido.resultado) situacao = `Busca das ${hora(pedido.concluidoEm)}: ${pedido.resultado}`;
  else if (ultima) situacao = `Última busca na contabilidade às ${hora(ultima.em)}${ultima.ok ? '' : ' (falhou)'}.`;

  return (
    <>
      {(erro || situacao) && (
        <span className={`${s.statusWms} ${s.statusAcoes}`} data-erro={erro || pedido?.situacao === 'erro' ? '' : undefined}>
          {erro || situacao}
        </span>
      )}
      {podeEditar && (
        <button
          className={p.botao}
          onClick={pedir}
          disabled={enviando || aberto}
          title="Roda agora a busca de notas e itens na contabilidade (a mesma das 9h, 10h30, 12h, 15h, 16h e 17h). De segunda a sexta, das 7h às 19h."
        >
          <Renew size={16} /> {enviando ? 'Enviando pedido…' : aberto ? 'Buscando notas…' : 'Buscar notas na contabilidade'}
        </button>
      )}
    </>
  );
}
