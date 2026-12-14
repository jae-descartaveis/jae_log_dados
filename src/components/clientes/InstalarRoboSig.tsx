'use client';

import Link from 'next/link';
import { useState } from 'react';
import s from './clientes.module.css';

/** Passo a passo do robô do SIG para as pessoas do cadastro (instala uma vez por computador e usuário do Windows). */
export function InstalarRoboSig() {
  const [copiado, setCopiado] = useState(false);
  const site = typeof window === 'undefined' ? 'https://jae-dados.vercel.app' : window.location.origin;
  const comando = `iex (New-Object Net.WebClient).DownloadString('${site}/robo-sig/instalar.ps1')`;
  async function copiar() {
    try {
      await navigator.clipboard.writeText(comando);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      setCopiado(false);
    }
  }
  return (
    <div className={`${s.pagina} ${s.estreita}`}>
      <div>
        <h1 className={s.titulo}>Robô do SIG</h1>
        <p className={s.sub}>
          Preenche a tela Clientes 1/11 do SIG com a solicitação aprovada, no seu computador. Ele não salva: você confere e salva. Enquanto ele digita (cerca de 1
          minuto), não mexa no mouse nem no teclado.
        </p>
      </div>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>1. Instalar (uma vez neste computador)</h2>
        <ol className={s.passos}>
          <li>
            Abra o menu Iniciar, digite <b>PowerShell</b> e abra o <b>Windows PowerShell</b> (não precisa ser como administrador).
          </li>
          <li>Copie o comando abaixo, cole na janela azul (botão direito do mouse cola) e aperte Enter.</li>
          <li>
            Espere aparecer <b>Pronto: JAE Robo SIG instalado</b> e feche a janela.
          </li>
        </ol>
        <div className={s.comando}>
          <code className="mono">{comando}</code>
          <button type="button" className={s.copiar} data-feito={copiado ? '1' : '0'} onClick={copiar}>
            {copiado ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </section>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>2. Testar</h2>
        <ol className={s.passos}>
          <li>No SIG, abra Clientes 1/11 e deixe qualquer cliente na tela.</li>
          <li>
            Clique em <b>Testar o robô</b>. Se o navegador perguntar se pode abrir o &quot;JAE Robo SIG&quot;, marque para sempre permitir e confirme.
          </li>
          <li>
            Abre uma janela que só lê a tela (não digita nada) e termina com <b>Robô instalado e lendo o SIG</b>. Se disser que não achou campos, avise quem cuida do
            portal.
          </li>
        </ol>
        <div className={s.acoes}>
          <a href="jae-sig://testar" className={s.botao}>
            Testar o robô
          </a>
        </div>
      </section>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>3. Usar em cada cadastro aprovado</h2>
        <ol className={s.passos}>
          <li>No SIG, abra Clientes 1/11 e clique em <b>Inserir</b> (cadastro em branco).</li>
          <li>
            No portal, abra a solicitação aprovada e clique em <b>Preencher no SIG</b>.
          </li>
          <li>Solte o mouse e o teclado. O robô traz o SIG para a frente, troca de aba e digita sozinho.</li>
          <li>
            No fim o robô volta para o portal e solta o mouse e o teclado. Um aviso mostra o que <b>conferir</b> e o que <b>falta preencher à mão</b> (fica guardado
            também em ultimo-uso.txt).
          </li>
          <li>
            Confira a tela e <b>salve no SIG</b>. A solicitação vira &quot;Cadastrada no SIG&quot; sozinha quando o portal acha o CNPJ/CPF no SIG.
          </li>
        </ol>
      </section>

      <section className={s.bloco}>
        <h2 className={s.blocoTitulo}>Se der problema</h2>
        <ul className={s.passos}>
          <li>
            <b>Nada abre ao clicar:</b> o robô não está instalado neste computador (ou neste usuário do Windows). Faça o passo 1.
          </li>
          <li>
            <b>&quot;A tela do SIG está com um cliente carregado&quot;:</b> clique em Inserir no SIG e clique de novo em Preencher no SIG. O robô nunca mexe em cliente
            existente.
          </li>
          <li>
            <b>&quot;O SIG saiu da frente&quot;:</b> alguém mexeu no mouse ou outra janela abriu. Ele para na hora; confira o que já foi preenchido.
          </li>
          <li>
            <b>&quot;Link do robô vencido&quot;:</b> o link vale 15 minutos. Clique de novo em Preencher no SIG.
          </li>
          <li>
            O registro da última vez fica em <span className="mono">%LOCALAPPDATA%\JaeRoboSig\ultimo-uso.txt</span>.
          </li>
        </ul>
        <p className={s.sub} style={{ marginTop: 8 }}>
          <Link href="/clientes">Voltar às solicitações</Link>
        </p>
      </section>
    </div>
  );
}
