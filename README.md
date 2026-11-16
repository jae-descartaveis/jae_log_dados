# JAE Dados — Portal de Indicadores de Entregas

Portal web da **JAE Descartáveis** para centralizar os dados operacionais de entregas e devoluções, que hoje vivem em planilhas Excel enviadas todo dia, e gerar dashboards e relatórios exportáveis.

> **Status:** estrutura inicial. A primeira versão do dashboard entrega os **mesmos dados do HTML de referência**, com o visual definido no [DESIGN.md](DESIGN.md).
>
> | Documento | Conteúdo |
> |---|---|
> | [docs/REGRAS_DE_NEGOCIO.md](docs/REGRAS_DE_NEGOCIO.md) | Layout da planilha, fórmulas, semáforo, escopo |
> | [DESIGN.md](DESIGN.md) | Cores, logo, fontes, ícones, componentes e proibições visuais |
> | [docs/O_QUE_TEMOS_PARA_HOJE.md](docs/O_QUE_TEMOS_PARA_HOJE.md) | Pendências e próximos passos |

---

## O que o sistema faz

| Módulo | Descrição |
|---|---|
| **Autenticação** | Login com e-mail/senha (Supabase Auth). Papéis `admin`, `operador`, `leitor`, aplicados no banco com Row Level Security. |
| **Importação de planilhas** | Upload do `.xlsx` diário ("Dashboard de Entregas JAE"). Lê as abas `BASE_DIARIA`, `BASE DEV-REENT` e `MOTIVOS RETORNOS`, valida, mostra uma prévia e grava com upsert (sem duplicar). |
| **Planilhas Google vinculadas** | Planilhas online cadastradas pelo admin e sincronizadas automaticamente: quase em tempo real via gatilho do Apps Script, mais uma rodada de segurança a cada 15 min. |
| **Dashboard** | KPIs (pedidos, realizadas, retornos, eficiência, rotas), semáforo, evolução diária, rotas, equipe, devoluções e registros. Visão diária/semanal/mensal e filtros. |
| **Relatórios** | Exportação em **Excel** (com abas e formatação), **PDF** (layout de impressão) e **CSV**, do período e dos filtros selecionados. |
| **Histórico** | Toda importação/sincronização fica registrada: quem, quando, origem e avisos de qualidade do dado. |

---

## Stack

| Camada | Tecnologia | Por quê |
|---|---|---|
| App web + API | **Next.js 15** (App Router) + **TypeScript** | Front e back no mesmo projeto, deploy simples. |
| Banco + Auth | **Supabase** (Postgres) | Autenticação pronta, RLS por papel, plano gratuito suficiente para começar. |
| Leitura de Excel | **SheetJS (xlsx)** | Já usado no dashboard de referência. |
| Geração de Excel | **ExcelJS** | Relatórios com formatação, cores do semáforo e várias abas. |
| Google Sheets | **googleapis** (conta de serviço) + **Apps Script** (gatilho `onEdit`) | Sincronização sem precisar de login Google de cada usuário. |
| Gráficos | **Chart.js** | Mesmo motor do dashboard de referência. |
| Fontes / ícones | **Source Sans 3 + Source Code Pro**, **Carbon Icons** | Tipografia alinhada à logo, visual técnico (ver DESIGN.md). |
| Hospedagem | **Vercel** | Integração com GitHub, cron nativo para a sincronização. |
| Testes | **Vitest** | Testes das regras de negócio e dos parsers. |

---

## Arquitetura

```
                ┌──────────────────────┐
  .xlsx diário ─►  /importar (upload)  │
                └──────────┬───────────┘
                           │  parse + validação (src/lib/importacao)
                           ▼
 Google Sheets ──onEdit──► /api/sync/google ──► normalização + regras ──► Supabase (Postgres)
   (Apps Script)    ▲       (src/lib/google)      (src/lib/regras)          entregas / devolucoes
                    │                                                       motivos / importacoes
           Vercel Cron (15 min)                                                   │ RLS por papel
                                                                                   ▼
                                                     /dashboard  ◄──── leitura ────┤
                                                     /relatorios ──► XLSX / PDF / CSV
```

