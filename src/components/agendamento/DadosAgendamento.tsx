'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { excluirAgendamento, salvarAgendamento } from '@/app/(agendamento)/agendamento/acoes';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { opcoesDigitadas, somarDias } from '@/lib/agendamento/regras';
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
  /** Data mais antiga carregada na lista (null = toda a base). */
  desde: string | null;
  /** true enquanto um período mais antigo está sendo trazido do banco. */
  carregandoHistorico: boolean;
  /** Traz para a lista os agendamentos a partir de `data` (ou 'tudo'), se ainda não estiverem carregados. */
  garantir: (data: string | 'tudo') => Promise<void>;
  /** Relê do banco só os agendamentos de `de` a `ate` (atualização automática das telas); false = falhou. */
  atualizarPeriodo: (de: string, ate: string) => Promise<boolean>;
}

/** Dias por chamada à rota (limite de 4,5 MB da resposta na Vercel; a rota aceita até 186). */
const DIAS_POR_CHAMADA = 120;

/**
 * Agendamentos de `de` a `ate` lidos do banco pela rota /api/agendamento/lista, em partes de DIAS_POR_CHAMADA dias.
 * Usada também pelo Dashboard, que lê o próprio período sem passar pela lista das telas.
 */
export async function buscarAgendamentos(de: string, ate: string): Promise<Agendamento[]> {
  const r: Agendamento[] = [];
  for (let ini = de; ini <= ate; ) {
    const fim = somarDias(ini, DIAS_POR_CHAMADA - 1) < ate ? somarDias(ini, DIAS_POR_CHAMADA - 1) : ate;
    const resp = await fetch(`/api/agendamento/lista?de=${ini}&ate=${fim}`, { cache: 'no-store' });
    const j = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(j.erro ?? `Erro ${resp.status} ao ler os agendamentos.`);
    r.push(...(j.lista as Agendamento[]));
    ini = somarDias(fim, 1);
  }
  return r;
}

/** Data do agendamento mais antigo e dias com agendamento nos indicadores. */
export async function resumoAgendamentos(): Promise<{ primeira: string | null; dias: string[] }> {
  const resp = await fetch('/api/agendamento/lista?resumo=1', { cache: 'no-store' });
  const j = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(j.erro ?? `Erro ${resp.status}.`);
  return j;
}

/**
 * Junta agendamentos lidos do banco à lista da tela: os de `de` a `ate` (ate null = sem fim) são trocados
 * pelos novos (some o que foi excluído ou mudou de dia); o resto da lista fica como está.
 */
function juntar(atual: Agendamento[], novos: Agendamento[], de: string, ate: string | null): Agendamento[] {
  const ids = new Set(novos.map((a) => a.id));
  return [...atual.filter((a) => !ids.has(a.id) && (a.dataAgenda < de || (ate !== null && a.dataAgenda > ate))), ...novos];
}

const Contexto = createContext<Dados | null>(null);

/**
 * Dados do Agendamento compartilhados entre as telas (Agenda, Recebimento, Agendamento diário).
 * Vêm do banco (tabelas ag_*, carregadas no layout) e cada alteração é gravada na hora (acoes.ts).
 */
export function DadosAgendamento({
  hoje,
  desde: desdeServidor,
  inicial,
  cadastros: cadastrosIniciais,
  janela,
  children,
}: {
  hoje: string;
  /** Primeira data que o layout carregou (DIAS_CARREGADOS para trás). */
  desde: string;
  inicial: Agendamento[];
  cadastros: Cadastros;
  janela: JanelaRecebimento;
  children: React.ReactNode;
}) {
  const [lista, setLista] = useState(inicial);
  const [cadastros, setCadastros] = useState(cadastrosIniciais);
  const [desde, setDesde] = useState<string | null>(desdeServidor);
  const desdeRef = useRef<string | null>(desdeServidor);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  // Um pedido de histórico por vez (trocar de dia rápido não duplica a leitura).
  const fila = useRef<Promise<void>>(Promise.resolve());
  // Atualização vinda do servidor (depois de gravar) troca só o período do layout; o histórico já trazido fica.
  useEffect(() => setLista((l) => juntar(l, inicial, desdeServidor, null)), [inicial, desdeServidor]);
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

  const garantir = useCallback((data: string | 'tudo') => {
    const p = fila.current.then(async () => {
      const atual = desdeRef.current;
      if (atual === null) return;
      const de = data === 'tudo' ? (await resumoAgendamentos()).primeira : data;
      if (!de || de >= atual) {
        if (data === 'tudo') {
          desdeRef.current = null;
          setDesde(null);
        }
        return;
      }
      setCarregandoHistorico(true);
      try {
        const ate = somarDias(atual, -1);
        const novos = await buscarAgendamentos(de, ate);
        setLista((l) => juntar(l, novos, de, ate));
        desdeRef.current = data === 'tudo' ? null : de;
        setDesde(desdeRef.current);
      } finally {
        setCarregandoHistorico(false);
      }
    });
    fila.current = p.catch(() => undefined);
    return p;
  }, []);

  const atualizarPeriodo = useCallback(async (de: string, ate: string) => {
    try {
      const novos = await buscarAgendamentos(de, ate);
      setLista((l) => juntar(l, novos, de, ate));
      return true;
    } catch {
      return false;
    }
  }, []);

  return (
    <Contexto.Provider value={{ hoje, lista, cadastros, janela, salvar, excluir, atualizarLocal, desde, carregandoHistorico, garantir, atualizarPeriodo }}>{children}</Contexto.Provider>
  );
}

export function useDadosAgendamento(): Dados {
  const d = useContext(Contexto);
  if (!d) throw new Error('useDadosAgendamento fora de <DadosAgendamento>');
  return d;
}
