# Robô do SIG2000: cadastro do cliente aprovado

Criado em 14/12/2026. O acesso ao SIG2000 pelo IntegradorERP **só lê** clientes (não há rota para incluir). Para tirar a digitação do setor de cadastro, um robô preenche a tela **Clientes 1/11** (Cadastro de Clientes) do programa do SIG (`C:\SIG2000\EXECUTAVEIS\Clientes.exe`) com os dados da solicitação aprovada.

## Fases

| Fase | O que o robô faz | Quem salva |
|---|---|---|
| **1. Assistida** (atual) | Preenche a tela e relê cada campo. Nunca clica em salvar | A pessoa do cadastro confere e salva |
| **2. Automática** | Clica em Inserir, preenche, salva e confere | O robô |

A passagem para a fase 2 acontece quando **o setor de cadastro** definir quantas solicitações seguidas preenchidas sem correção bastam (o usuário avisa o Claude). Depois de salvo no SIG, a **baixa automática** (ESPECIFICACAO, item 10) acha o código pelo CNPJ/CPF e marca a solicitação como Cadastrada no SIG.

## Onde roda: no computador de quem aciona (decisão de 14/12)

O preenchimento acontece logo depois da aprovação, acionado por pessoas diferentes ao longo do dia. Enquanto o robô digita (cerca de 1 minuto), mouse e teclado daquele computador ficam presos. Por isso ele roda **no computador de quem clicou**, não num computador central.

| Peça | Onde | Papel |
|---|---|---|
| Botão **Preencher no SIG** | Solicitação aprovada, só perfil Cadastro ([DetalheSolicitacao.tsx](../../src/components/clientes/DetalheSolicitacao.tsx)) | Gera uma senha de 15 minutos amarrada à solicitação e a quem clicou ([roboSig.ts](../../src/lib/clientes/roboSig.ts)) e abre `jae-sig://preencher/<senha>` |
| Rota do plano | [/api/clientes/robo-sig](../../src/app/api/clientes/robo-sig/route.ts) (fora do login; vale a senha) | Confere senha e perfil, monta o plano ([planoSig.ts](../../src/lib/clientes/planoSig.ts)) e registra "Robô do SIG" no histórico |
| Robô local | [public/robo-sig/robo-sig-local.ps1](../../public/robo-sig/robo-sig-local.ps1), instalado em `%LOCALAPPDATA%\JaeRoboSig` | Recebe o link do Windows, baixa a versão atual das mãos e do mapa, troca a senha pelo plano, preenche, confere e mostra o resumo |
| Mapa da tela | [public/robo-sig/mapa-sig.json](../../public/robo-sig/mapa-sig.json) | Cada campo da tela 1/11: aba, posição dentro do formulário, modo de digitação e de qual dado vem |
| Mãos | [public/robo-sig/sig-tela.ps1](../../public/robo-sig/sig-tela.ps1) | PowerShell + Windows. Acha o formulário `TfrmClientesClientes`, acha cada campo pelo tipo e posição (tolerância 8 px), digita como teclado e relê |
| Bairro e cidade | Tabela `cli_sig_enderecos` (migração 0061) | Endereços dos clientes do SIG agrupados por CEP + bairro + códigos (sem dado de cliente). Carga: `npm run robo-sig -- --atualizar-enderecos`, uma vez por mês |
| Instalador | [public/robo-sig/instalar.ps1](../../public/robo-sig/instalar.ps1) | Uma linha no PowerShell, sem administrador: copia os arquivos e registra o link `jae-sig://` para o usuário do Windows |

O computador da usuária não guarda chave do banco: só a senha de 15 minutos passa por ele. Os arquivos de `public/robo-sig/` são públicos (não têm segredo nem dado de cliente). A cada uso o robô se atualiza pelo portal; mudança de mapa ou correção chega sozinha (vale a partir do uso seguinte para o próprio `robo-sig-local.ps1`).

Leitura da tela: o SIG é feito em Delphi com componentes DevExpress (`TcxDBTextEdit`, `TcxDBLookupComboBox`...). Cada campo tem janela própria e responde à leitura do Windows, inclusive nas abas escondidas. Na inspeção de 14/12 (cliente 31077) os **64 campos do mapa** foram achados e lidos com os valores certos; em 15/12, com os novos, 75 de 75.

