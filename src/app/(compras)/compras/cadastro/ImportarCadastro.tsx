'use client';

import { CheckmarkFilled, DocumentImport, Upload, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { lerPlanilhaCadastro, type LinhaCadastro } from '@/lib/compras/cadastro';
// Mesmo visual da tela Importar do Monitoramento (arquivo → conferir → concluído).
import s from '@/app/(monitoramento)/importar/importar.module.css';
import { salvarCadastro, type RespostaCadastro } from './acoes';

/** Importação do cadastro do Compras (07/12/2026): o Excel é lido aqui no navegador; só as linhas vão ao servidor. */
export function ImportarCadastro() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [lido, setLido] = useState<{ linhas: LinhaCadastro[]; avisos: string[] } | null>(null);
  const [erro, setErro] = useState('');
  const [resp, setResp] = useState<RespostaCadastro | null>(null);
  const [lendo, setLendo] = useState(false);
  const [gravando, iniciar] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setArquivo(f);
    setLido(null);
    setResp(null);
    setErro('');
    if (!/\.xlsx?$/i.test(f.name)) return setErro('Envie o arquivo Excel (.xlsx).');
    setLendo(true);
    try {
      setLido(lerPlanilhaCadastro(await f.arrayBuffer()));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.');
    } finally {
      setLendo(false);
    }
  };

  const contar = (l: LinhaCadastro[]) => {
    const m = new Map<string, number>();
    for (const x of l) m.set(x.comprador ?? 'Sem comprador', (m.get(x.comprador ?? 'Sem comprador') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const gravado = resp?.ok;

  return (
    <div className={s.fluxo}>
      <ol className={s.passos}>
        <li data-ativo={!lido}>1 · Arquivo</li>
        <li data-ativo={!!lido && !gravado}>2 · Conferir</li>
        <li data-ativo={!!gravado}>3 · Concluído</li>
      </ol>

      <button type="button" className={s.soltar} onClick={() => input.current?.click()} disabled={lendo || gravando}>
        <DocumentImport size={24} />
        <span>{arquivo ? arquivo.name : 'Clique para selecionar o Excel de acompanhamento de compras'}</span>
        <span className={s.dica}>{arquivo ? 'Clique para trocar o arquivo' : 'Usa a aba "matriz": Código Compras, Comprador & Prazo, Código Reduzido, Observação, Fornecedor, Família'}</span>
      </button>
      <input ref={input} type="file" accept=".xlsx,.xls" hidden onChange={(e) => escolher(e.target.files?.[0])} />

      {lendo && <div className={s.status}>Lendo a planilha...</div>}
      {(erro || (resp && !resp.ok)) && (
        <div className={s.erro}>
          <WarningAlt size={16} /> {erro || (resp && !resp.ok ? resp.erro : '')}
        </div>
      )}

      {lido && (
        <section className={s.painel}>
          <h2 className="rotulo">{gravado ? 'Cadastro importado' : 'Prévia: nada foi gravado ainda'}</h2>
          <p className={s.sub}>
            {lido.linhas.length} itens em {new Set(lido.linhas.map((l) => l.codigo_compras)).size} grupos (Código Compras). A importação troca o cadastro inteiro.
          </p>
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>Comprador</th>
                <th data-num>Itens</th>
              </tr>
            </thead>
            <tbody>
              {contar(lido.linhas).map(([c, n]) => (
                <tr key={c}>
                  <td>{c}</td>
                  <td data-num>{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lido.avisos.length > 0 && (
            <ul className={s.avisos}>
              {lido.avisos.slice(0, 15).map((a) => (
                <li key={a}>{a}</li>
              ))}
              {lido.avisos.length > 15 && <li>... e mais {lido.avisos.length - 15} aviso(s).</li>}
            </ul>
          )}
          <div className={s.acoes}>
            {gravado ? (
              <Link href="/compras" className={s.botaoPrim}>
                <CheckmarkFilled size={16} /> Ver o painel
              </Link>
            ) : (
              <button
                type="button"
                className={s.botaoPrim}
                disabled={gravando}
                onClick={() => iniciar(async () => setResp(await salvarCadastro(lido.linhas, arquivo?.name ?? '')))}
              >
                <Upload size={16} /> {gravando ? 'Gravando...' : 'Gravar cadastro'}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
