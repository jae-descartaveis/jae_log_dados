# JAE Dados Logística: Sistemas JAE Descartáveis
(JDL)
Portal web da **JAE Descartáveis** com um login único e três sistemas:

| Sistema | Situação | O que faz |
|---|---|---|
| **Monitoramento** | Em produção (Vercel) | Indicadores de entregas e devoluções: dashboard, comparativo, ao vivo, importação de planilhas, relatórios em PDF. |
| **Agendamento** | Em produção (Vercel), primeira versão | Agendamento e recebimento de cargas de fornecedores: agenda, recebimento (baixa), ao vivo, dashboard, agendamento diário. |
| **Compras** | Em implantação (criado em 04/12/2026) | Gestão de compras junto aos fornecedores: painel diário com estoque, vendas e pendentes do SIG2000 e cadastro da planilha do setor. |
| **Estoque** | Em implantação (criado em 07/12/2026) | Endereçamento de picking dos galpões GP 85, GP 101 e GP 661, com descrição, estoque e último recebimento do SIG2000, e o Mapa de pallets com a ocupação dos endereços no WMS Nexus. |
| **Fiscal** | Em implantação (criado em 10/12/2026) | Tarefas do fiscal num só lugar: avaliar e liberar as devoluções e gerar e assinar o Relatório de movimentação. |
| **Cadastro de Clientes** | Em implantação (criado em 11/12/2026) | O vendedor abre a solicitação de cadastro de cliente com os documentos; o setor de cadastro (financeiro) analisa, define o limite de crédito e confirma o lançamento no SIG. |
| **Vendas** | Em implantação (criado em 11/12/2026) | Painel de Vendas (faturado do mês contra a meta, markup, clientes, carteira, venda de ontem) e Parcial do dia (pedidos de hoje no SIG2000 contra a meta diária). Gerente vê só a gerência; supervisora, só a supervisão. |

Depois do login o usuário vê a tela **Sistemas** (`/inicio`) com todos os sistemas (desde 10/12/2026): os liberados para ele abrem; os outros têm cadeado no botão Acessar e, ao clicar, avisam que o perfil não tem acesso. A tela **Usuários** fica fora dos sistemas, e é nela que o administrador define o acesso e o papel de cada pessoa em cada sistema.

> **Deploy automático ligado** (religado em 25/11/2026): cada `git push` na `main` publica na Vercel. As migrações do Supabase continuam sendo aplicadas à parte (`npx supabase db push --remote`) antes do envio.

| Documento | Conteúdo |
|---|---|
| [DESIGN.md](DESIGN.md) | Cores, logo, fontes, ícones e proibições visuais (obrigatório em todas as telas) |
| [docs/O_QUE_TEMOS_PARA_HOJE.md](docs/O_QUE_TEMOS_PARA_HOJE.md) | Pendências e próximos passos |
| [docs/SUPABASE.md](docs/SUPABASE.md) | Conta, chaves e como aplicar migrações |
| [docs/GOOGLE_SHEETS.md](docs/GOOGLE_SHEETS.md) | Conta de serviço do Google e compartilhamento das planilhas |
| [docs/VERCEL.md](docs/VERCEL.md) | Publicação na Vercel |
| [docs/monitoramento/](docs/monitoramento/) | Regras de negócio, comparativo, corte das 22h, relatórios PDF/Fusion, sincronização Google, transportadoras (TRANSPORTADORAS.md: custo calculado pela tabela de valores, veículo, equipe e km do romaneio) |
| [docs/compras/ESTRUTURA.md](docs/compras/ESTRUTURA.md) | O que já existe do Compras e o padrão dos próximos arquivos |
| [docs/estoque/TELAS.md](docs/estoque/TELAS.md) | Telas e regras do Estoque (Picking, Aéreo, Mapa de pallets, Alerta de saldo, Consulta e Divergências) |
| [docs/fiscal/TELAS.md](docs/fiscal/TELAS.md) | Telas e regras do Fiscal (Devoluções, Relatório de movimentação, sino) |
| [docs/clientes/ESPECIFICACAO.md](docs/clientes/ESPECIFICACAO.md) | Regras do Cadastro de Clientes (perfis, etapas, ações, documentos, avisos, painel, decisões em aberto) |
| [docs/vendas/REGRAS.md](docs/vendas/REGRAS.md) | Regras do Vendas (visões, metas, markup, clientes, parcial do dia, robô, primeira carga) |

---

## Rodando localmente

Pré-requisitos: **Node.js 20+** e o `.env.local` preenchido (nomes em [.env.example](.env.example), passo a passo em [docs/SUPABASE.md](docs/SUPABASE.md)).

```bash
npm install          # só na primeira vez
npm run dev          # http://localhost:3000
npm run typecheck    # confere os tipos
npm run build        # confere que compila como na Vercel
```

**Atenção:** o banco (Supabase) é **um só** para o localhost e para a versão no ar. Toda migração precisa continuar compatível com a versão publicada.

Migrações: `npx supabase db push --remote` (aplica as novas de [supabase/migrations/](supabase/migrations/)).

---

## Acesso e sessão

| Item | Onde | Regra |
|---|---|---|
| Papéis | `perfis` (migração 0018) | Por sistema: `leitor`, `operador`, `admin`, ou sem acesso. `perfis.papel` + `acesso_monitoramento` = Monitoramento; `papel_agendamento` = Agendamento; `papel_compras` = Compras (migração 0034); `papel_estoque` = Estoque (migração 0043); `papel_fiscal` = Fiscal (migração 0049); `papel_clientes` = Cadastro de Clientes (migração 0054: admin = Cadastro, operador = Vendedor, leitor = Consulta); `papel_vendas` + `vendas_visao` = Vendas (migração 0057; visão `todas`, `gerencia:<nome>` ou `supervisao:<nome>`, escolhida na tela Usuários; admin do Vendas e administrador veem tudo); `administrador` = acessa a tela Usuários. |
| RLS do banco | `papel_atual()` / `papel_agendamento_atual()` / `papel_compras_atual()` / `papel_estoque_atual()` / `papel_fiscal_atual()` / `cli_meu_perfil()` | Toda tabela de dados libera leitura/escrita pelo papel no sistema dela. |
| Funções de servidor | [src/lib/supabase/servidor.ts](src/lib/supabase/servidor.ts) | `usuarioPortal()` (qualquer perfil ativo), `usuarioAtual()` (Monitoramento), `usuarioAgendamento()`, `usuarioCompras()`, `usuarioEstoque()`, `usuarioFiscal()`, `usuarioClientes()`, `usuarioArquivoClientes()` (Arquivo do Cadastro de Clientes: Cadastro ou administrador), `usuarioVendas()`, `usuarioAgendamentoOuFiscal()` e `ehFiscal()` (APIs que o Agendamento e o Fiscal dividem), `exigirAdmin()`. |
| Sessão | [src/components/comum/SessaoDaAba.tsx](src/components/comum/SessaoDaAba.tsx) + [src/lib/supabase/cookies.ts](src/lib/supabase/cookies.ts) | F5/Ctrl+F5 mantém o login; fechar a guia (ou o navegador) pede login de novo. Uma segunda guia aberta herda o login da primeira. |
| ERP SIG2000 | [src/lib/comum/sig2000.ts](src/lib/comum/sig2000.ts) | `sessaoSig()` / `consultar()`: leitura do SIG2000 (empresa 1). Por ora pelo servidor MCP (`SIG2000_MCP_URL`); a API REST, quando chegar, troca só este arquivo. Usado no PDF das Devoluções, na coleta do Compras e no Picking do Estoque. |
| Ações de servidor | [src/lib/comum/acaoServidor.ts](src/lib/comum/acaoServidor.ts) | `chamarAcao()`: guia aberta antes de um deploy recebe "o sistema foi atualizado, recarregue" em vez de "Server Action ... was not found on the server". Fixar `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` na Vercel evita o erro. |
| Redirecionamento | [src/middleware.ts](src/middleware.ts) | Sem login → `/login`; logado em `/login` → `/inicio`. |

