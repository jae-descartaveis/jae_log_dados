# Cadastro de Clientes: especificação

Sexto sistema do portal JAE Dados, criado em 11/12/2026. Pedido do Kaique; **dono do processo: setor de cadastro** (financeiro, supervisora Luciene), que aprova, define o limite de crédito e valida o sistema antes do piloto.

**Problema:** o pedido de cadastro de cliente chegava por e-mail, com a documentação, sem fila, prazo nem histórico. **Agora:** o vendedor abre a solicitação no sistema com os documentos e o cadastro conduz a análise até o cliente entrar no SIG.

Origem: pacote entregue pelo Kaique em 11/12/2026 (especificação, banco com 105 testes, protótipo em Apps Script). O pacote previa um projeto separado; foi encaixado no JAE Dados (resposta do Kaique: "pode colocar tudo dentro do JAE Dados"). As regras de negócio são as do pacote; o que mudou foi só o encaixe, descrito no item 11. Onde houver diferença entre este texto e o banco, vale o banco ([0054_clientes.sql](../../supabase/migrations/0054_clientes.sql)).

## Fluxo definido pela gerência (11/12/2026)

O sistema **substitui** o e-mail entre o comercial e o setor de cadastro; não lê e-mail recebido. Nas palavras da gerência: o comercial envia ao cadastro as informações do cliente; o cadastro analisa e aprova o cadastro; com a aprovação, libera um limite de crédito; e devolve ao comercial o resultado, aprovado ou não. O ideal é a solicitação chegar com toda a documentação anexada. As duas partes anexam documentos e conversam pela própria solicitação (pendência, resposta e comentários).

| Passo da gerência | No sistema |
|---|---|
| Comercial envia as informações | Vendedor abre a **Nova solicitação** com os dados e os anexos |
| Cadastro analisa | **Iniciar análise**; documentos marcados um a um; **Pedir documentos ou correção** quando falta algo |
| Aprova e libera o limite | **Aprovar e definir limite** (limite 0 = venda só à vista) |
| Retorna ao comercial | Etapa **Aprovada** ou **Recusada** (com motivo) visível ao vendedor na lista e no detalhe; depois **Cadastrada no SIG** com o código do cliente |

**Futuro (não é desta versão):** um agente que consulta e analisa o Serasa e aprova sozinho até um valor X de limite, sem análise humana. O desenho já comporta: o agente faria a mesma ação **Aprovar** que o cadastro faz, com o parecer da consulta, e acima de X a solicitação segue para o setor como hoje.

## 1. Perfis

O acesso é dado na tela **Usuários**, como nos outros sistemas, pela coluna "Clientes". O papel do portal tem nome próprio neste sistema:

| Papel no portal | Perfil no módulo | Quem é | Vê | Faz |
|---|---|---|---|---|
| Administrador | **Cadastro** | Setor de cadastro | Todas | Tudo do fluxo: analisa, confere documentos, pede o que falta, aprova, recusa, marca o lançamento no SIG, reabre. Pode abrir solicitação em nome de um vendedor. Mantém a lista de documentos (Parâmetros) |
| Operador | **Vendedor** | Vendedores | Só as próprias | Abre solicitação (com anexos e documentos incluídos com título próprio). Depois só acompanha e comenta; volta a anexar só quando o cadastro devolve (etapa Aguardando documentos), e responde a pendência. Nunca analisa, confere, aprova nem recusa |
| Leitor | **Consulta** | Gerência, diretoria | Todas + Painel | Só comenta |

- Usuário inativo, ou com o papel tirado, perde o acesso na hora (leitura e ações), mesmo com a tela aberta.
- O login é o do portal (e-mail e senha). Os vendedores precisam de usuário no portal, criado na tela Usuários.
- A migração dá o perfil Cadastro a quem já é administrador de usuários, para poder configurar.

## 2. Etapas

```
fiscal ──► recebida ──► em_analise ──► aprovada ──► cadastrada_sig
    │            │  ▲           │
    │            ▼  │           └──► (reabrir) ──► em_analise
    │   aguardando_documentos
    │            │
    └────────────┴──► recusada ──► (reabrir) ──► em_analise
```