**Fluxo da planilha Google:** um Apps Script instalado na planilha dispara `POST /api/sync/google` (assinado com `SYNC_WEBHOOK_SECRET`) a cada edição, com intervalo mínimo de alguns segundos entre disparos. O servidor lê a aba pela API do Google com a conta de serviço e faz o mesmo upsert do upload manual. O cron da Vercel cobre edições perdidas.

---

## Estrutura de pastas

```
.
├── docs/
│   └── REGRAS_DE_NEGOCIO.md      # layout da planilha, fórmulas, semáforo, pendências
├── supabase/
│   └── migrations/               # schema SQL + políticas RLS
├── src/
│   ├── app/
│   │   ├── (auth)/login/         # tela de login
│   │   ├── (app)/dashboard/      # painel principal (abas: resumo, dia, rotas, equipe, devoluções, registros)
│   │   ├── (app)/importar/       # upload + prévia + confirmação
│   │   ├── (app)/relatorios/     # escolha de período/filtros e exportação
│   │   ├── (app)/admin/fontes/   # cadastro das planilhas Google (admin)
│   │   └── api/
│   │       ├── importar/         # recebe o .xlsx já validado e grava
│   │       ├── sync/google/      # webhook do Apps Script + alvo do cron
│   │       └── relatorios/       # gera XLSX / PDF / CSV
│   ├── lib/
│   │   ├── regras/               # ★ regras de negócio puras (eficiência, semáforo, normalização)
│   │   ├── importacao/           # layout esperado da planilha e parser
│   │   ├── google/               # cliente Google Sheets
│   │   ├── relatorios/           # montagem dos arquivos exportados
│   │   └── supabase/             # clientes browser/servidor
│   └── components/               # UI compartilhada (KPI, semáforo, tabela, gráficos)
└── tests/
    └── fixtures/                 # planilhas ANONIMIZADAS para teste (*.anon.xlsx)
```

---

## Rodando localmente

Pré-requisitos: **Node.js 20+** e o `.env.local` preenchido (passo a passo em **[docs/SUPABASE.md](docs/SUPABASE.md)**).

```bash
npm install          # só na primeira vez
npm run dev          # abra http://localhost:3000 e entre com seu usuário
```

Todos os dados vêm do banco (Supabase). Para colocar dados novos:

- **Pela tela:** botão **Importar planilha** (perfis admin e operador): envia o `.xlsx`, mostra a prévia e grava após a confirmação.
- **Pelo terminal** (cargas grandes, como o histórico): `npm run importar -- <arquivo.xlsx ou pasta>`. Use `--previa` para só simular. Usa exatamente a mesma função da tela.

### Vinculando uma planilha Google
1. Compartilhe a planilha com o e-mail da conta de serviço (`GOOGLE_SERVICE_ACCOUNT_EMAIL`), permissão **Leitor**.
2. Em **Admin → Fontes**, cadastre o ID da planilha (o trecho da URL entre `/d/` e `/edit`), a aba e o tipo de dado.
3. Instale o Apps Script de gatilho na planilha (o script vai ficar em `docs/` quando o módulo for implementado).

---

## ⚠ Dados sensíveis

As planilhas têm **nomes de clientes, NFs, valores, placas e nomes de funcionários**. Por isso:

- `*.xlsx`, `*.csv` e o HTML de referência (que traz dados embutidos) estão no `.gitignore`. **Não versionar planilhas reais.**
- Para testes, use apenas arquivos anonimizados em `tests/fixtures/*.anon.xlsx`.
- Chaves (`.env.local`, JSON da conta de serviço) nunca vão para o repositório.

---

## Roadmap

- [x] Levantamento das regras a partir da planilha e do dashboard de referência
- [x] Estrutura do projeto, schema do banco e RLS
- [ ] Validação das regras com a operação ([pendências](docs/REGRAS_DE_NEGOCIO.md#7-pendências-para-a-operação-confirmar))
- [ ] Autenticação e gestão de usuários
- [ ] Importação de `.xlsx` com prévia e relatório de validação
- [ ] Dashboard (paridade com o HTML de referência)
- [ ] Exportação de relatórios (XLSX / PDF / CSV)
- [ ] Integração com Google Sheets (conta de serviço + Apps Script + cron)
- [ ] Deploy na Vercel