---

## Estrutura de pastas

Regra geral: **tudo que é de um sistema fica numa pasta com o nome dele** (`monitoramento/`, `agendamento/`, `compras/` ou `estoque/`) em `app/`, `app/api/`, `components/`, `lib/`, `scripts/` e `docs/`. O que serve a mais de um fica em `comum/` (componentes) ou direto em `lib/supabase` e `lib/ui`.

```
.
├── DESIGN.md                      guia visual obrigatório
├── .env.example                   nomes das variáveis de ambiente
├── .github/workflows/             robôs agendados no GitHub (Monitoramento)
│   ├── corte-22h.yml              22h: grava o dia (planilha diária, custos, vales, devoluções)
│   ├── fusion-diario.yml          robô do Fusion (romaneios/pedidos, custo congelado, veículo e equipe) + devoluções
│   ├── wms-agendamento.yml        robô do WMS (contagem das NFs do Agendamento, a cada 10 min)
│   ├── compras-sig.yml            robô do SIG2000 → Compras (06:30 e 19:00, seg–sáb)
│   ├── vendas-sig.yml             robô do SIG2000 → Vendas (06:30, 09:30, 12:30, 15:30 e 19:00, seg–sáb; carga do histórico manual)
│   ├── estoque-wms-mapa.yml       robô do WMS → Mapa de pallets (de hora em hora, 07h–19h, seg–sáb)
│   └── nfe-agendamento.yml        API de NF-e: só manual (a API bloqueia fora do Brasil; o robô roda no Agendador de Tarefas, ver docs/agendamento/TELAS.md)
├── docs/
│   ├── O_QUE_TEMOS_PARA_HOJE.md   pendências
│   ├── SUPABASE.md · GOOGLE_SHEETS.md · VERCEL.md   infraestrutura comum
│   ├── monitoramento/             regras de negócio e decisões do Monitoramento
│   ├── agendamento/               telas e campos do Agendamento (TELAS.md)
│   ├── compras/                   estrutura do módulo Compras (ESTRUTURA.md)
│   ├── estoque/                   telas e regras do Estoque (TELAS.md)
│   └── vendas/                    regras do Vendas (REGRAS.md)
├── public/
│   ├── marca/                     logo (provisória + referências)
│   └── sistemas/                  capas da tela Sistemas (monitoramento.webp, agendamento.webp, compras.webp, estoque.webp, fiscal.webp, clientes.webp, vendas.webp, bi.webp)
├── scripts/
│   ├── monitoramento/             cargas e robôs pelo terminal (npm run ...)
│   ├── agendamento/               robôs do WMS e da NF-e
│   ├── compras/                   coleta do SIG2000 (npm run compras) e importação do cadastro (npm run compras-cadastro)
│   ├── estoque/                   importação da aba PICKING das planilhas dos galpões (npm run estoque-picking)
│   └── vendas/                    coleta do SIG2000 (npm run vendas) e carga dos parâmetros (npm run vendas-parametros)
├── supabase/migrations/           schema SQL numerado (0001...), RLS
└── src/
    ├── middleware.ts              exige login em todas as rotas
    ├── app/
    │   ├── layout.tsx · globals.css · page.tsx (→ /inicio)
    │   ├── (auth)/                login, ações de entrar/sair, sem-acesso
    │   ├── (portal)/              fora dos sistemas: inicio (Sistemas), conta, admin/usuarios
    │   ├── (monitoramento)/       dashboard, comparativo, ao-vivo, importar, relatorio (página do PDF)
    │   ├── (agendamento)/         layout (dados), agendamento (agenda), /dashboard, /ao-vivo, /recebimento, /relatorio, /movimentacao (só o histórico), /devolucoes, /parametros
    │   ├── (compras)/             compras (painel e cadastro)
    │   ├── (estoque)/             estoque (picking, aéreo, pallets, alertas, consulta, divergências)
    │   ├── (fiscal)/              fiscal (devoluções, movimentação + /gerar, /historico, cadastro de cliente /clientes), com componentes e APIs do Agendamento
    │   ├── (clientes)/            clientes (solicitações, /nova, /<id>, /painel, /arquivo, /parametros, /robo-sig) e acoes.ts
    │   ├── (vendas)/              vendas (painel, /parcial, /parametros e acoes.ts)
    │   ├── (bi)/                  bi (BI Vendas: barra do portal + public/bi/index.html)
    │   └── api/
    │       ├── monitoramento/     alertas, ao-vivo, notificacoes, relatorio/pdf, romaneios
    │       └── vendas/            pedidos (pedidos de hoje no SIG2000 para a Parcial)
    ├── components/
    │   ├── comum/                 Topo, SessaoDaAba, SelecaoPeriodo (período dos dois dashboards), CampoMoeda (valor em R$ formatado ao digitar), CampoData (data sempre em DD/MM/AAAA, com calendário), notificacoes.module.css (sino dos dois sistemas), pagina.module.css, painel.module.css, selecao.module.css
    │   ├── monitoramento/         Notificacoes, dashboard/, comparativo/, ao-vivo/, transportadoras/
    │   ├── clientes/              ListaSolicitacoes, NovaSolicitacao, DetalheSolicitacao, CamposFicha (telefones, referências, entrega), EditarFicha, FiscalClientes (aba do Fiscal), PainelClientes, ArquivoClientes, ParametrosClientes
    │   ├── vendas/                PainelVendas, ParcialVendas, ParametrosVendas, SemVisao, ui (termômetro, quadros, barras), vendas.module.css
    │   └── agendamento/           Agenda, FormAgendamento, DetalheAgendamento, Recebimento, Reagendar, AoVivo, PainelAgendamento, RelatorioDiario, Parametros, DadosAgendamento, NotificacoesAgendamento (sino), movimentacao/ (Relatório de movimentação), devolucoes/ (Devoluções de item)
    └── lib/
        ├── supabase/              clientes do Supabase, usuário logado, cookies de sessão
        ├── ui/                    cores.ts (tokens do CSS para o Chart.js)
        ├── monitoramento/         dados/, regras/, importacao/, google/, relatorios/
        ├── agendamento/           tipos, regras, banco (leitura das tabelas ag_*)
        ├── clientes/              tipos, banco (leitura das tabelas cli_*), painel (indicadores), enviarArquivos (upload ao Storage)
        └── vendas/                regras, visao, dados (base recortada), agregacao, pedidos, coleta (robô), parametros
```

