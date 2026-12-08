'use client';

import { CheckmarkFilled, DocumentImport, Upload, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { lerPlanilhaPicking, type PlanilhaPicking } from '@/lib/estoque/planilha';
// Mesmo visual da tela Importar do Monitoramento (arquivo → conferir → concluído).
import s from '@/app/(monitoramento)/importar/importar.module.css';
import { salvarPicking, type RespostaImportacao } from './acoes';

/**
 * Importação da planilha do galpão (07/12/2026): lê a aba PICKING no navegador (o .xlsm do GP 85 tem 3,5 MB) e
 * manda só as posições ao servidor. Troca todas as posições do galpão.
 */
export function ImportarPicking({ atuais }: { atuais: Record<number, number> }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [lido, setLido] = useState<PlanilhaPicking | null>(null);
  const [erro, setErro] = useState('');
  const [resp, setResp] = useState<RespostaImportacao | null>(null);
  const [lendo, setLendo] = useState(false);
  const [gravando, iniciar] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setArquivo(f);
    setLido(null);
    setResp(null);
    setErro('');
    if (!/\.xls[xm]?$/i.test(f.name)) return setErro('Envie a planilha Excel (.xlsx ou .xlsm).');
    setLendo(true);
    try {
      setLido(lerPlanilhaPicking(await f.arrayBuffer()));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.');
    } finally {
      setLendo(false);
    }
  };

  const gravado = resp?.ok;
  const gravar = () => {
    if (!lido) return;
    const antes = atuais[lido.galpao] ?? 0;
    if (antes && !window.confirm(`O GP ${lido.galpao} tem ${antes} posições no sistema. A importação apaga todas e grava as ${lido.linhas.length} da planilha. Continuar?`)) return;
    iniciar(async () => setResp(await salvarPicking(lido.galpao, lido.linhas, arquivo?.name ?? '', lido.avisos, lido.portaPalete)));
  };

  return (
    <div className={s.fluxo}>
      <ol className={s.passos}>
        <li data-ativo={!lido}>1 · Arquivo</li>
        <li data-ativo={!!lido && !gravado}>2 · Conferir</li>
        <li data-ativo={!!gravado}>3 · Concluído</li>
      </ol>

      <button type="button" className={s.soltar} onClick={() => input.current?.click()} disabled={lendo || gravando}>
        <DocumentImport size={24} />
        <span>{arquivo ? arquivo.name : 'Clique para selecionar a planilha "GP xx Armazenagem & Endereçamento"'}</span>
        <span className={s.dica}>{arquivo ? 'Clique para trocar o arquivo' : 'Usa as abas PICKING (CODIGO, DEP/GALPÃO, RUA, PRED, NIV, APT) e PORTA PALETE, se houver'}</span>
      </button>
      <input ref={input} type="file" accept=".xlsx,.xlsm,.xls" hidden onChange={(e) => escolher(e.target.files?.[0])} />

      {lendo && <div className={s.status}>Lendo a planilha...</div>}
      {(erro || (resp && !resp.ok)) && (
        <div className={s.erro}>
          <WarningAlt size={16} /> {erro || (resp && !resp.ok ? resp.erro : '')}
        </div>
      )}

      {lido && (
        <section className={s.painel}>
          <h2 className="rotulo">{gravado ? `GP ${lido.galpao} importado` : 'Prévia: nada foi gravado ainda'}</h2>
          <table className={s.tabela}>
            <tbody>
              <tr>
                <td>Galpão</td>
                <td data-num>GP {lido.galpao}</td>
              </tr>
              <tr>
                <td>Posições</td>
                <td data-num>{lido.linhas.length}</td>
              </tr>
              <tr>
                <td>Ocupadas</td>
                <td data-num>{lido.linhas.length - lido.disponiveis}</td>
              </tr>
              <tr>
                <td>Disponíveis</td>
                <td data-num>{lido.disponiveis}</td>
              </tr>
              <tr>
                <td>Produtos diferentes</td>
                <td data-num>{new Set(lido.linhas.map((l) => l.codigo).filter(Boolean)).size}</td>
              </tr>
              <tr>
                <td>Porta-palete</td>
                <td data-num>{lido.portaPalete ? `${lido.portaPalete.length} posições (${lido.portaPalete.filter((x) => x.codigo).length} com produto)` : 'sem a aba'}</td>
              </tr>
              <tr>
                <td>Hoje no sistema</td>
                <td data-num>{atuais[lido.galpao] ?? 0} posições</td>
              </tr>
            </tbody>
          </table>
          {lido.avisos.length > 0 && (
            <ul className={s.avisos}>
              {lido.avisos.slice(0, 30).map((a) => (
                <li key={a}>{a}</li>
              ))}
              {lido.avisos.length > 30 && <li>... e mais {lido.avisos.length - 30} aviso(s).</li>}
            </ul>
          )}
          <div className={s.acoes}>
            {gravado ? (
              <Link href={`/estoque/picking?galpao=${lido.galpao}`} className={s.botaoPrim}>
                <CheckmarkFilled size={16} /> Ver o GP {lido.galpao}
              </Link>
            ) : (
              <button type="button" className={s.botaoPrim} disabled={gravando} onClick={gravar}>
                <Upload size={16} /> {gravando ? 'Gravando...' : `Gravar GP ${lido.galpao}`}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