**Campos criados ao abrir a aba (correção de 15/12):** num cadastro novo, o SIG só cria as janelas dos campos de uma aba quando ela é aberta pela primeira vez. No primeiro teste real a aba Observações "não foi encontrada" porque o robô lia a lista de campos uma vez só, no começo. Agora ele relê a lista a cada troca de aba (e mais uma vez, meio segundo depois, se o campo não aparecer) e procura cada campo **só dentro da aba do mapa**: campos de abas diferentes ficam quase no mesmo lugar (Tabela de Preços, na Vendas, fica a 4 px do Limite Crédito, na Ficha Financeira), e sem esse filtro um campo ainda não criado podia ser trocado pelo de outra aba.

**Abas:** a barra de abas rola conforme o tamanho da janela e o painel Navegador do SIG pode cobri-la. O robô clica num título descoberto do meio da barra, vê qual aba abriu (a janela da aba fica visível), calcula onde está a certa (títulos com a mesma largura, `abas.largura` no mapa) e usa as setinhas da barra quando ela está fora. Ordem em `abas.titulos`.

**Caixas de marcar:** o DevExpress não informa se a caixa está marcada; o robô lê pela imagem (pontos escuros dentro do quadrado: ~9 desmarcada, ~29 marcada) e só clica se estiver desmarcada, conferindo depois.

**Trava da janela da frente:** toda tecla e clique só sai se a janela da frente for do SIG. Se a pessoa trocar de programa no meio, o robô para e devolve o que já fez (em 14/12, com o SIG minimizado, um clique caiu no VS Code: daí a trava). SIG minimizado é restaurado pela janela oculta `TApplication` do Delphi.

**Trava de segurança:** o preenchimento só começa se o CNPJ/CPF e a razão social da tela estiverem **em branco** (cadastro novo, depois de Inserir). Com cliente carregado, o robô para sem digitar nada. Testado em 14/12 com o 31077 aberto: recusou.

## Uso (fase 1)

Passo a passo para as usuárias: página **/clientes/robo-sig** do portal (link "Instalar o robô neste computador" na solicitação aprovada).

1. **Instalar**, uma vez por computador e usuário do Windows: abrir o Windows PowerShell, colar a linha da página e apertar Enter.
2. **Testar**: SIG em Clientes 1/11 com qualquer cliente na tela, botão "Testar o robô" (só lê; deve dizer 75 de 75 campos com o cliente aberto e as abas já visitadas). No primeiro clique, o navegador pergunta se pode abrir o "JAE Robo SIG": marcar para sempre permitir.
3. **Usar**: no SIG, Inserir; no portal, "Preencher no SIG" na solicitação aprovada; soltar mouse e teclado; no fim o robô **volta para a janela do portal** (a do navegador com o título "Sistemas de Dados JAE"; se não achar, a que estava na frente) e libera mouse e teclado, com um aviso do que conferir e do que falta; a pessoa vai ao SIG, confere, completa e salva. O robô **nunca salva nem finaliza** o cadastro no SIG (fase 1, mantida por decisão de 14/12): só usa Ctrl+A, Delete, Tab e digitação nos campos.

Manutenção (computador de quem cuida do portal, com o `.env.local`): `npm run robo-sig -- --atualizar-enderecos --atualizar-grupos` (mensal), `npm run robo-sig -- CAD-0012 --ensaio` (mostra o plano). Registro do último uso em cada computador: `%LOCALAPPDATA%\JaeRoboSig\ultimo-uso.txt`. Desinstalar: apagar essa pasta e a chave `HKCU\Software\Classes\jae-sig`.

Testado em 14/12 neste computador, sem instalar: modo testar leu 72 de 72 campos; senha válida, adulterada, trocada e vencida; portal fora do ar; senha inválida (mensagem do portal); autoatualização dos arquivos.

Outros modos das mãos, para manutenção (todos só leem; os que fotografam trazem o SIG para a frente):

| Modo | O que faz |
|---|---|
| `inspecionar` | Valor de cada campo do mapa |
| `listar` | Todos os controles, para atualizar o mapa depois de uma versão nova do SIG |
| `caixas` | Estado de cada caixa de marcar do mapa (número de pontos escuros) |
| `foto-aba -Campo Vendas -Saida x.png` | Abre a aba e fotografa a janela |
| `foto-lista -Campo prazo_pagamento -Paginas 40 -Saida x.png` | Abre a lista suspensa, fotografa página a página e fecha com Esc; confere que o valor não mudou. Foi assim que as opções de [opcoesSig.ts](../../src/lib/clientes/opcoesSig.ts) foram lidas em 14/12 |