As pastas `(auth)`, `(portal)`, `(monitoramento)`, `(agendamento)`, `(compras)`, `(estoque)`, `(fiscal)`, `(clientes)`, `(vendas)` e `(bi)` são *route groups* do Next.js: organizam os arquivos **sem mudar o endereço** (ex.: `src/app/(monitoramento)/dashboard` continua sendo `/dashboard`). Já `api/monitoramento/` faz parte do endereço (`/api/monitoramento/...`).

---

## Onde encontrar cada coisa

### Portal (fora dos sistemas)

| Tela / função | Arquivo |
|---|---|
| Login | [src/app/(auth)/login/page.tsx](src/app/(auth)/login/page.tsx) |
| Entrar, sair, encerrar sessão da guia | [src/app/(auth)/acoes.ts](src/app/(auth)/acoes.ts) |
| Acesso não liberado | [src/app/(auth)/sem-acesso/page.tsx](src/app/(auth)/sem-acesso/page.tsx) |
| Escolha de sistema (`/inicio`) | [src/app/(portal)/inicio/page.tsx](src/app/(portal)/inicio/page.tsx) |
| Usuários: lista, criar, editar acessos, nova senha | [src/app/(portal)/admin/usuarios/](src/app/(portal)/admin/usuarios/) (`page.tsx`, `GestaoUsuarios.tsx`, `acoes.ts`) |
| Minha conta / trocar senha | [src/app/(portal)/conta/](src/app/(portal)/conta/) |
| Barra superior (menu muda por sistema) | [src/components/comum/Topo.tsx](src/components/comum/Topo.tsx) |

### Monitoramento

| Tela / função | Arquivo |
|---|---|
| Dashboard (página / componente principal) | [src/app/(monitoramento)/dashboard/page.tsx](src/app/(monitoramento)/dashboard/page.tsx) · [components/monitoramento/dashboard/Dashboard.tsx](src/components/monitoramento/dashboard/Dashboard.tsx) |
| Catálogo de blocos do dashboard e do PDF | [components/monitoramento/dashboard/blocos.tsx](src/components/monitoramento/dashboard/blocos.tsx) |
| Gráficos · tabelas · filtros de período/lista | `Graficos.tsx` · `Tabela.tsx` · `SelecaoMultipla.tsx` (mesma pasta) · `SelecaoPeriodo.tsx` (em `components/comum/`, usado também pelo Agendamento) |
| Feed de alertas | [components/monitoramento/dashboard/FeedAlertas.tsx](src/components/monitoramento/dashboard/FeedAlertas.tsx) + `api/monitoramento/alertas/` |
| Pop-up e detalhe de rota/motorista/ajudante | `PopupDetalhe.tsx` · `DetalheOperacoes.tsx` + `api/monitoramento/romaneios/` |
| Montar relatório PDF | [components/monitoramento/dashboard/MontarRelatorio.tsx](src/components/monitoramento/dashboard/MontarRelatorio.tsx) → [app/(monitoramento)/relatorio/](src/app/(monitoramento)/relatorio/) (página impressa) → [api/monitoramento/relatorio/pdf](src/app/api/monitoramento/relatorio/pdf/route.ts) |
| Comparativo | [components/monitoramento/comparativo/Comparativo.tsx](src/components/monitoramento/comparativo/Comparativo.tsx) · [lib/monitoramento/dados/comparativo.ts](src/lib/monitoramento/dados/comparativo.ts) |
| Custo por transportadora (barra superior) | [components/monitoramento/transportadoras/RelatorioTransportadoras.tsx](src/components/monitoramento/transportadoras/RelatorioTransportadoras.tsx) · [lib/monitoramento/dados/transportadoras.ts](src/lib/monitoramento/dados/transportadoras.ts) · [regras/custo-transportadora.ts](src/lib/monitoramento/regras/custo-transportadora.ts) |
| Ao vivo | [components/monitoramento/ao-vivo/AoVivo.tsx](src/components/monitoramento/ao-vivo/AoVivo.tsx) + `api/monitoramento/ao-vivo/` (dia, devoluções, vales, romaneios, enviar) |
| Notificações (inconsistências das planilhas) | [components/monitoramento/Notificacoes.tsx](src/components/monitoramento/Notificacoes.tsx) + `api/monitoramento/notificacoes/` |
| Notificações do Agendamento (sino; devolução liberada avisa os operadores) | [components/agendamento/NotificacoesAgendamento.tsx](src/components/agendamento/NotificacoesAgendamento.tsx) + [api/agendamento/notificacoes](src/app/api/agendamento/notificacoes/route.ts) · [lib/agendamento/notificacoesBanco.ts](src/lib/agendamento/notificacoesBanco.ts) |
| Importar planilha (tela) | [src/app/(monitoramento)/importar/](src/app/(monitoramento)/importar/) |

**Regras e dados** (`src/lib/monitoramento/`):

| Pasta | Arquivos |
|---|---|
| `regras/` (regras de negócio puras) | `config.ts` (parâmetros), `indicadores.ts` (eficiência, semáforo), `normalizacao.ts` (limpeza de texto), `rotas.ts` (unificação de rotas), `calendario.ts`, `vinculo.ts` (próprios × externos), `transportadora.ts` (transportadora e equipe do cabeçalho do romaneio), `custo-transportadora.ts` (custo do romaneio pela tabela de valores) |
| `dados/` (leitura e agregação) | `fonte-banco.ts` (carrega o período do banco), `agregacoes.ts`, `filtros.ts`, `tipos.ts`, `ligacao.ts` (devolução ↔ operação), `reentregas.ts`, `conferencia-devolucoes.ts`, `vales.ts`, `ocorrencias.ts` (eficiência), `comparativo.ts`, `transportadoras.ts` (custo por transportadora, para as páginas) + `transportadoras-carga.ts` (a leitura, também usada pelo robô) |
| `importacao/` (porta única de dados) | `gravar.ts` (grava qualquer carga), `parser.ts` + `layout-planilha.ts` (planilha Excel), `ids-repetidos.ts`, `fusion.ts`, `compilar-transportadoras.ts` (romaneios com mais de 60 dias guardam só o resultado), `custos.ts`, `vales.ts`, `ocorrencias.ts` |
| `google/` (planilhas online) | `planilha-diaria.ts`, `planilha-devolucoes.ts`, `planilha-vales.ts`, `planilha-custos.ts`, `planilha-ocorrencias.ts` (aba OCORRENCIAS do SAC) |
| `relatorios/` | `config.ts` (configuração do PDF na URL), `baixar.ts` |

**Scripts** (`scripts/monitoramento/`, rodar com `npm run <nome>`):