| Etapa (banco) | Nome na tela | Significado |
|---|---|---|
| `fiscal` | No Fiscal | Vendedor abriu; o Fiscal responde Pessoa e Tipo de contribuinte do SIG e libera (0078; chave `etapa_fiscal` em `cli_config` liga e desliga) |
| `recebida` | Recebida | O Fiscal liberou (ou a etapa do Fiscal está desligada); ninguém do cadastro pegou ainda |
| `em_analise` | Em análise | Tem responsável no cadastro |
| `aguardando_documentos` | Retornada | O cadastro pediu algo; a bola está com o vendedor (no sino: "Retornada: ...") |
| `aprovada` | Aprovada | Limite definido; falta lançar o cliente no SIG |
| `cadastrada_sig` | Cadastrada no SIG | Cliente no SIG, liberado para pedido. Etapa final |
| `recusada` | Recusada | Com motivo visível ao vendedor |

"Em aberto" = `fiscal`, `recebida`, `em_analise` e `aguardando_documentos`.

### 2a. Bateria de testes de 17/12/2026 (migrações 0077 e 0078)

- **Etapa do Fiscal**: a solicitação nasce em `fiscal`. Aba **Cadastro de cliente** no módulo Fiscal (`/fiscal/clientes`, sino do Fiscal): Pessoa (Jurídica, Física, CEI, Jurídica não contribuinte) e Tipo de contribuinte (lista da Ficha Financeira do SIG), botão **Liberar** (`cli_fiscal_liberar`). Só então o cadastro recebe a "Nova solicitação". O CST o SIG preenche sozinho pelo tipo de contribuinte; o cadastro não responde mais contribuinte, CST nem grau de risco (o grau o SIG põe sozinho).
- **Cliente que já está no SIG**: ao buscar o CNPJ/CPF (e de novo ao enviar), janela "Este cliente já está no SIG" com o código e a vendedora de lá; a vendedora escolhe **Atualizar** ou **Recriar** (colunas `motivo`, `codigo_sig_anterior`, `vendedor_sig_anterior`).
- **Dados da Receita travados** para a vendedora (só os que vieram com valor); "Trocar CNPJ" destrava. O cadastro corrige pelo **Editar ficha** (`cli_editar_dados`, de No Fiscal até Aprovada; o histórico lista os campos mudados).
- **Inscrição estadual** obrigatória e digitada (empresa; pessoa física em branco = ISENTO), botão **Conferir no Sintegra** (mesma consulta do agente, CNPJá). Sai o anexo "Inscrição estadual (Sintegra)".
- **Forma e prazo de pagamento** nas listas do SIG (`modo_solicitado`, `prazo_solicitado`); a aprovação já vem com eles.
- **Telefones** com etiqueta do SIG (Comercial, Assistente, WhatsApp, Residencial), até 6, botão Adicionar telefone; o robô leva para as 6 linhas da aba Endereços.
- **Referências comerciais** digitadas (empresa e telefone), duas obrigatórias para empresa; sai o anexo. Devolver tem o atalho "Referências sem retorno".
- **Endereço de entrega** opcional (botão abaixo do endereço; coluna `entrega`), para a linha da aba Entrega do SIG.
- **Vendedora só acompanha**: não comenta (`cli_comentar` só cadastro e consulta); responde quando a solicitação volta.
- **Status** do cliente novo no SIG: Bloqueado. **Tarifa bancária** 1,90 no boleto (BLT, BLO, BOLETO JAE) e no FAT.
- **Grupo de clientes** na aprovação: lista com código e nome (2 - VAGO quando não tem grupo).
- **Código do SIG**: a baixa automática (ao abrir a lista ou a solicitação) grava o código; o sino de "Cliente liberado" traz o código no título e a ficha mostra o código no topo.

## 3. Ações

Cada ação é uma função do banco. Todas gravam uma linha no histórico; as marcadas enfileiram e-mail.