Plano e resultado ficam em `dados-locais/clientes/robo/` (fora do git).

## Campos

| Tela do SIG | Vem de | Situação |
|---|---|---|
| Pessoa | Tipo (PJ = Jurídica, PF = Física) | No plano; antes do CNPJ (muda a máscara) |
| C.N.P.J / C.P.F. | CNPJ/CPF | No plano |
| Nascimento / Fundação | Fundação (Receita) | No plano |
| Razão Social, Nome Fantasia | Solicitação, em maiúscula | No plano |
| Inscrição Estadual / Municipal | Solicitação | No plano |
| E-Mail; E-Mail envio NF-e | E-mail do cliente; e-mail da NF-e (ou o do cliente) | No plano |
| CEP, Logradouro, Número, Complemento, Estado | Endereço da solicitação | No plano |
| Pessoa Contato | Contato | No plano |
| Telefone 1 (Comercial), Telefone 2 (WhatsApp) | Telefone, WhatsApp | No plano |
| Limite Crédito | Limite aprovado | No plano |
| Modo de Cobrança, Prazo de Pagamento | Escolhidos na **aprovação** pelo perfil Cadastro, nas listas do SIG (15 modos, 240 prazos; migração 0060) | No plano |
| Vendedor | Código do vendedor no SIG, escolhido na aprovação (lista de vendedores do SIG, ou digitado) | No plano |
| Caixas ao lado de Limite Crédito, Modo de Cobrança e Prazo de Pagamento (Ficha Financeira) e de Tabela de Preços (aba Vendas) | Sempre **marcadas** (pedido de 14/12: "locais com checkbox marcada, mantenha marcando"; a do Prazo entrou em 15/12, marcada nas telas enviadas) | No plano. Regra de Negócio fica como está |
| Tipo de Saída Padrão (aba Vendas) | Sempre **512** | No plano |
| Observações | **Parecer** escrito na aprovação (decisão de 14/12). Sem parecer: "dd/mm/aaaa- LIBERADO LIMITE DE R$ X/CONDIÇÃO" | No plano. O preenchimento vai só até a aba Observações (decisão de 14/12) |
| Bairro e Cidade | Códigos do SIG (ex.: 12282 SAMPAIO, 7043 RIO DE JANEIRO), aprendidos dos endereços dos clientes do SIG ([planoSig.ts](../../src/lib/clientes/planoSig.ts), tabela `cli_sig_enderecos`): 1º CEP exato; 2º cidade pela região do CEP (5 primeiros números) e bairro pelo nome dentro dela; só com 70% ou mais de concordância. Depois de digitar, relê o nome que o SIG mostra e compara | No plano. Sem decisão ou nome diferente = CONFERIR/lupa. Testado em 14/12: 22.079 endereços (carga de ~2 min com `npm run robo-sig -- --atualizar-enderecos`, mensal) |
| Atividade (aba Parâmetros), Grau de Risco, Tipo de Contribuinte, CST do Cliente, Isento PIS/COFINS, Vencimento do Limite | Escolhidos na **aprovação** (migração 0069, coluna `sig_ficha`; pedido de 15/12 depois do primeiro teste). Atividade é obrigatória (28 opções lidas da tela); Grau de Risco vem A; Contribuinte e CST vêm sugeridos pela inscrição estadual (com IE: Todos/CONTRB e 0 - Contribuinte; sem IE: CONSUMIDOR FINAL e 2 - Não Contribuinte); Isento vem Não; Vencimento vem 23/05/2052 (o do cliente modelo) | No plano |
| Roteiro | O mais usado pelos clientes do SIG do mesmo CEP ou bairro (`cli_sig_enderecos`) | No plano quando há vizinhos; senão, pela lupa |
| Status, Título do Endereço, País, tipos dos telefones 1 e 2, Flag de Orçamento, Transportadora | Fixos: Normal, Endereço Comercial, 1058, Comercial e WhatsApp, Sem ou Com Orçamento, 1 (`FIXOS_SIG` em [opcoesSig.ts](../../src/lib/clientes/opcoesSig.ts)) | No plano |
| Grupo de Clientes (aba Vendas) | Escolhido na **aprovação** (migração 0070; pedido de 15/12). 2 = VAGO (sem grupo); os outros são redes (1 ANDORRA, 4 SPOLETO, 6 ALIMENTART...). O portal procura clientes do SIG com a **mesma raiz de CNPJ** (8 primeiros números: matriz e filiais) que estejam num grupo: achando, mostra um aviso ao analista com os códigos e já sugere o grupo; senão, vem 2. Tabela `cli_sig_grupos` (só raiz, código e grupo), carga com `npm run robo-sig -- --atualizar-grupos` (mensal, junto com os endereços) | No plano |
| Aba Vendas: Tabela de Preços, Conta/Faturamento, Pedido WEB, Aceitar troca, Depositar Com. Comprador | Fixos: 001, a conta do cliente modelo (só no servidor, em planoSig.ts), Sim, Não, Não. Tabela de rede (Sodexo, Nutrimed...) o cadastro troca no SIG | No plano |
| Tarifa Bancária (aba Vendas) | **1,90 quando o modo de cobrança é FAT** (decisão de 15/12); nos outros modos fica como o SIG sugere | No plano |
| Entrega, Vendedores | O cliente modelo tem uma unidade de entrega igual ao endereço e o vendedor na grade, este com usuário SYSDBA (criado pelo próprio SIG) | Fora do plano: conferir depois de salvar no primeiro teste se o SIG cria as duas sozinho; se não criar, mapear |
| Ficha Cadastral | Caminho `\\Jae-srv-bd\SIG2000\ARQUIVOS\FICHA_CADASTRAL\<código>.htm` | Fora do plano: depende do código do cliente, que só existe depois de salvar. Ideia: o robô gerar a ficha com os dados e documentos da solicitação |

