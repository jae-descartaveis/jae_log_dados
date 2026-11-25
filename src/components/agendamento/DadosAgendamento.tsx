'use client';

import { createContext, useContext, useState } from 'react';
import type { Agendamento, Cadastros } from '@/lib/agendamento/tipos';

interface Dados {
  hoje: string;
  lista: Agendamento[];
  cadastros: Cadastros;
  salvar: (a: Agendamento) => void;
  excluir: (id: number) => void;
}

const Contexto = createContext<Dados | null>(null);

/**
 * Dados do Agendamento compartilhados entre as telas (Agenda, Recebimento, Agendamento diário).
 * PROTÓTIPO: ficam só na memória do navegador enquanto a guia está aberta; trocar de tela dentro do
 * sistema mantém as alterações, atualizar a página volta aos dados de exemplo. Sai quando houver banco.
 */
export function DadosAgendamento({ hoje, inicial, cadastros, children }: { hoje: string; inicial: Agendamento[]; cadastros: Cadastros; children: React.ReactNode }) {
  const [lista, setLista] = useState(inicial);
  const salvar = (a: Agendamento) => setLista((l) => (l.some((x) => x.id === a.id) ? l.map((x) => (x.id === a.id ? a : x)) : [...l, a]));
  const excluir = (id: number) => setLista((l) => l.filter((x) => x.id !== id));
  return <Contexto.Provider value={{ hoje, lista, cadastros, salvar, excluir }}>{children}</Contexto.Provider>;
}

export function useDadosAgendamento(): Dados {
  const d = useContext(Contexto);
  if (!d) throw new Error('useDadosAgendamento fora de <DadosAgendamento>');
  return d;
}