| Função | Quem | Quando pode | Efeito | E-mail para |
|---|---|---|---|---|
| `cli_criar_solicitacao(p jsonb)` | vendedor, cadastro | Sempre | Cria em `recebida`; `p.documentos` (lista de títulos) inclui documentos fora da lista exigida (0058) | Cadastro |
| `cli_registrar_arquivo(id, documento, nome, caminho, tamanho)` | vendedor dono: ao abrir (etapa `recebida`, até 1 hora depois de criada, para refazer envio que falhou) e em `aguardando_documentos` (0058); cadastro: em aberto ou aprovada | Depois do upload ao Storage | Registra o arquivo; documento vira "enviado, a conferir" (sem desfazer um "conferido") | - |
| `cli_incluir_documento(id, nome)` | cadastro | Menos `recusada` e `cadastrada_sig` | Inclui uma linha de documento com título próprio nesta solicitação, como Falta (0058) | - |
| `cli_remover_documento(id, nome)` | cadastro | Menos `recusada` e `cadastrada_sig` | Tira um documento incluído, se ainda não tem arquivo (0058) | - |
| `cli_iniciar_analise(id)` | cadastro | `recebida` | Vai para `em_analise`; quem clicou vira responsável | - |
| `cli_assumir(id)` | cadastro | Em aberto | Troca o responsável | - |
| `cli_marcar_documento(id, nome, estado)` | cadastro | Menos `recusada` e `cadastrada_sig` | Define a situação do documento | - |
| `cli_pedir_documentos(id, texto, novos[])` | cadastro | Em aberto | Vai para `aguardando_documentos`; grava a pendência. `novos` (opcional, 0058): documentos incluídos na hora como Falta; com eles o texto pode ficar em branco e a pendência vira "Enviar: ..." | Vendedor |
| `cli_responder_pendencia(id, texto)` | vendedor dono | `aguardando_documentos` | Volta para `em_analise` (ou `recebida`, se não havia responsável) | Responsável (ou cadastro) |
| `cli_aprovar(id, limite, condicao, parecer, modo, prazo, vendedor, ficha)` | cadastro | Em aberto | Vai para `aprovada`; grava limite, condição, parecer interno e, para o SIG, modo de cobrança, prazo de pagamento e código do vendedor (0060, obrigatórios) e a `ficha` (0069: atividade obrigatória; grau de risco, contribuinte, CST, isento PIS/COFINS, vencimento do limite) | Vendedor |
| `cli_recusar(id, motivo)` | cadastro | Em aberto | Vai para `recusada`; motivo obrigatório | Vendedor |
| `cli_marcar_cadastrado(id, codigo_sig)` | cadastro | `aprovada` | Vai para `cadastrada_sig`; código do cliente obrigatório | Vendedor |
| `cli_reabrir(id, motivo)` | cadastro | `aprovada` ou `recusada` | Volta para `em_analise`; apaga a decisão anterior | - |
| `cli_comentar(id, texto)` | todos que veem a solicitação | Sempre | Só histórico; não conta como movimentação | A outra parte |

Regras transversais:
- Quem praticou a ação não recebe e-mail da própria ação.
- Aprovar aceita limite **0** (venda só à vista).
- Aprovar pede também o que o SIG exige na Ficha Financeira (14/12, migração 0060): **modo de cobrança** e **prazo de pagamento** (listas lidas da tela do SIG, em `src/lib/clientes/opcoesSig.ts`) e **código do vendedor no SIG** (lista de vendedores do SIG; se o SIG não responder, digita o código). Só o perfil Cadastro preenche. Vão para a Ficha para o SIG e para o robô. Desde 15/12 (migração 0069), também a seção **Cadastro do SIG**: atividade (obrigatória, aba Parâmetros), grau de risco (vem A), tipo de contribuinte e CST (sugeridos pela inscrição estadual), isento PIS/COFINS (vem Não), vencimento do limite (vem 23/05/2052) e grupo de clientes (0070; 2 = VAGO; se outro cliente do SIG com a mesma raiz de CNPJ está num grupo, aparece um aviso e o grupo vem sugerido). O resto do que o SIG pede é fixo no robô ([ROBO_SIG.md](ROBO_SIG.md), "Campos").
- O **parecer interno** fica em tabela separada (`cli_pareceres`) e o vendedor nunca o recebe. O vendedor vê limite, condição e, na recusa, o motivo.
- Erro de regra volta do banco com mensagem em português, mostrada na tela.

## 4. Dados da solicitação