O usuário está alinhando com o cadastro para onde vai cada dado em aberto. Mudança de destino = só o `mapa-sig.json` (coluna `origem`) e a função `montarPlano` do `robo-sig.ts`.

## Limites conhecidos

- Precisa da sessão do Windows **desbloqueada** e do SIG visível (o robô traz a janela para a frente e digita como teclado). Na fase 2, o computador do robô fica logado e sem bloqueio de tela.
- Campos de lista (Pessoa, Estado...) são preenchidos digitando o texto; confirmar no primeiro teste real se o SIG aceita assim ou se precisa abrir a lista.
- **Janelas por cima (15/12):** o SIG abre consultas próprias ao sair do CNPJ/CPF (Receita) e do CEP (endereço), além de mensagens. No teste real o robô ficava preso nelas. Agora, depois de cada campo (esperando até 3 s no CNPJ/CPF e no CEP, que dependem de consulta), ele procura janela visível do SIG com título que não seja o cadastro nem lista suspensa, e fecha: aperta o botão Não, Cancelar, Fechar, Sair ou OK (nessa ordem, sem mouse); sem botão, manda fechar a janela; se ainda estiver aberta, Esc. Depois traz o cadastro de volta e segue. O que foi fechado aparece no resumo ("Janelas do SIG fechadas") para a pessoa conferir. Modo `popups` das mãos lista o que seria fechado (só lê). Na fase 2, cada mensagem conhecida (ex.: CNPJ já cadastrado) vira uma regra (parar e devolver o erro para a solicitação).
- Versão nova do SIG pode mexer nas posições: rodar `-Modo inspecionar`; campo não achado aparece em `naoAchados`.
- Computador com o tamanho do texto do Windows diferente de 100% (ou outra resolução) pode deslocar as posições: o "Testar o robô" mostra quantos campos achou. Se faltar, ajustar o mapa para esse caso.
- Ambiente que bloqueie PowerShell (política da TI) impede o robô; o teste mostra.
- **Teclado do SIG (teste de 16/12 no 39505):** com o SIG já na frente o robô não aperta mais Alt (abria o menu Arquivo e as teclas iam para o menu); Delete/Home/End/setas vão com a marca de tecla estendida (NumLock ligado); campo de texto é limpo com Ctrl+Home, Ctrl+Shift+End, Delete (Ctrl+A não seleciona no SIG); espaço vai como tecla de espaço (o Logradouro ignorava o caractere); quebra de linha "\r\n" vira uma só.
- **Limite de crédito (modo `moeda`):** o campo mostra "0,00" com o cursor no começo; o robô apaga, digita a parte inteira e, se houver centavos, seta para a direita, Shift+End e os centavos. Digitar a vírgula duas vezes dá erro no SIG ("deve conter apenas uma ','"). Antes o 3000,00 entrava como 300,00. Testado com 3.000,00 e 2.500,50.
- **Abas Entrega e Vendedores: só depois de salvar.** No teste, o + da grade da Entrega fez o SIG tentar gravar o cliente no banco antes de criar a linha (erro "FK_CLICLIENTESEND3_SETTI ... TIT_COD = 0", abortado). Ou seja, criar linha nessas grades grava o cadastro, o que a fase 1 não pode fazer. A linha de entrega (endereço) e o vendedor ficam para a fase 2, depois de salvar, ou para a pessoa fazer à mão; o plano avisa em "Depois de salvar".
- **Bateria de testes de 17/12 (0078):** Pessoa e Tipo de contribuinte vêm do Fiscal; o robô não mexe no Grau de risco nem no CST do cliente (o SIG preenche sozinho); Status entra **Bloqueado**; até 6 telefones com a etiqueta (Comercial, Assistente, WhatsApp, Residêncial, como o SIG escreve), nas linhas 1 a 6 da aba Endereços (tipos das linhas 3 a 6 mapeados pela mesma distância das linhas 1 e 2: conferir no primeiro uso); tarifa 1,90 no boleto (BLT, BLO, BOLETO JAE) e no FAT.
- **Ainda à mão (aparecem em "Pendentes"):** a linha da aba Entrega com o endereço de entrega (o + grava o cadastro, ver acima), o vendedor da aba Vendedores e bairro/cidade/roteiro quando o CEP não tem cliente vizinho na base do SIG (ex.: cliente de fora do RJ). Para o robô fazer essas três, falta mapear no SIG com ele livre: a lupa de bairro, cidade e roteiro, e as grades Entrega e Vendedores.

