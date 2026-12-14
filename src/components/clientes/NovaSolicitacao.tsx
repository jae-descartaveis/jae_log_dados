'use client';

import { Add, Close, Send } from '@carbon/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { criarSolicitacao } from '@/app/(clientes)/clientes/acoes';
import { CampoMoeda } from '@/components/comum/CampoMoeda';
import { chamarAcao } from '@/lib/comum/acaoServidor';
import { enviarArquivos, type ItemEnvio } from '@/lib/clientes/enviarArquivos';
import { EXTENSOES, MAX_MB, OUTROS, lerMoeda, problemaArquivo, tituloDocumento, type DocumentoExigido, type Perfil, type Pessoa } from '@/lib/clientes/tipos';
import s from './clientes.module.css';

const ACEITOS = EXTENSOES.map((e) => `.${e}`).join(',');

/**
 * Nova solicitação: dados do cliente e anexos por documento da lista exigida (PJ ou PF), mais documentos com título
 * próprio incluídos aqui (viram linhas da solicitação, migração 0058). O cadastro pode abrir em
 * nome de um vendedor. Primeiro cria a solicitação (o banco valida CNPJ/CPF e duplicidade); depois envia os arquivos.
 */
export function NovaSolicitacao({ perfil, eu, vendedores, documentos }: { perfil: Perfil; eu: string; vendedores: Pessoa[]; documentos: DocumentoExigido[] }) {
  const router = useRouter();
  const [tipo, setTipo] = useState<'PJ' | 'PF'>('PJ');
  const [anexos, setAnexos] = useState<Record<string, File[]>>({});
  const [erro, setErro] = useState('');
  const [progresso, setProgresso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [incluidos, setIncluidos] = useState<string[]>([]);
  const [novoDoc, setNovoDoc] = useState('');

  const daLista = documentos.filter((d) => d.tipo === tipo && d.ativo).map((d) => d.nome);
  const nomesDocs = [...daLista, ...incluidos, OUTROS];

  const incluir = () => {
    const nome = tituloDocumento(novoDoc);
    if (!nome) return setErro('O título do documento deve ter de 2 a 80 caracteres.');
    if (nomesDocs.some((n) => n.toLowerCase() === nome.toLowerCase())) return setErro(`O documento "${nome}" já está na lista.`);
    setErro('');
    setIncluidos((l) => [...l, nome]);
    setNovoDoc('');
  };
  const excluir = (nome: string) => {
    setIncluidos((l) => l.filter((n) => n !== nome));
    setAnexos((a) => Object.fromEntries(Object.entries(a).filter(([k]) => k !== nome)));
  };

  const anexar = (doc: string, lista: FileList | null) => {
    if (!lista?.length) return;
    const novos = Array.from(lista);
    const problema = novos.map(problemaArquivo).find(Boolean);
    if (problema) {
      setErro(problema);
      return;
    }
    setErro('');
    setAnexos((a) => ({ ...a, [doc]: [...(a[doc] ?? []), ...novos] }));
  };
  const tirar = (doc: string, i: number) => setAnexos((a) => ({ ...a, [doc]: (a[doc] ?? []).filter((_, j) => j !== i) }));

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro('');
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? '');
    const limite = lerMoeda(v('limite'));
    const mensal = lerMoeda(v('mensal'));
    if (limite === null || Number.isNaN(limite)) return setErro('Informe o limite de crédito solicitado. Use 0,00 para venda só à vista.');
    if (mensal !== null && Number.isNaN(mensal)) return setErro('A compra mensal prevista deve ter só números.');
    // Só os documentos da lista do tipo escolhido (se trocou de PJ para PF, os anexos do outro tipo ficam de fora).
    const itens: ItemEnvio[] = nomesDocs.flatMap((doc) => (anexos[doc] ?? []).map((arquivo) => ({ documento: doc, arquivo })));
    setEnviando(true);
    try {
      const r = await chamarAcao(() =>
        criarSolicitacao({
          tipo,
          doc: v('doc'),
          razao: v('razao'),
          fantasia: v('fantasia'),
          cidade: v('cidade'),
          ramo: v('ramo'),
          contato: v('contato'),
          telefone: v('telefone'),
          email_cliente: v('email'),
          limite_solicitado: limite,
          compra_mensal: mensal,
          condicao_solicitada: v('condicao'),
          observacoes: v('obs'),
          vendedor_id: v('vendedor'),
          // Um incluído com o mesmo nome de um da lista do tipo escolhido (trocou PJ/PF depois) já está coberto.
          documentos: incluidos.filter((n) => !daLista.some((d) => d.toLowerCase() === n.toLowerCase())),
        }),
      );
      if (!r.ok || !r.id) {
        setErro(r.ok ? 'A solicitação não foi criada.' : r.erro);
        setEnviando(false);
        return;
      }
      const { feitos, erro: erroEnvio } = await enviarArquivos(r.id, itens, setProgresso);
      const faltou = itens.length - feitos;
      router.push(`/clientes/${r.id}?${faltou ? `falhou=${faltou}&erro=${encodeURIComponent(erroEnvio)}` : 'enviada=1'}`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro inesperado.');
      setEnviando(false);
    }
  }

  return (
    <div className={`${s.pagina} ${s.estreita}`}>
      <div>
        <h1 className={s.titulo}>Nova solicitação de cadastro</h1>
        <p className={s.sub}>Preencha os dados do cliente e anexe os documentos. O setor de cadastro recebe a solicitação na hora.</p>
      </div>
      <form className={`${s.bloco} ${s.form}`} onSubmit={enviar} noValidate>
        {perfil === 'cadastro' && (
          <label className={s.campo}>
            Vendedor responsável pelo cliente
            <select name="vendedor" defaultValue="">
              <option value="">Eu mesmo ({eu})</option>
              {vendedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={s.grade2}>
          <label className={s.campo}>
            Tipo de cliente
            <select value={tipo} onChange={(e) => setTipo(e.target.value as 'PJ' | 'PF')}>
              <option value="PJ">Empresa (CNPJ)</option>
              <option value="PF">Pessoa física (CPF)</option>
            </select>
          </label>
          <label className={s.campo}>
            {tipo === 'PF' ? 'CPF' : 'CNPJ'}
            <input name="doc" autoComplete="off" required placeholder={tipo === 'PF' ? '000.000.000-00' : '00.000.000/0000-00'} className="mono" />
          </label>
          <label className={s.campo}>
            {tipo === 'PF' ? 'Nome completo' : 'Razão social'}
            <input name="razao" autoComplete="off" required maxLength={150} />
          </label>
          <label className={s.campo}>
            <span>
              Nome fantasia <span className={s.opc}>(opcional)</span>
            </span>
            <input name="fantasia" autoComplete="off" maxLength={100} />
          </label>
          <label className={s.campo}>
            Cidade e estado
            <input name="cidade" required maxLength={80} placeholder="Ex.: Rio de Janeiro/RJ" />
          </label>
          <label className={s.campo}>
            <span>
              Ramo de atividade <span className={s.opc}>(opcional)</span>
            </span>
            <input name="ramo" maxLength={80} placeholder="Ex.: Restaurante" />
          </label>
          <label className={s.campo}>
            <span>
              Nome do contato <span className={s.opc}>(opcional)</span>
            </span>
            <input name="contato" maxLength={80} />
          </label>
          <label className={s.campo}>
            <span>
              Telefone <span className={s.opc}>(opcional)</span>
            </span>
            <input name="telefone" type="tel" maxLength={40} />
          </label>
          <label className={s.campo}>
            <span>
              E-mail do cliente <span className={s.opc}>(opcional)</span>
            </span>
            <input name="email" type="email" maxLength={120} />
          </label>
          <label className={s.campo}>
            <span>
              Condição de pagamento desejada <span className={s.opc}>(opcional)</span>
            </span>
            <input name="condicao" maxLength={80} placeholder="Ex.: 28 dias, boleto" />
          </label>
          <label className={s.campo}>
            Limite de crédito solicitado (R$)
            <CampoMoeda name="limite" valor={null} placeholder="0,00" />
          </label>
          <label className={s.campo}>
            <span>
              Compra mensal prevista (R$) <span className={s.opc}>(opcional)</span>
            </span>
            <CampoMoeda name="mensal" valor={null} placeholder="0,00" />
          </label>
        </div>
        <label className={s.campo}>
          <span>
            Observações para o cadastro <span className={s.opc}>(opcional)</span>
          </span>
          <textarea name="obs" maxLength={1500} />
        </label>

        <h2 className={s.secaoForm}>Documentos</h2>
        <p className={s.sub}>PDF ou foto legível, até {MAX_MB} MB por arquivo. Depois de enviar, você só anexa de novo quando o cadastro devolver a solicitação pedindo algo.</p>
        <div>
          {nomesDocs.map((doc) => (
            <div key={doc} className={s.docNovo}>
              <span className={s.docNome}>
                {doc}
                {incluidos.includes(doc) && <span className={s.docIncluido}>incluído por você</span>}
              </span>
              <div className={s.docCtl}>
                {incluidos.includes(doc) && (
                  <button type="button" className={`${s.botao} ${s.mini}`} onClick={() => excluir(doc)} aria-label={`Tirar ${doc}`}>
                    <Close size={14} /> Tirar
                  </button>
                )}
                <label className={`${s.botao} ${s.mini}`}>
                  Anexar
                  <input type="file" multiple accept={ACEITOS} hidden onChange={(e) => (anexar(doc, e.target.files), (e.target.value = ''))} />
                </label>
              </div>
              {(anexos[doc] ?? []).length > 0 && (
                <ul>
                  {(anexos[doc] ?? []).map((a, i) => (
                    <li key={`${a.name}-${i}`}>
                      {a.name} ({(a.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB){' '}
                      <button type="button" className={s.linkArquivo} onClick={() => tirar(doc, i)} aria-label={`Tirar ${a.name}`}>
                        <Close size={12} /> tirar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        <div className={s.incluirDoc}>
          <input
            value={novoDoc}
            onChange={(e) => setNovoDoc(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                incluir();
              }
            }}
            maxLength={80}
            placeholder="Outro documento? Escreva o título"
            aria-label="Título do documento novo"
          />
          <button type="button" className={`${s.botao} ${s.mini}`} onClick={incluir}>
            <Add size={14} /> Incluir documento
          </button>
        </div>

        {erro && <div className={s.erro}>{erro}</div>}
        {enviando && progresso && <div className={s.aviso}>{progresso}</div>}
        <div className={s.acoes} style={{ justifyContent: 'flex-end' }}>
          <Link href="/clientes" className={s.botao}>
            Cancelar
          </Link>
          <button type="submit" className={s.botaoPrim} disabled={enviando}>
            <Send size={16} /> {enviando ? 'Enviando...' : 'Enviar solicitação'}
          </button>
        </div>
      </form>
    </div>
  );
}