| Campo | Obrigatório | Regra |
|---|---|---|
| Tipo | Sim | `PJ` (empresa) ou `PF` (pessoa física) |
| CNPJ/CPF | Sim | Guardado só com letras e números. Dígitos verificadores conferidos. **Aceita o CNPJ alfanumérico** (em vigor desde 07/2026) |
| Razão social / nome | Sim | 3 a 150 caracteres |
| Cidade e UF | Sim | Cidade até 60; UF com 2 letras (desde a 0059, em campos separados; antes vinham juntos em `cidade`) |
| Endereço: logradouro, número, bairro | Sim na tela | Guardados em maiúscula, como no SIG. CEP com 8 números; complemento opcional |
| Limite de crédito solicitado | Sim | Número ≥ 0 |
| Nome fantasia, ramo, contato, telefone, WhatsApp, e-mail do cliente, e-mail para a NF-e, data de fundação/nascimento, inscrição estadual e municipal, condição de pagamento desejada, compra mensal prevista, observações | Não | E-mails conferidos; fundação não pode ser futura |

Os campos seguem a tela **Clientes 1/11** do SIG2000 (migração 0059). Na Nova solicitação:
- **Buscar na Receita** (CNPJ): preenche razão social, fantasia, fundação, endereço, telefone, e-mail e atividade com a base pública da Receita (BrasilAPI, sem chave) e mostra a situação cadastral (aviso se não for ATIVA). Telefone e e-mail só entram se estiverem em branco. A inscrição estadual não vem da Receita.
- **Conferir no SIG** (CPF) e a própria busca do CNPJ avisam se o documento **já é cliente no SIG** (código e data do cadastro). Não bloqueia.
- **Buscar CEP**: preenche logradouro, bairro, cidade e UF.

- **Duplicidade:** não pode haver duas solicitações em andamento para o mesmo CNPJ/CPF. Depois de `recusada` ou `cadastrada_sig`, o documento fica livre para nova solicitação. Garantido por índice único no banco.
- Numeração sequencial, mostrada como `CAD-0001`.

## 5. Documentos

- A lista exigida fica em `cli_documentos_exigidos`, separada por PJ e PF, editável pelo cadastro na tela **Parâmetros** (incluir, renomear, reordenar, tirar da lista).
- Cada documento tem uma situação por solicitação: **Falta**, **Enviado, a conferir**, **Conferido** ou **Não se aplica**.
- **Documento incluído** (14/12/2026, migração 0058, tabela `cli_documentos_adicionais`): além da lista, cada solicitação pode ganhar documentos com título próprio. O vendedor inclui na Nova solicitação ("Incluir documento"); o cadastro inclui no detalhe, sozinho ou junto com **Pedir documentos ou correção** (campo "Documentos novos", um por linha), que devolve ao vendedor com o documento como Falta. Título de 2 a 80 caracteres, sem repetir um da lista ou outro incluído (maiúscula e minúscula contam igual); até 20 por solicitação. O detalhe mostra quem incluiu. O cadastro tira um incluído por engano enquanto não tem arquivo.
- Arquivo anexado a um nome fora da lista e fora dos incluídos vai para "Outros documentos".
- Arquivos aceitos: PDF, JPG, PNG, HEIC, Word e Excel; até 10 MB cada; até 40 por solicitação.
- Os arquivos ficam no Supabase Storage, bucket privado `clientes-documentos`, caminho `<id da solicitação>/<uuid>.<extensão>`. Sobem direto do navegador (a Vercel não aceita corpo de 10 MB) e depois são registrados no banco; se o registro falhar, o arquivo enviado é apagado.
- O vendedor vê o nome dos arquivos que enviou, mas não os abre. Cadastro e consulta abrem (link temporário de 2 minutos). Ver item 9.
- Aprovar com documento não conferido é permitido; a tela avisa quantos faltam.

## 6. Avisos por e-mail

As funções gravam na fila `cli_avisos` (destinatários, assunto, linhas do corpo). **O envio ainda não existe** (item 9.2): a fila acumula e, quando o serviço for definido, uma rota agendada envia o que tem `enviado_em` vazio e marca `enviado_em` (ou `erro`). Se o envio falhar, o fluxo não para.

- Solicitação nova: e-mails de Parâmetros ("E-mails que recebem solicitação nova"); em branco = todos os usuários ativos de perfil Cadastro.
- Aviso "para o cadastro" depois que há responsável: só o responsável.

### 6a. Sino na barra superior (14/12/2026, migração 0063)