## Fase 2: máquina virtual, de ponta a ponta (plano de 18/12/2026)

Objetivo: aprovação (do agente ou do setor) vira cadastro salvo no SIG sem ninguém na frente da tela. O robô liga a VM
se precisar, entra no Windows e no SIG, preenche, salva, confere e devolve o código.

| Peça | Como |
|---|---|
| Fila | Tabela de tarefas do robô (solicitação, situação, tentativas, erro, código do SIG). Aprovação entra na fila; o portal mostra a situação na solicitação |
| Ligar a VM | Se a VM estiver desligada quando entra tarefa, o portal manda ligar pela API do provedor da VM (depende de onde ela roda: Azure, AWS, Hyper-V ou servidor da JAE) |
| Windows | Usuário só do robô, entrada automática, sem bloqueio de tela, sem suspensão, atualização de madrugada. Sessão nunca é fechada no X da Área de Trabalho Remota: um atalho manda a sessão para o console (`tscon`) para a tela continuar desenhada |
| Serviço do robô | Tarefa agendada ao entrar no Windows: consulta a fila a cada 30 s, avisa o portal a cada minuto (sinal de vida na aba Agente) e se reinicia se travar |
| SIG por tarefa | Abre `Clientes.exe`, faz login (usuário do robô no SIG; senha guardada no cofre do Windows da VM, nunca no portal), Inserir, preenche com as mãos atuais (`sig-tela.ps1` + `mapa-sig.json`), salva, lê o código gerado e fecha o SIG |
| Depois de salvar | Abas Entrega e Vendedores (só existem depois de salvar), baixa automática da solicitação como Cadastrada no SIG |
| Erros conhecidos | Cada mensagem do SIG (CNPJ já cadastrado, campo obrigatório...) vira regra: para, fecha sem salvar e devolve o erro para a solicitação |

Falta para começar: acesso à VM (Claude no computador da VM, ou sessão de mapeamento com alguém), onde ela roda (para
ligar sozinha) e um usuário do SIG só para o robô. A tela de login do SIG, o botão Salvar, a leitura do código novo e as
grades Entrega e Vendedores precisam ser mapeados com o SIG aberto na própria VM.
