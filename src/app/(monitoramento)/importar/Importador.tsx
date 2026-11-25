'use client';

import { CheckmarkFilled, DocumentImport, Upload, WarningAlt } from '@carbon/icons-react';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { fmtData } from '@/lib/monitoramento/dados/agregacoes';
import { importar, type RespostaImportacao } from './acoes';
import s from './importar.module.css';

const TIPO_AVISO: Record<string, string> = {
  rejeitada: 'Linha rejeitada',
  data_corrigida: 'Data corrigida',
  fechamento: 'Fechamento não confere',
  percentual: '"%" divergente',
  motivo_fora_catalogo: 'Motivo fora do catálogo',
  duplicada: 'Registro repetido',
  permissao: 'Permissão',
};

export function Importador() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resp, setResp] = useState<RespostaImportacao | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [pendente, iniciar] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const enviar = (f: File, confirmar: boolean) =>
    iniciar(async () => {
      const form = new FormData();
      form.set('arquivo', f);
      if (confirmar) form.set('confirmar', '1');
      setResp(await importar(form));
    });

  const escolher = (f: File | undefined) => {
    if (!f) return;
    setArquivo(f);
    setResp(null);
    enviar(f, false);
  };

  const resumo = resp?.ok ? resp.resumo : null;
  const c = resumo?.contagem;

  return (
    <div className={s.fluxo}>
      <ol className={s.passos}>
        <li data-ativo={!resumo}>1 · Arquivo</li>
        <li data-ativo={!!resumo && !(resp?.ok && resp.gravado)}>2 · Conferir</li>
        <li data-ativo={!!(resp?.ok && resp.gravado)}>3 · Concluído</li>
      </ol>

      <button
        type="button"
        className={s.soltar}
        data-arrastando={arrastando}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          escolher(e.dataTransfer.files[0]);
        }}
        disabled={pendente}
      >
        <DocumentImport size={24} />
        <span>{arquivo ? arquivo.name : 'Arraste a planilha aqui ou clique para selecionar'}</span>
        <span className={s.dica}>{arquivo ? 'Clique para trocar o arquivo' : '.xlsx · até 15 MB'}</span>
      </button>
      <input ref={input} type="file" accept=".xlsx,.xls" hidden onChange={(e) => escolher(e.target.files?.[0])} />

      {pendente && <div className={s.status}>Processando planilha...</div>}

      {resp && !resp.ok && (
        <div className={s.erro}>
          <WarningAlt size={16} /> {resp.erro}
        </div>
      )}

      {resumo && c && (
        <section className={s.painel}>
          <h2 className="rotulo">{resp?.ok && resp.gravado ? 'Importação concluída' : 'Prévia: nada foi gravado ainda'}</h2>
          <p className={s.sub}>
            {resumo.arquivo} · período {resumo.datas.primeira ? fmtData(resumo.datas.primeira) : '—'} a{' '}
            {resumo.datas.ultima ? fmtData(resumo.datas.ultima) : '—'}
          </p>
          <table className={s.tabela}>
            <thead>
              <tr>
                <th></th>
                <th data-num>Lidas</th>
                <th data-num>Novas</th>
                <th data-num>Alteradas</th>
                <th data-num>Iguais (ignoradas)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Operações (BASE_DIARIA)</td>
                <td data-num>{c.entregas.lidas}</td>
                <td data-num>{c.entregas.novas}</td>
                <td data-num>{c.entregas.alteradas}</td>
                <td data-num>{c.entregas.iguais}</td>
              </tr>
              <tr>
                <td>Devoluções (BASE DEV-REENT)</td>
                <td data-num>{c.devolucoes.lidas}</td>
                <td data-num>{c.devolucoes.novas}</td>
                <td data-num>{c.devolucoes.alteradas}</td>
                <td data-num>{c.devolucoes.iguais}</td>
              </tr>
              <tr>
                <td>Motivos (catálogo)</td>
                <td data-num>{resumo.motivos}</td>
                <td data-num>—</td>
                <td data-num>—</td>
                <td data-num>—</td>
              </tr>
            </tbody>
          </table>

          {resumo.totalAlteracoes > 0 && (
            <>
              <h3 className="rotulo" style={{ marginTop: 16 }}>
                O que mudou em registros que já existiam ({resumo.totalAlteracoes})
              </h3>
              <ul className={s.avisos}>
                {resumo.alteracoes.map((a, i) => (
                  <li key={i}>
                    <strong>{a.tabela === 'entregas' ? 'Operação' : 'Devolução'} {a.chave}</strong>:{' '}
                    {a.campos.map((x) => `${x.campo}: ${x.antes ?? '(vazio)'} → ${x.depois ?? '(vazio)'}`).join(' · ')}
                  </li>
                ))}
                {resumo.totalAlteracoes > resumo.alteracoes.length && <li>... e mais {resumo.totalAlteracoes - resumo.alteracoes.length}.</li>}
              </ul>
            </>
          )}

          {resumo.avisos.length > 0 && (
            <>
              <h3 className="rotulo" style={{ marginTop: 16 }}>
                Avisos de qualidade do dado ({resumo.avisos.length})
              </h3>
              <ul className={s.avisos}>
                {resumo.avisos.slice(0, 50).map((a, i) => (
                  <li key={i}>
                    <strong>{TIPO_AVISO[a.tipo] ?? a.tipo}</strong> · {a.aba}
                    {a.linha ? `, linha ${a.linha}` : ''}: {a.mensagem}
                  </li>
                ))}
                {resumo.avisos.length > 50 && <li>... e mais {resumo.avisos.length - 50}.</li>}
              </ul>
            </>
          )}

          <div className={s.acoes}>
            {resp?.ok && resp.gravado ? (
              <>
                <span className={s.ok}>
                  <CheckmarkFilled size={16} /> Gravado no banco.
                </span>
                <Link href="/dashboard" className={s.botaoPrim}>
                  Ver dashboard
                </Link>
              </>
            ) : (
              <button type="button" className={s.botaoPrim} disabled={pendente || !arquivo} onClick={() => arquivo && enviar(arquivo, true)}>
                <Upload size={16} /> Confirmar importação
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