Cada aviso acima também vai para o **sino** (ícone de notificação na barra do módulo, com o número de não lidas e o ícone de "novo" quando há alguma) de quem é usuário ativo do módulo. Mesma tabela do Agendamento e do Fiscal (`ag_notificacoes`, `sistema = 'clientes'`). Quem fez a ação nunca é avisado da própria ação. Clicar abre a solicitação e marca como lida.

| Quem recebe | Quando | Ícone |
|---|---|---|
| Setor de cadastro (todos os usuários de perfil Cadastro) | Solicitação nova | novo |
| Cadastro (responsável; sem responsável, a lista de Parâmetros) | Vendedora comentou ou respondeu a pendência | conversa |
| Vendedora | Análise iniciada, solicitação reaberta (gatilho na mudança de etapa) | relógio |
| Vendedora | Cadastro pediu documentos ou correções | alerta amarelo |
| Vendedora | Comentário do cadastro | conversa |
| Vendedora | **Aviso final**: aprovado (limite e condição), recusado (motivo), liberado para pedido (código no SIG e limite) | verde / vermelho |

Os avisos do sino com mais de 180 dias saem na rotina diária (§10b).

## 7. Painel (cadastro e consulta)

| Indicador | Definição |
|---|---|
| Em aberto | Etapas `recebida`, `em_analise`, `aguardando_documentos` |
| Paradas | Em aberto com `atualizada_em` há N dias ou mais (N em Parâmetros, padrão 2) |
| Aguardando o vendedor | Etapa `aguardando_documentos` |
| Aprovadas, a lançar no SIG | Etapa `aprovada` |
| Decididas em 30 dias | `decidida_em` nos últimos 30 dias |
| Taxa de aprovação | Entre as decididas em 30 dias: (`aprovada` + `cadastrada_sig`) ÷ total |
| Tempo médio até a decisão | Média de `decidida_em − criada_em` das decididas em 30 dias, em dias |
| Limite aprovado em 30 dias | Soma de `limite_aprovado` das aprovadas em 30 dias |
| Fila por responsável | Em aberto, por responsável: recebidas, em análise, aguardando vendedor, paradas |
| Por vendedor (90 dias) | Abertas em 90 dias: total, em aberto, aprovadas, recusadas, limite aprovado |

**Cadastro e crédito** (14/12/2026), com seletor de mês: Hoje e No mês para solicitações recebidas (`criada_em`), clientes aprovados (aprovada ou cadastrada no SIG com `decidida_em` no período), clientes criados no SIG (`cadastrada_em`), crédito liberado (soma de `limite_aprovado` dos aprovados) e crédito médio por cliente (crédito ÷ aprovados); a mesma conta dia a dia no mês; e o ranking das vendedoras que mais mandaram clientes no mês (solicitações abertas no mês, com aprovados e crédito). Datas no fuso de São Paulo. Código em `src/lib/clientes/painel.ts` (`resumoCredito`, `diasDoMes`, `rankingVendedoras`).

`atualizada_em` muda em toda movimentação (inclusive anexo e conferência de documento), mas **não** em comentário.

## 8. Telas

| Tela | Endereço | Quem |
|---|---|---|
| Solicitações: abas por etapa com contagem, busca por cliente/CNPJ/vendedor/número, selo PARADA | `/clientes` | Todos (vendedor só as dele) |
| Detalhe: situação, ações do perfil, documentos (situação, anexar, abrir), dados, histórico com comentário | `/clientes/<id>` | Todos que veem a solicitação |
| Nova solicitação: formulário + anexos por documento + incluir documento com título | `/clientes/nova` | Vendedor e Cadastro |
| Painel | `/clientes/painel` | Cadastro e Consulta |
| Parâmetros: documentos exigidos (PJ e PF), dias para parada, e-mails do aviso de solicitação nova | `/clientes/parametros` | Cadastro |

A lista vira blocos no celular (é onde o vendedor usa).

## 9. Decisões em aberto

| # | Pergunta | Quem responde | O que foi assumido |
|---|---|---|---|
| 1 | Qual é a lista real de documentos exigidos (PJ e PF)? | Setor de cadastro | Lista genérica do pacote. Trocar na tela Parâmetros, sem programação. **Trava o piloto** |
| 2 | De qual endereço saem os e-mails de aviso, e por qual serviço? | Kaique / TI | Fila `cli_avisos` pronta, envio não construído. **Trava o piloto** |
| 3 | O vendedor pode abrir os arquivos que ele mesmo enviou? | Kaique | Não. Liberar é uma migração nova mudando a política `cli_documentos_ler` |
| 4 | Quem cadastra e desativa usuários no dia a dia? | Kaique | Resolvido pelo portal: o administrador de usuários, na tela Usuários |
| 5 | Por quanto tempo guardar documentos de solicitação recusada? | Kaique / jurídico | Sem prazo; nada é apagado |