| Comando | Arquivo | Para quê |
|---|---|---|
| `importar` | `importar-planilha.ts` | Carga de `.xlsx` pelo terminal (`--previa` simula) |
| `corte-google` | `corte-google.ts` | Corte das 22h: grava o dia da planilha diária |
| `devolucoes` · `vales` · `custos` | `devolucoes-google.ts` · `vales-google.ts` · `custos-google.ts` | Grava devoluções, vales e custos da equipe |
| `ocorrencias` | `ocorrencias-google.ts` | Grava as ocorrências do SAC e liga cada NF ao romaneio do Fusion (aba Qualidade) |
| `fusion` | `fusion-romaneios.ts` | Robô do Fusion DMS (romaneios e pedidos) |
| (tarefa do Windows) | `fusion-novos.bat` · `criar-tarefa-fusion-novos.ps1` | Captura o custo dos romaneios assim que saem no Fusion (`fusion -- --automatico --novos`), a cada 15 min neste computador (transportadoras) |
| `checar-google` | `checar-google.ts` | Testa o acesso da conta de serviço |
| `revisar-reentregas` | `revisar-reentregas.ts` | Revisão de reentregas paradas (gera CSV local) |
| `compras` | `scripts/compras/coletar-sig.ts` | Coleta do SIG2000 para o Compras (`--carga-inicial=AAAA-MM-DD` carrega as vendas antigas; `--vendas=de:ate` relê um período) |
| `compras-cadastro` | `scripts/compras/importar-cadastro.ts` | Importa a aba "matriz" do Excel do setor para `cp_cadastro` (`-- "dados-locais/ARQUIVO.xlsx" [--previa]`); o mesmo que a tela Cadastro |
| `estoque-picking` | `scripts/estoque/importar-picking.ts` | Importa a aba PICKING das planilhas dos galpões para `est_picking` (`-- "dados-locais/estoque/GP 85 ....xlsm" [outros] [--previa]`); troca as posições de cada galpão; o mesmo que a tela Importar |

### Agendamento

**Situação:** ligado ao banco (tabelas `ag_*`, migração 0019) desde 25/11/2026; 5 horários da baixa e situação "Não entregue" na migração 0021 (26/11/2026); a busca de dados da OC no SIG2000 foi cancelada (tudo é digitado); o histórico do sistema antigo (RM, SQLite) entra pelo script `scripts/agendamento/importar-legado.ts`. Ficaram de fora: valor da nota, pallets e placa. Levantamento das telas do sistema atual e de cada campo em [docs/agendamento/TELAS.md](docs/agendamento/TELAS.md).

