'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { excluirAgendamento, salvarAgendamento } from '@/app/(agendamento)/agendamento/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { opcoesDigitadas } from '@/lib/agendamento/regras';
import type { Agendamento, Cadastros, JanelaRecebimento } from '@/lib/agendamento/tipos';

interface Dados {
  hoje: string;
  lista: Agendamento[];
  cadastros: Cadastros;
  janela: JanelaRecebimento;
  /** Grava no banco; devolve o agendamento como ficou (com o id definitivo) ou lança o erro. */
  salvar: (a: Agendamento) => Promise<Agendamento>;
  excluir: (id: number) => Promise<void>;
  /** Muda só a cópia da tela de um agendamento, sobre a versão MAIS RECENTE da lista (sem gravar). */
  atualizarLocal: (id: number, f: (a: Agendamento) => Agendamento) => void;
}

const Contexto = createContext<Dados | null>(null);

/**
 * Dados do Agendamento compartilhados entre as telas (Agenda, Recebimento, Agendamento diário).
 * Vêm do banco (tabelas ag_*, carregadas no layout) e cada alteração é gravada na hora (acoes.ts).
 */
export function DadosAgendamento({
  hoje,
  inicial,
  cadastros: cadastrosIniciais,
  janela,
  children,
}: {
  hoje: string;
  inicial: Agendamento[];
  cadastros: Cadastros;
  janela: JanelaRecebimento;
  children: React.ReactNode;
}) {
  const [lista, setLista] = useState(inicial);
  const [cadastros, setCadastros] = useState(cadastrosIniciais);
  // Atualização vinda do servidor (router.refresh, ex.: Ao vivo a cada minuto) substitui a cópia local.
  useEffect(() => setLista(inicial), [inicial]);
  useEffect(() => setCadastros(cadastrosIniciais), [cadastrosIniciais]);
  const salvar = async (a: Agendamento) => {
    const novo = !lista.some((x) => x.id === a.id);
    const r = await chamarAcao(() => salvarAgendamento(a, novo));
    if ('erro' in r) throw new Error(r.erro);
    const gravado = { ...a, id: r.id };
    setLista((l) => (novo ? [...l, gravado] : l.map((x) => (x.id === a.id ? gravado : x))));
    // Valores novos digitados passam a aparecer nas listas na hora (no banco já foram gravados como opção).
    setCadastros((c) => {
      const n = { ...c };
      for (const [k, v] of opcoesDigitadas(a)) if (!n[k].includes(v)) n[k] = [...n[k], v].sort((x, y) => x.localeCompare(y, 'pt-BR'));
      return n;
    });
    return gravado;
  };
  const excluir = async (id: number) => {
    const r = await chamarAcao(() => excluirAgendamento(id));
    if ('erro' in r) throw new Error(r.erro);
    setLista((l) => l.filter((x) => x.id !== id));
  };
  const atualizarLocal = (id: number, f: (a: Agendamento) => Agendamento) => setLista((l) => l.map((x) => (x.id === id ? f(x) : x)));
  return <Contexto.Provider value={{ hoje, lista, cadastros, janela, salvar, excluir, atualizarLocal }}>{children}</Contexto.Provider>;
}

export function useDadosAgendamento(): Dados {
  const d = useContext(Contexto);
  if (!d) throw new Error('useDadosAgendamento fora de <DadosAgendamento>');
  return d;
}