## 10. SIG2000: ficha e baixa automática (14/12/2026, migração 0059)

O acesso ao SIG2000 (MCP do IntegradorERP, ver `src/lib/comum/sig2000.ts`) **só lê** clientes: não há rota para incluir cliente. O cadastro continua lançando na tela 1/11, com duas ajudas:

- **Ficha para o SIG** (detalhe, perfil Cadastro, menos em `recusada`): os dados na ordem da tela 1/11 (cabeçalho, aba Endereços, aba Ficha Financeira com limite e condição aprovados), só para conferir o que o robô vai digitar (desde 14/12 sem botão Copiar: quem preenche o SIG é o robô).
- **Buscar na Receita** (Nova solicitação): BrasilAPI com User-Agent (sem ele a BrasilAPI responde 403) e, se falhar, minhareceita.org; traz razão, fantasia, fundação, endereço completo, telefone, e-mail, CNAE e situação. **Buscar CEP**: BrasilAPI e, se falhar, ViaCEP. Valores maiores que o campo são cortados no tamanho dele.
- **Baixa automática:** ao abrir a lista (cadastro e consulta) ou o detalhe de uma solicitação `aprovada`, o servidor procura o CNPJ/CPF no SIG (empresa 1). Cliente com data de cadastro no SIG **a partir do dia em que a solicitação foi aberta** = é o cadastro dela: grava o código, passa para `cadastrada_sig` (`_cli_marcar_cadastrado_auto`, só com a chave secreta), registra no histórico como "Sistema (SIG2000)" e avisa o vendedor. Cadastro mais antigo = o cliente já existia: não marca sozinho; o detalhe mostra o código e já o preenche em "Marcar como cadastrado no SIG". Se o SIG não responder em 8 s, a tela abre normalmente e a busca se repete na próxima abertura.
- Quando o SIG2000 liberar uma rota de inclusão de cliente (pedir junto com a API REST), "Aprovar" pode criar o cliente direto.

## 10b. Arquivo e regra de guarda (14/12/2026, migração 0062)

**Arquivo** (`/clientes/arquivo`): todas as solicitações com os documentos, a data de conclusão, o código no SIG e quando cada uma compila. Busca por cliente, CNPJ/CPF, código no SIG, vendedor ou número; filtros por situação, por período de conclusão, "Compilam em 15 dias" e "Compiladas"; lista das últimas compilações.

**Acesso:** só quem aprova (perfil Cadastro) e os administradores do portal (`cli_pode_arquivo()`; administrador sem papel no módulo entra pelo Arquivo e lê o detalhe, sem ações). Documentos e parecer de solicitação **concluída** só Cadastro e administradores abrem; a Consulta continua abrindo os de solicitação em andamento e vendo o painel; o vendedor continua sem abrir arquivos.

**Regra de guarda** (decisão do usuário, 14/12): vale para o portal; o cadastro de verdade fica no SIG, e antes do portal nada disso era guardado.

- **180 dias** depois da conclusão (era 90 até a 0065, de 14/12/2026; dobrado porque os documentos ficam num espaço próprio do Storage com 100 GB no Pro; rever conforme o volume acumular) (recusa: data da decisão; cadastrada: entrada no SIG) a solicitação é **compilada**: os documentos saem do Storage e os detalhes (histórico, conferência de cada documento, documentos incluídos, avisos) viram um **resumo** em texto (abertura, documentos recebidos e linha do tempo), mostrado no detalhe em "Guarda no portal". Ficam os dados do cliente, a decisão (limite, condição, motivo, código no SIG), o parecer e o resumo.
- **Substituição:** solicitação nova do mesmo CNPJ/CPF concluída (ex.: a futura **atualização de cadastro**) apaga a anterior inteira, e a nova conta os seus 180 dias. Uma recusa depois de um cadastro não apaga o cadastro.
- Em andamento: nada muda. O prazo fica na migração (mudar = migração nova).
- **Rotina diária** (`/api/clientes/descarte`, agendada no `vercel.json` às 06:00 UTC = 03:00 de Brasília; só roda com a variável `CRON_SECRET` no projeto da Vercel): apaga o arquivo no Storage e só depois o registro dele (o banco confere a regra de novo). No máximo 300 por dia de cada tipo. Limpeza técnica: arquivo enviado e nunca registrado sai em 2 dias; aviso de e-mail enviado e aviso do sino saem em 180 dias.
- Cada compilação ou substituição fica em `cli_descartes` com número, tipo, etapa, código no SIG e quantidades, **sem CNPJ/CPF nem nome**.
- Painel: a solicitação substituída sai das contas dos meses antigos (vale a mais nova).
- Pelo terminal: `npm run clientes-descarte -- --ensaio` mostra o que a rotina faria hoje sem apagar nada; sem `--ensaio` roda de verdade.