| Tela / função | Arquivo |
|---|---|
| Agenda (`/agendamento`): busca, indicadores do dia, tabela e, abaixo dela, o tempo de recebimento por portão | [src/app/(agendamento)/agendamento/page.tsx](src/app/(agendamento)/agendamento/page.tsx) · [components/agendamento/Agenda.tsx](src/components/agendamento/Agenda.tsx) |
| Novo agendamento / editar (painel lateral): campos digitáveis com sugestões dos Parâmetros; valor novo vira opção sozinho | [components/agendamento/FormAgendamento.tsx](src/components/agendamento/FormAgendamento.tsx) |
| Detalhe, cancelar, reagendar, excluir (painel lateral) | [components/agendamento/DetalheAgendamento.tsx](src/components/agendamento/DetalheAgendamento.tsx) |
| **Recebimento** (`/agendamento/recebimento`): baixa no dia seguinte; indicadores (notas recebidas/totais, aguardando baixa, não entregues); 5 horários editáveis na linha; Recebido / Não entregue (→ reagendar ou cancelar); abre com a linha marcada na Agenda (`?agendamento=id`) | [app/(agendamento)/agendamento/recebimento/page.tsx](src/app/(agendamento)/agendamento/recebimento/page.tsx) · [components/agendamento/Recebimento.tsx](src/components/agendamento/Recebimento.tsx) |
| Reagendar e situação exibida ("Sem baixa", "Reagendado") | [components/agendamento/Reagendar.tsx](src/components/agendamento/Reagendar.tsx) |
| **Dashboard** (`/agendamento/dashboard`): pedidos (notas) por dia, entregues, tempos de operação, por portão e por fornecedor | [app/(agendamento)/agendamento/dashboard/page.tsx](src/app/(agendamento)/agendamento/dashboard/page.tsx) · [components/agendamento/PainelAgendamento.tsx](src/components/agendamento/PainelAgendamento.tsx) |
| **Ao vivo** (`/agendamento/ao-vivo`): cargas de hoje por etapa (aguardando, no pátio, descarregando, contagem, finalizada), atualiza a cada minuto (só com a aba visível, seg–sex 6h–19h) | [app/(agendamento)/agendamento/ao-vivo/page.tsx](src/app/(agendamento)/agendamento/ao-vivo/page.tsx) · [components/agendamento/AoVivo.tsx](src/components/agendamento/AoVivo.tsx) |
| Dados compartilhados entre as telas (carregados do banco no layout) | [components/agendamento/DadosAgendamento.tsx](src/components/agendamento/DadosAgendamento.tsx) · [app/(agendamento)/layout.tsx](src/app/(agendamento)/layout.tsx) |
| Gravação (salvar, excluir, parâmetros) | [app/(agendamento)/agendamento/acoes.ts](src/app/(agendamento)/agendamento/acoes.ts) |
| Importação do sistema antigo (`--previa` não grava; `--comparar` mostra as diferenças arquivo × banco; rodar de novo atualiza pela regra da migração oficial) | [scripts/agendamento/importar-legado.ts](scripts/agendamento/importar-legado.ts) |
| **Extração da base completa** (.xlsx: aba "Notas" para análise, uma linha por nota, + uma aba por tabela ag_*): botão em Parâmetros (montado no navegador, sem limite de tamanho) ou comando local (grava em `dados-locais/`) | [lib/agendamento/exportar.ts](src/lib/agendamento/exportar.ts) · [lib/supabase/navegador.ts](src/lib/supabase/navegador.ts) · [scripts/agendamento/exportar-base.ts](scripts/agendamento/exportar-base.ts) |
| **Equipe de conferência** (Recebimento, abaixo da listagem): livre, conferindo (à mão ou pelo WMS), ocupado, faltou; conferentes com usuário do WMS nos Parâmetros | [components/agendamento/EquipeConferencia.tsx](src/components/agendamento/EquipeConferencia.tsx) · [lib/agendamento/equipe.ts](src/lib/agendamento/equipe.ts) |
| **WMS → Agendamento** (só leitura): início e fim da contagem POR NF (primeiro e último produto lançados), a cada minuto com o Ao vivo ou o Recebimento aberto (aba visível, seg–sex 6h–19h) e a cada 10 min pelo robô do GitHub | [lib/agendamento/wms.ts](src/lib/agendamento/wms.ts) · [api/agendamento/wms/route.ts](src/app/api/agendamento/wms/route.ts) · [components/agendamento/SincronizacaoWms.tsx](src/components/agendamento/SincronizacaoWms.tsx) · [scripts/agendamento/wms-sincronizar.ts](scripts/agendamento/wms-sincronizar.ts) · [.github/workflows/wms-agendamento.yml](.github/workflows/wms-agendamento.yml) |
| **NF-e → Agendamento** (API da contabilidade, só leitura): itens das NFs de entrada desde o agendamento. O número da NF na tabela de notas (painel da Agenda e Recebimento) abre os itens; robô às 9h, 10h30, 12h, 15h, 16h e 17h num computador da empresa (Agendador de Tarefas do Windows: a API só aceita conexões do Brasil). Botões **Buscar notas na contabilidade** (cabeçalho da Agenda e do Recebimento: sincronização completa) e **Buscar agora** (itens de uma NF), 10/12/2026, migração 0051: gravam um pedido que o mesmo computador atende em até 2 minutos. Detalhes em [docs/agendamento/TELAS.md](docs/agendamento/TELAS.md#nf-e-da-contabilidade-02122026) | [lib/agendamento/nfe.ts](src/lib/agendamento/nfe.ts) · [api/agendamento/nfe/route.ts](src/app/api/agendamento/nfe/route.ts) · [components/agendamento/ItensNfe.tsx](src/components/agendamento/ItensNfe.tsx) · [components/agendamento/BuscarNotasNfe.tsx](src/components/agendamento/BuscarNotasNfe.tsx) · [api/agendamento/nfe/geral/route.ts](src/app/api/agendamento/nfe/geral/route.ts) · [scripts/agendamento/nfe-sincronizar.ts](scripts/agendamento/nfe-sincronizar.ts) · [scripts/agendamento/nfe-pedidos.ts](scripts/agendamento/nfe-pedidos.ts) · [scripts/agendamento/criar-tarefa-pedidos.ps1](scripts/agendamento/criar-tarefa-pedidos.ps1) · [supabase/migrations/0051_agendamento_nfe_pedidos.sql](supabase/migrations/0051_agendamento_nfe_pedidos.sql) · [.github/workflows/nfe-agendamento.yml](.github/workflows/nfe-agendamento.yml) |
| **Carregamento por período** (02/12/2026): as telas do Agendamento leem só o período de que precisam (layout: 30 dias para trás e o futuro; Ao vivo: hoje; Recebimento: 7 dias; Agenda Anual: 1 ano; "Toda a base" só por botão; Dashboard: o período escolhido). Detalhes em [docs/agendamento/TELAS.md](docs/agendamento/TELAS.md#carregamento-por-período-02122026) | [lib/agendamento/banco.ts](src/lib/agendamento/banco.ts) · [api/agendamento/lista/route.ts](src/app/api/agendamento/lista/route.ts) · [components/agendamento/DadosAgendamento.tsx](src/components/agendamento/DadosAgendamento.tsx) |
| **Separar notas** (03/12/2026): no formulário da baixa, notas que vieram em outro caminhão (ou não vieram) viram uma parte do agendamento (P1, P2) com horários e baixa próprios; "Juntar de novo" desfaz. Migração 0031. Detalhes em [docs/agendamento/TELAS.md](docs/agendamento/TELAS.md#separar-notas-03122026) | [app/(agendamento)/agendamento/acoes.ts](src/app/(agendamento)/agendamento/acoes.ts) · [components/agendamento/Recebimento.tsx](src/components/agendamento/Recebimento.tsx) · [supabase/migrations/0031_agendamento_partes.sql](supabase/migrations/0031_agendamento_partes.sql) |
| WMS (Protheus, só leitura): reconhecimento da tela e sondagem da API de conferência de entrada (resultado em `dados-locais/wms/`) | [scripts/agendamento/wms-reconhecimento.ts](scripts/agendamento/wms-reconhecimento.ts) · [scripts/agendamento/wms-sondar.ts](scripts/agendamento/wms-sondar.ts) |
| Agendamento diário para imprimir (`/agendamento/relatorio?data=`) | [app/(agendamento)/agendamento/relatorio/page.tsx](src/app/(agendamento)/agendamento/relatorio/page.tsx) · [components/agendamento/RelatorioDiario.tsx](src/components/agendamento/RelatorioDiario.tsx) |
| **Relatório de movimentação** (03/12/2026, `/agendamento/movimentacao`): notas do dia no padrão do relatório de Movimentação de Compras do SIG, com valores do XML da NF-e; linhas cinza até a carga ser recebida; o fiscal marca as conferidas, assina com o mouse (assinatura pode ficar no perfil) e salva no histórico (ou salva e imprime). Migração 0032. Detalhes em [docs/agendamento/TELAS.md](docs/agendamento/TELAS.md#relatório-de-movimentação-03122026) | [components/agendamento/movimentacao/](src/components/agendamento/movimentacao/) · [lib/agendamento/movimentacao.ts](src/lib/agendamento/movimentacao.ts) · [lib/agendamento/movimentacaoBanco.ts](src/lib/agendamento/movimentacaoBanco.ts) · [api/agendamento/movimentacao/](src/app/api/agendamento/movimentacao/) · [api/agendamento/assinatura/route.ts](src/app/api/agendamento/assinatura/route.ts) · [supabase/migrations/0032_agendamento_movimentacao.sql](supabase/migrations/0032_agendamento_movimentacao.sql) |
| **Devoluções de item** (04/12/2026, `/agendamento/devolucoes`): no Recebimento, "Devolução de Item" nos itens da NF-e marca os itens e envia para a aba Devoluções, que abre o pop-up (quantidade, unidade, motivo); lista com filtro de data e PDF no padrão do Relatório de Entrada de Mercadorias do SIG, com o texto da devolução digitado; estoque e custos de hoje, código do fornecedor, cobrança e prazo vêm do SIG2000 ([lib/agendamento/devolucoesSig.ts](src/lib/agendamento/devolucoesSig.ts)). Marcação **Analisada** só para administrador ou Operador + Fiscal (migração 0037). Migração 0035. Detalhes em [docs/agendamento/TELAS.md](docs/agendamento/TELAS.md#devoluções-de-item-04122026) | [components/agendamento/devolucoes/](src/components/agendamento/devolucoes/) · [lib/agendamento/devolucoes.ts](src/lib/agendamento/devolucoes.ts) · [lib/agendamento/devolucoesBanco.ts](src/lib/agendamento/devolucoesBanco.ts) · [api/agendamento/devolucoes/route.ts](src/app/api/agendamento/devolucoes/route.ts) · [supabase/migrations/0035_agendamento_devolucoes.sql](supabase/migrations/0035_agendamento_devolucoes.sql) |
| Parâmetros: janela de recebimento e cadastros (`/agendamento/parametros`, administrador e operador; migração 0045) | [app/(agendamento)/agendamento/parametros/page.tsx](src/app/(agendamento)/agendamento/parametros/page.tsx) · [components/agendamento/Parametros.tsx](src/components/agendamento/Parametros.tsx) |
| Estilos | `agendamento.module.css`, `relatorio.module.css`, `parametros.module.css` (em `components/agendamento/`) |

**Regras e dados** (`src/lib/agendamento/`): `tipos.ts` (Agendamento com várias Notas, Recebimento, cadastros, janela), `regras.ts` (situações, "sem baixa", linhas por nota, totais, senha, busca, formatação, limite de tempo do dia e por portão, 5 horários e cálculo do recebimento, etapas do Ao vivo, opções digitadas), `banco.ts` (leitura das tabelas `ag_*`).

Ao criar arquivos novos do Agendamento, seguir o mesmo padrão: telas em `src/app/(agendamento)/`, APIs em `src/app/api/agendamento/`, componentes em `src/components/agendamento/`, regras em `src/lib/agendamento/`, scripts em `scripts/agendamento/`, documentação em `docs/agendamento/`. Tabelas novas com RLS por `papel_agendamento_atual()`.

### Compras

**Situação:** criado em 04/12/2026, em estruturação. Já tem capa na tela Sistemas, acesso por usuário na tela Usuários (Leitor, Operador, Administrador), a tela inicial e a **coleta diária do SIG2000** (cadastro, estoque, fornecedores, pedidos em aberto, vendas, feriados) nas tabelas `cp_`, com compactação depois de 60 dias. Desde 07/12/2026 o **painel** `/compras` mostra números reais (regras de [docs/compras/REGRAS.md](docs/compras/REGRAS.md)) e a tela **Cadastro** importa o Excel do setor. Detalhes e próximos passos em [docs/compras/ESTRUTURA.md](docs/compras/ESTRUTURA.md).

| Tela / função | Arquivo |
|---|---|
| Painel (`/compras`): 4 abas do artefato com os números calculados (posição, média, comprar, atípica, encalhados, curva ABC) | [src/app/(compras)/compras/page.tsx](src/app/(compras)/compras/page.tsx) · [components/compras/PainelCompras.tsx](src/components/compras/PainelCompras.tsx) · [lib/compras/calculo.ts](src/lib/compras/calculo.ts) · [lib/compras/tipos.ts](src/lib/compras/tipos.ts) |
| Cadastro (`/compras/cadastro`, operador e administrador): importa a aba "matriz" do Excel (lido no navegador) | [src/app/(compras)/compras/cadastro/](src/app/(compras)/compras/cadastro/) · [lib/compras/cadastro.ts](src/lib/compras/cadastro.ts) · [scripts/compras/importar-cadastro.ts](scripts/compras/importar-cadastro.ts) · [supabase/migrations/0042_compras_cadastro.sql](supabase/migrations/0042_compras_cadastro.sql) |
| Acesso: coluna `perfis.papel_compras` e `papel_compras_atual()` | [supabase/migrations/0034_compras_acesso.sql](supabase/migrations/0034_compras_acesso.sql) |
| Coleta do SIG2000 (tabelas `cp_`, recontagem semana/mês, compactação) | [src/lib/compras/coleta.ts](src/lib/compras/coleta.ts) · [scripts/compras/coletar-sig.ts](scripts/compras/coletar-sig.ts) · [.github/workflows/compras-sig.yml](.github/workflows/compras-sig.yml) · [supabase/migrations/0038_compras_sig.sql](supabase/migrations/0038_compras_sig.sql) |
| Capa da tela Sistemas | [public/sistemas/compras.webp](public/sistemas/compras.webp) |

Ao criar arquivos novos do Compras: telas em `src/app/(compras)/compras/`, APIs em `src/app/api/compras/`, componentes em `src/components/compras/`, regras em `src/lib/compras/`, scripts em `scripts/compras/`, documentação em `docs/compras/`. Tabelas novas com prefixo `cp_` e RLS por `papel_compras_atual()`.

### Estoque

**Situação:** criado em 07/12/2026. Capa na tela Sistemas, acesso por usuário na tela Usuários (Leitor, Operador, Administrador) e a tela **Picking**, que substitui a aba PICKING das planilhas "GP xx Armazenagem & Endereçamento". Detalhes em [docs/estoque/TELAS.md](docs/estoque/TELAS.md).

| O quê | Onde |
|---|---|
| Picking (`/estoque/picking`): aba Galpões com o desenho 3D dos três galpões (mouse destaca, clique abre); abas GP 85, GP 101 e GP 661; criar, editar e apagar posições; descrição, estoque e último recebimento do SIG2000; **Ver endereço** mostra a posição no desenho do galpão; **Imprimir etiqueta** de recebimento (cópia da aba ETIQUETA ARMAZENAGEM da planilha) | [src/app/(estoque)/estoque/picking/page.tsx](src/app/(estoque)/estoque/picking/page.tsx) · [components/estoque/Picking.tsx](src/components/estoque/Picking.tsx) · [components/estoque/MapaGalpao.tsx](src/components/estoque/MapaGalpao.tsx) · [components/estoque/EtiquetaRecebimento.tsx](src/components/estoque/EtiquetaRecebimento.tsx) · [lib/estoque/etiqueta.ts](src/lib/estoque/etiqueta.ts) · [lib/estoque/layouts.ts](src/lib/estoque/layouts.ts) · [api/estoque/](src/app/api/estoque/) · [lib/estoque/](src/lib/estoque/) |
| Divergências (`/estoque/divergencias`, 08/12/2026): Picking (planilha) × WMS dos três galpões juntos (filtro opcional), só no botão Comparar; nada é gravado no WMS; cada divergência decidida como "Planilha certa" (corrigir no WMS) ou "WMS certo" (corrige o Picking); migração 0047 | [components/estoque/Divergencias.tsx](src/components/estoque/Divergencias.tsx) · [lib/estoque/divergenciasBanco.ts](src/lib/estoque/divergenciasBanco.ts) · [api/estoque/divergencias/route.ts](src/app/api/estoque/divergencias/route.ts) |
| Mapa de pallets (`/estoque/pallets`, 08/12/2026): Picking do sistema sobre os endereços e pallets do WMS Nexus (robô de hora em hora, 07h–19h) e saldo do SIG ao vivo × soma do WMS; ocupação de todos os endereços por galpão, rua, prédio, nível e apartamento (ocupado, empenhado, vazio, posição de picking), busca de produto e produtos do endereço; leitura do WMS guardada no banco (`est_wms_posicoes`, `est_wms_mapas`, migração 0046) | [components/estoque/MapaPallets.tsx](src/components/estoque/MapaPallets.tsx) · [lib/estoque/palletsBanco.ts](src/lib/estoque/palletsBanco.ts) · [api/estoque/pallets/route.ts](src/app/api/estoque/pallets/route.ts) · [scripts/estoque/wms-mapa.ts](scripts/estoque/wms-mapa.ts) · [.github/workflows/estoque-wms-mapa.yml](.github/workflows/estoque-wms-mapa.yml) |
| Aéreo (`/estoque/aereo`, 09/12/2026): pulmão do WMS (nível 1+) por galpão, no formato do Picking, só leitura. Alerta de saldo (`/estoque/alertas`): picking (endereços da planilha, saldo do SIG; nada do WMS no picking) abaixo das faixas (padrão 75% / 50%) da capacidade de referência (a definida no produto, ou média diária × dias da curva, padrão A 5, B 12, C 20; botão Parâmetros e capacidade por produto, migração 0048) com o aéreo para repor, e dias de estoque do aéreo nas faixas do Compras. Consulta (`/estoque/consulta`): todos os produtos, SIG + aéreo do WMS, com detalhe (SIG ao vivo, Compras, pedidos, picking e aéreo). A tela Importar saiu (carga pelo terminal) | [components/estoque/Aereo.tsx](src/components/estoque/Aereo.tsx) · [components/estoque/Alertas.tsx](src/components/estoque/Alertas.tsx) · [components/estoque/Consulta.tsx](src/components/estoque/Consulta.tsx) · [components/estoque/ParametrosPicking.tsx](src/components/estoque/ParametrosPicking.tsx) · [lib/estoque/consolidado.ts](src/lib/estoque/consolidado.ts) · [lib/estoque/consolidadoBanco.ts](src/lib/estoque/consolidadoBanco.ts) · [api/estoque/](src/app/api/estoque/) · [lib/estoque/planilha.ts](src/lib/estoque/planilha.ts) · [scripts/estoque/importar-picking.ts](scripts/estoque/importar-picking.ts) |
| Pedido de venda (`/estoque/pedidos`, 15/12/2026, ao vivo): Separação / Pedido de venda do WMS (pedidos, não iniciados, em separação, separados, andamento, separadores ativos, lista com os itens) e a marca só / contém / sem papelaria pelo grupo do SIG; uma cópia por dia compartilhada entre quem abre (migração 0072) | [components/estoque/PedidosVenda.tsx](src/components/estoque/PedidosVenda.tsx) · [lib/estoque/pedidosVendaBanco.ts](src/lib/estoque/pedidosVendaBanco.ts) · [api/estoque/pedidos](src/app/api/estoque/pedidos/route.ts) |
| Acesso e tabelas: `perfis.papel_estoque`, `est_picking`, `est_importacoes` | [supabase/migrations/0043_estoque.sql](supabase/migrations/0043_estoque.sql) |
| Capa da tela Sistemas | [public/sistemas/estoque.webp](public/sistemas/estoque.webp) |

Ao criar arquivos novos do Estoque: telas em `src/app/(estoque)/estoque/`, APIs em `src/app/api/estoque/`, componentes em `src/components/estoque/`, regras em `src/lib/estoque/`, scripts em `scripts/estoque/`, documentação em `docs/estoque/`. Tabelas novas com prefixo `est_` e RLS por `papel_estoque_atual()`.

### Fiscal

**Situação:** criado em 10/12/2026. Capa na tela Sistemas, acesso por usuário na tela Usuários (Leitor, Operador, Administrador), as telas **Devoluções** (aguardando liberação em cima, liberadas embaixo) e **Movimentação** (relatório do dia, gerar e assinar, histórico com os dias aguardando relatório), e sino próprio (devolução nova). Usa as tabelas, componentes e APIs do Agendamento. Detalhes em [docs/fiscal/TELAS.md](docs/fiscal/TELAS.md).

| O quê | Onde |
|---|---|
| Telas | [src/app/(fiscal)/fiscal/](src/app/(fiscal)/fiscal/) |
| Acesso, leitura das tabelas do Agendamento e sino por sistema | [supabase/migrations/0049_fiscal.sql](supabase/migrations/0049_fiscal.sql) |
| Capa da tela Sistemas | [public/sistemas/fiscal.webp](public/sistemas/fiscal.webp) |

### Cadastro de Clientes

**Situação:** criado em 11/12/2026 a partir do pacote do Kaique (especificação, banco testado e protótipo). Dono do processo: setor de cadastro (financeiro, supervisora Luciene). Regras em [docs/clientes/ESPECIFICACAO.md](docs/clientes/ESPECIFICACAO.md). A regra de negócio mora no banco: o navegador só lê (RLS) e toda ação chama uma função `cli_*`, que confere perfil e etapa, grava o histórico e enfileira o e-mail. Pendentes para o piloto: lista real de documentos e serviço de e-mail (o envio da fila `cli_avisos` ainda não existe).

| O quê | Onde |
|---|---|
| Lista de solicitações (`/clientes`) | [app/(clientes)/clientes/page.tsx](src/app/(clientes)/clientes/page.tsx) · [components/clientes/ListaSolicitacoes.tsx](src/components/clientes/ListaSolicitacoes.tsx) |
| Nova solicitação (`/clientes/nova`) | [app/(clientes)/clientes/nova/page.tsx](src/app/(clientes)/clientes/nova/page.tsx) · [components/clientes/NovaSolicitacao.tsx](src/components/clientes/NovaSolicitacao.tsx) |
| Detalhe: ações, documentos, histórico (`/clientes/<id>`) | [app/(clientes)/clientes/[id]/page.tsx](src/app/(clientes)/clientes/[id]/page.tsx) · [components/clientes/DetalheSolicitacao.tsx](src/components/clientes/DetalheSolicitacao.tsx) |
| Painel (`/clientes/painel`) | [components/clientes/PainelClientes.tsx](src/components/clientes/PainelClientes.tsx) · [lib/clientes/painel.ts](src/lib/clientes/painel.ts) |
| Parâmetros: documentos exigidos e avisos (`/clientes/parametros`) | [components/clientes/ParametrosClientes.tsx](src/components/clientes/ParametrosClientes.tsx) |
| Ações (chamam as funções do banco) | [app/(clientes)/clientes/acoes.ts](src/app/(clientes)/clientes/acoes.ts) |
| Etapa do Fiscal: Pessoa e Tipo de contribuinte (`/fiscal/clientes`, 0078) | [app/(fiscal)/fiscal/clientes/](src/app/(fiscal)/fiscal/clientes/) · [components/clientes/FiscalClientes.tsx](src/components/clientes/FiscalClientes.tsx) · [lib/clientes/fiscal.ts](src/lib/clientes/fiscal.ts) |
| Leitura, tipos e upload | [lib/clientes/banco.ts](src/lib/clientes/banco.ts) · [lib/clientes/tipos.ts](src/lib/clientes/tipos.ts) · [lib/clientes/enviarArquivos.ts](src/lib/clientes/enviarArquivos.ts) |
| Banco: tabelas `cli_`, funções do fluxo, RLS e bucket `clientes-documentos` | [supabase/migrations/0054_clientes.sql](supabase/migrations/0054_clientes.sql) |
| Banco: documentos incluídos na solicitação e anexo do vendedor só ao abrir e na devolução | [supabase/migrations/0058_clientes_documentos_adicionais.sql](supabase/migrations/0058_clientes_documentos_adicionais.sql) |
| Banco: campos da tela Clientes 1/11 do SIG e baixa automática no SIG | [supabase/migrations/0059_clientes_dados_sig.sql](supabase/migrations/0059_clientes_dados_sig.sql) |
| Consulta de CNPJ/CEP (BrasilAPI) e do cliente no SIG; baixa automática | [lib/clientes/consultas.ts](src/lib/clientes/consultas.ts) · [lib/clientes/baixaSig.ts](src/lib/clientes/baixaSig.ts) |
| Robô do SIG2000 (preenche a tela Clientes 1/11; fase 1 não salva) | [docs/clientes/ROBO_SIG.md](docs/clientes/ROBO_SIG.md) · [public/robo-sig/](public/robo-sig/) (robô instalado no computador de quem aciona; passo a passo em /clientes/robo-sig) · [scripts/clientes/robo-sig.ts](scripts/clientes/robo-sig.ts) (manutenção: `npm run robo-sig -- --atualizar-enderecos`) |
| Testes do banco (165, em memória, sem tocar no Supabase) | [scripts/clientes/testar-banco.mjs](scripts/clientes/testar-banco.mjs): `npm install --no-save @electric-sql/pglite` e `node scripts/clientes/testar-banco.mjs` |
| Capa da tela Sistemas | [public/sistemas/clientes.webp](public/sistemas/clientes.webp) |

Ao criar arquivos novos do Cadastro de Clientes: telas em `src/app/(clientes)/clientes/`, componentes em `src/components/clientes/`, regras em `src/lib/clientes/`, scripts em `scripts/clientes/`, documentação em `docs/clientes/`. Tabelas novas com prefixo `cli_`; escrita só por função do banco.

### Vendas

**Situação:** criado em 11/12/2026 a partir de dois artefatos do claude.ai ("Vendas · Jae Descartáveis" e "Parcial de Vendas JAE"), que tinham cópias separadas das mesmas tabelas. Agora equipes, Chamex, metas e dias úteis existem uma vez só (tela Parâmetros) e o faturado vem do SIG2000 pelo robô. Regras em [docs/vendas/REGRAS.md](docs/vendas/REGRAS.md). Visão de cada pessoa (todas, uma gerência ou uma supervisão) escolhida na tela Usuários; o servidor recorta a base antes de mandar ao navegador.

| O quê | Onde |
|---|---|
| Painel de Vendas (`/vendas`): abas Geral, Clientes, uma por gerência e Supervisoras | [app/(vendas)/vendas/page.tsx](src/app/(vendas)/vendas/page.tsx) · [components/vendas/PainelVendas.tsx](src/components/vendas/PainelVendas.tsx) · [lib/vendas/agregacao.ts](src/lib/vendas/agregacao.ts) |
| Parcial do dia (`/vendas/parcial`): pedidos de hoje contra a meta do dia, Excel | [app/(vendas)/vendas/parcial/page.tsx](src/app/(vendas)/vendas/parcial/page.tsx) · [components/vendas/ParcialVendas.tsx](src/components/vendas/ParcialVendas.tsx) · [api/vendas/pedidos](src/app/api/vendas/pedidos/route.ts) · [lib/vendas/pedidos.ts](src/lib/vendas/pedidos.ts) |
| Parâmetros (`/vendas/parametros`): metas, markup, dias úteis, equipes, Chamex, coletas | [components/vendas/ParametrosVendas.tsx](src/components/vendas/ParametrosVendas.tsx) · [app/(vendas)/vendas/parametros/acoes.ts](src/app/(vendas)/vendas/parametros/acoes.ts) · [lib/vendas/parametros.ts](src/lib/vendas/parametros.ts) |
| Regras (meta do recorte, projeção, situação do cliente, formatos) e visão | [lib/vendas/regras.ts](src/lib/vendas/regras.ts) · [lib/vendas/visao.ts](src/lib/vendas/visao.ts) · [lib/vendas/dados.ts](src/lib/vendas/dados.ts) |
| Robô do SIG2000 (faturado, carteira, calendário, compactação) | [lib/vendas/coleta.ts](src/lib/vendas/coleta.ts) · [scripts/vendas/coletar-sig.ts](scripts/vendas/coletar-sig.ts) · [.github/workflows/vendas-sig.yml](.github/workflows/vendas-sig.yml) |
| BI Vendas (`/bi`, substitui o Qlik): módulo do portal com a página pronta dentro; acesso em Usuários (`perfis.papel_bi`, 0079), que mantém `bi.acessos` em dia; dados no schema `bi` (pg_cron 06:30 e 06:50) e nas Edge Functions `bi-sig-sync` e `bi-dados`, criados direto no Supabase (as migrações estão copiadas em `supabase/migrations/20261216*_bi_jae_*.sql`; por terem número de data, o envio das nossas pede `npx supabase db push --remote --include-all`) | [app/(bi)/bi/page.tsx](src/app/(bi)/bi/page.tsx) · [public/bi/index.html](public/bi/index.html) · [api/bi/route.ts](src/app/api/bi/route.ts) |
| Carga dos parâmetros por arquivo (JSON em `dados-locais/vendas/`, fora do Git) | [scripts/vendas/importar-parametros.ts](scripts/vendas/importar-parametros.ts) |
| Banco: tabelas `vd_`, funções `vd_base_mes`, `vd_compactar`, `vd_recalcular_cliente_mes`, `vd_meses`, RLS | [supabase/migrations/0057_vendas.sql](supabase/migrations/0057_vendas.sql) |
| Capa da tela Sistemas | [public/sistemas/vendas.webp](public/sistemas/vendas.webp) |

Ao criar arquivos novos do Vendas: telas em `src/app/(vendas)/vendas/`, componentes em `src/components/vendas/`, regras em `src/lib/vendas/`, scripts em `scripts/vendas/`, documentação em `docs/vendas/`. Tabelas novas com prefixo `vd_`.

---

## Dados compartilhados entre os sistemas

Os módulos foram nascendo separados e hoje conversam. Regra: antes de puxar um dado de fora, ver se outro módulo já o guarda no banco e reaproveitar; leitura ao vivo de fonte externa passa por uma cópia única no banco, usada por todos.

| Dado | Quem puxa | Quem reaproveita |
|---|---|---|
| Produtos, grupos, estoque e pedidos de compra do SIG (`cp_produtos`, `cp_grupos`, `cp_estoque`, …) | Compras (robô, duas vezes ao dia) | Estoque (Consulta, Alerta de saldo, papelaria do Pedido de venda), Fiscal/Agendamento (PDF de devolução) |
| Token do WMS Nexus (`ag_wms_token`) e as leituras via `getNexus` ([lib/agendamento/wms.ts](src/lib/agendamento/wms.ts)) | Agendamento | Estoque (Mapa de pallets, Aéreo, Pedido de venda) |
| Endereços e saldos do WMS (`est_wms_posicoes`) | Estoque (robô de hora em hora) | Aéreo, Alerta de saldo, Consulta, Divergências |
| Pedido de venda do WMS (`est_pv_leituras`) | Estoque (com a tela aberta, no máximo a cada 55 s) | Todos que abrem a tela usam a mesma cópia |
| NF-e (`ag_nfe`) | Robô NF-e local | Agendamento, Fiscal |

---

## Stack

| Camada | Tecnologia |
|---|---|
| App web + API | Next.js 15 (App Router) + TypeScript |
| Banco + autenticação | Supabase (Postgres, RLS por papel) |
| Planilhas Excel | SheetJS (`xlsx`) |
| Google Sheets / Drive | `google-auth-library` (conta de serviço) |
| Gráficos | Chart.js + react-chartjs-2 |
| PDF | puppeteer-core + `@sparticuz/chromium` (na Vercel) |
| Fontes / ícones | Source Sans 3 + Source Code Pro, Carbon Icons |
| Robôs agendados | GitHub Actions |
| Hospedagem | Vercel (deploy automático a cada push na main) |

---

## Dados sensíveis

As planilhas têm **nomes de clientes, NFs, valores, placas e nomes de funcionários**. Por isso:

- `*.xlsx`, `*.csv`, `*.pdf`, o HTML de referência, `dados-locais/` e `planilhas carga/` estão no `.gitignore`. **Não versionar dados reais.**
- Chaves (`.env.local`, `credenciais-google.json`) nunca vão para o repositório.
