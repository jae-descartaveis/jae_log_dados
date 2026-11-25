'use client';

import { createContext, useContext, useState } from 'react';
import { excluirAgendamento, salvarAgendamento } from '@/app/(agendamento)/agendamento/acoes';
import type { Agendamento, Cadastros, JanelaRecebimento } from '@/lib/agendamento/tipos';

interface Dados {
  hoje: string;
  lista: Agendamento[];
  cadastros: Cadastros;
  janela: JanelaRecebimento;
  /** Grava no banco; devolve o agendamento como ficou (com o id definitivo) ou lança o erro. */
  salvar: (a: Agendamento) => Promise<Agendamento>;
  excluir: (id: number) => Promise<void>;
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
  const salvar = async (a: Agendamento) => {
    const novo = !lista.some((x) => x.id === a.id);
    const r = await salvarAgendamento(a, novo);
    if ('erro' in r) throw new Error(r.erro);
    const gravado = { ...a, id: r.id };
    setLista((l) => (novo ? [...l, gravado] : l.map((x) => (x.id === a.id ? gravado : x))));
    // Solicitante novo passa a aparecer na lista na hora.
    if (a.solicitante && !cadastros.solicitantes.includes(a.solicitante)) setCadastros((c) => ({ ...c, solicitantes: [...c.solicitantes, a.solicitante] }));
    return gravado;
  };
  const excluir = async (id: number) => {
    const r = await excluirAgendamento(id);
    if ('erro' in r) throw new Error(r.erro);
    setLista((l) => l.filter((x) => x.id !== id));
  };
  return <Contexto.Provider value={{ hoje, lista, cadastros, janela, salvar, excluir }}>{children}</Contexto.Provider>;
}

export function useDadosAgendamento(): Dados {
  const d = useContext(Contexto);
  if (!d) throw new Error('useDadosAgendamento fora de <DadosAgendamento>');
  return d;
}