## 10c. Excluir solicitação (14/12/2026, migração 0064)

Só o perfil **Cadastro**, em qualquer etapa, pelo link discreto "Excluir solicitação" no fim do detalhe; confirma digitando o código CAD-xxxx. Apaga tudo (dados, parecer, histórico, documentos, avisos e avisos do sino que levavam a ela) e libera o CNPJ/CPF para nova solicitação. Os arquivos saem do Storage na hora (se falhar, a limpeza de órfãos tira em 2 dias). Não mexe no SIG. Fica anotado em `cli_descartes` (`excluida`, com o nome de quem excluiu, sem dados do cliente). Uso previsto: testes.

## 10d. Campos e documentos obrigatórios (14/12/2026, migração 0068)

O perfil Cadastro decide em Parâmetros o que a Nova solicitação exige; o que não está marcado é opcional (aparece com "(opcional)" no formulário).

- **Campos:** seção "Campos obrigatórios da Nova solicitação", um marcador por campo (cliente, endereço, contato e crédito), gravado em `cli_config.campos_obrigatorios`. Padrão: logradouro, número, bairro e UF (o que já era exigido). Tipo, CNPJ/CPF, razão social, cidade e limite são sempre obrigatórios (o banco exige) e aparecem marcados e travados. A regra é conferida na tela e de novo no servidor ao criar. Vale para PJ e PF.
- **Documentos:** nas listas de documentos exigidos (PJ e PF), cada documento tem o marcador "Obrigatório" (`cli_documentos_exigidos.obrigatorio`). Marcado, a solicitação só é enviada com pelo menos um arquivo nele; no formulário o documento aparece com "obrigatório". Começam todos desmarcados.
- Vale só para a Nova solicitação: pendências e respostas seguem como antes.

## 10a. Fora do escopo desta versão

Gravar o cliente no SIG; revisão de limite de cliente já cadastrado; consulta automática ao Serasa com aprovação automática até um valor X (direção definida pela gerência para depois do piloto, ver o início deste documento). O sistema **não grava no SIG**: o lançamento segue manual; "Cadastrada no SIG" é a confirmação, com o código do cliente, dada sozinha pela baixa automática ou à mão.

## 11. Encaixe no JAE Dados (diferenças em relação ao pacote)

| No pacote | No JAE Dados |
|---|---|
| Projeto, repositório e Supabase próprios | Mesmo portal, mesmo banco, mesmo deploy |
| Tabela `usuarios` com perfil vendedor/cadastro/consulta | Coluna `perfis.papel_clientes` (admin/operador/leitor), lida por `cli_eu()` com o e-mail de `auth.users` |
| Tabelas e funções sem prefixo (`solicitacoes`, `aprovar`) | Prefixo `cli_` (`cli_solicitacoes`, `cli_aprovar`), como `ag_`, `cp_`, `est_` |
| Bucket `documentos` | Bucket `clientes-documentos` |
| `revoke` em todas as tabelas do esquema | Permissões só nas tabelas e funções `cli_` (o banco é dividido) |
| Tela de administração de usuários e convite por e-mail | Tela Usuários do portal |
| Sem política para apagar arquivo | Quem enviou apaga o próprio arquivo ainda não registrado (limpeza de upload que falhou) |
| 105 testes | 117 testes: os 105 + 12 do encaixe (`node scripts/clientes/testar-banco.mjs`, depois de `npm install --no-save @electric-sql/pglite`) |
