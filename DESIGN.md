# DESIGN — JAE Dados

Guia visual obrigatório para todas as telas, relatórios exportados (PDF/Excel) e componentes.

**Objetivo:** parecer um **sistema operacional de empresa de logística**, sóbrio, denso e confiável, com a identidade da JAE. **Não** pode ter a "cara de IA" genérica: cards arredondados flutuando, gradientes, emojis, roxo e brilho.

> **Base:** logo oficial recebida em 16/11/2026, por enquanto como imagem de referência em [`public/marca/`](public/marca/). As cores abaixo foram **medidas nos pixels** da logo. Falta o arquivo vetorial (SVG) para uso final.

---

## 1. Regras inegociáveis

| # | Regra |
|---|---|
| 1 | **Zero cantos arredondados.** `border-radius: 0` em tudo: botões, inputs, cards, tabelas, modais, tooltips, badges, barras de gráfico, indicadores. Sem exceções. |
| 2 | **Zero emojis.** Nem em títulos, abas, alertas, botões, toasts ou relatórios. Ícones só da biblioteca definida (§5). |
| 3 | **Sem gradientes, glassmorphism, blur ou brilho na interface.** Cores chapadas. O gradiente lima→teal existe **só dentro da logo** e não é reproduzido em botões, fundos, barras ou gráficos. |
| 4 | **Sem sombras decorativas.** Separação por **bordas de 1px**. Sombra só em elementos que flutuam sobre a página (modal, dropdown), e discreta: `0 2px 8px rgb(0 0 0 / .10)`. |
| 5 | **Sem roxo, violeta, rosa ou azul neon.** Esses tons são a assinatura visual de produto de IA e nem existem na marca. |
| 6 | **Sem ilustrações, mascotes, "hero" ou texto de marketing.** A tela abre direto nos dados. |
| 7 | **Sem animações chamativas.** Transições de no máximo 120ms, só em hover/foco. |
| 8 | **Cor nunca é a única informação.** Todo semáforo tem também o texto (VERDE / AMARELO / VERMELHO) ou o percentual. |
| 9 | **Cores puras da marca (teal e lima) nunca como cor de texto** nem como fundo de texto branco: o contraste reprova (§2.1). |
| 10 | **Textos sóbrios.** Sem exclamações nem "Ops!". Use, por exemplo: "Importação concluída: 31 operações, 0 rejeitadas." |

---

## 2. Cores

Tokens CSS definidos em `:root`. **Nunca usar hex solto no código:** sempre `var(--token)`.
Contraste medido pela norma WCAG; o mínimo para texto é 4,5:1.

### 2.1 Marca (medidas na logo)

| Token | Hex | Origem | Contraste no branco | Uso permitido |
|---|---|---|---|---|
| `--jae-teal` | `#18BDAA` | "e" e final do contorno | 2,4:1 | Acentos **não textuais**: sublinhado da aba ativa, barra lateral do KPI, série de gráfico, foco de input |
| `--jae-lima` | `#ACD72F` | "a" e início do contorno | 1,7:1 | Acento mínimo: marcador de destaque, série secundária. **Nunca** texto, nunca fundo grande |
| `--jae-cinza` | `#8C8B88` | "descartáveis" | 3,4:1 | Ícones e textos grandes (≥ 18px), bordas fortes |
| `--jae-papel` | `#F7F6F2` | fundo da logo | — | **Fundo da página** (off-white quente) |

### 2.2 Derivados funcionais (mesma matiz do teal, escurecidos para leitura)

| Token | Hex | Contraste no branco | Uso |
|---|---|---|---|
| `--teal-700` | `#0B7366` | 5,7:1 | **Ação primária** (botão, link), texto de destaque |
| `--teal-800` | `#095C52` | 7,9:1 | Hover/pressionado da ação primária |
| `--teal-900` | `#0A3D37` | 12,1:1 | Cabeçalho de relatórios PDF/Excel, títulos fortes |
| `--teal-50` | `#E5F5F2` | — | Linha selecionada, filtro ativo, hover de tabela |

### 2.3 Neutros (quentes, alinhados ao cinza da logo)

| Token | Hex | Uso |
|---|---|---|
| `--fundo` | `#F7F6F2` (= `--jae-papel`) | Fundo da página |
| `--superficie` | `#FFFFFF` | Painéis, tabelas, barra superior |
| `--superficie-alt` | `#FAF9F6` | Cabeçalho de tabela, zebra |
| `--borda` | `#E2E0D9` | Bordas e divisores (1px) |
| `--borda-forte` | `#BFBDB6` | Borda de input, separador de seção |
| `--texto` | `#1E2422` | Texto principal (15,8:1) |
| `--texto-sec` | `#5C5B57` | Rótulos, legendas (6,8:1) |
| `--texto-desab` | `#A3A19B` | Desabilitado |

### 2.4 Semáforo (régua do Excel: ≥98% / 95–97,99% / <95%)

O verde do semáforo é **verde-folha**, puxado para o lima da marca, para não se confundir com o teal das ações.

| Token | Hex | Contraste | Fundo (`-bg`) | Faixa |
|---|---|---|---|---|
| `--verde` | `#3F7A12` | 5,2:1 | `#EEF5E3` | ≥ 98% |
| `--amarelo` | `#9A6200` | 5,1:1 | `#FBF1DC` | 95% – 97,99% |
| `--vermelho` | `#B42318` | 6,6:1 | `#FBE6E4` | < 95% |

Os mesmos três tons servem para status de sistema (sucesso, aviso, erro). Não criar outros verdes/vermelhos.

### 2.5 Gráficos

Séries categóricas, nesta ordem: `--teal-700` · `--jae-teal` · `--jae-lima` · `--jae-cinza` · `--teal-900`.
"Pedidos × Realizadas": pedidos em `--jae-cinza`, realizadas em `--teal-700`.
Cores do semáforo **só** quando o dado é de semáforo.

---

## 3. Logo

**Recebido:** duas imagens de referência (raster, baixa resolução):
- [`public/marca/logo-referencia.jpg`](public/marca/logo-referencia.jpg): versão principal, contorno e letras em gradiente lima→teal, "descartáveis" em cinza, sobre fundo off-white.
- [`public/marca/logo-referencia-fundo-lima.png`](public/marca/logo-referencia-fundo-lima.png): versão sobre fundo lima, com o balão preenchido de branco.

**Pendente:** arquivo vetorial oficial (SVG ou PDF/AI). As imagens atuais servem como referência e para protótipo, **não** para produção (ficam serrilhadas no PDF e em telas de alta densidade).

**Uso:**
- Barra superior: fundo **branco** (`--superficie`), logo principal com 32px de altura, borda inferior 1px `--borda`. O gradiente da logo não funciona bem em fundo escuro, então a interface não usa barra escura.
- Tela de login: logo principal com 64px de altura, sobre `--jae-papel`.
- Cabeçalho de PDF/Excel: logo principal, à esquerda.
- Margem livre mínima ao redor: a altura do "j".

**Proibido:** recriar, redesenhar ou "estilizar" a logo; extrair o balão como ícone solto; aplicar sombra ou contorno extra; distorcer proporção; trocar as cores; usar o gradiente da logo fora dela.

**Sobre os cantos:** o balão da logo é arredondado. Isso é da marca e se mantém **dentro da logo**. A interface continua 100% reta (§1, regra 1), o que cria contraste entre a marca, amigável, e o sistema, técnico.

---

## 4. Tipografia

A palavra "jae" da logo é **lettering próprio** (desenho exclusivo, não é uma fonte instalável) e não deve ser imitada. O "descartáveis" usa uma sans humanista de traço limpo. A tipografia da interface segue essa família de desenho:

| Uso | Fonte | Observação |
|---|---|---|
| Interface e relatórios | **Source Sans 3** (400, 600, 700) | Humanista, próxima do "descartáveis"; excelente legibilidade em tamanho pequeno e em tabelas densas. |
| Números em tabelas, placas, NF, IDs | **Source Code Pro** (400, 500) | Mesma família, dígitos de largura fixa: colunas alinham e placas ficam legíveis. |

- Se a JAE tiver **manual de marca** com fonte institucional, ela substitui a Source Sans 3 (fica na lista de pendências).
- Fontes servidas localmente via `next/font` (sem depender de CDN em produção).
- KPIs com `font-variant-numeric: tabular-nums`.
- **Escala (px):** 11 rótulo · 12 tabela · 14 corpo · 16 subtítulo · 19 título de seção · 30 valor de KPI. Nada acima de 30px.
- Rótulos de seção e cabeçalhos de tabela em **MAIÚSCULAS**, 11px, peso 600, `letter-spacing: .05em`, cor `--texto-sec`.
- Interface em caixa normal; **não** imitar o minúsculo estilizado da logo em títulos.

---

## 5. Ícones

- Biblioteca única: **IBM Carbon Icons** (`@carbon/icons-react`). Traço técnico e reto, coerente com a interface sem cantos.
- Tamanhos: 16px (padrão, tabelas e botões) e 20px (barra superior). Cor herdada do texto (`currentColor`), normalmente `--texto-sec`; `--teal-700` quando ativo.
- Ícone sempre acompanhado de texto, exceto em botões de ação repetitiva em tabela (com `aria-label` e tooltip).
- **Proibido:** emojis, ícones coloridos/ilustrados, misturar bibliotecas, ícones "mágicos" (varinha, estrelinhas, raio) e Lucide/Heroicons (identidade padrão de produto gerado por IA).

| Função | Ícone Carbon |
|---|---|
| Resumo | `Dashboard` |
| Por dia | `Calendar` |
| Rotas | `Delivery` |
| Equipe | `UserMultiple` |
| Devoluções | `Renew` |
| Registros | `Table` |
| Importar | `Upload` |
| Exportar | `Download` |
| Filtro | `Filter` |
| Alerta | `WarningAlt` |
| Sair | `Logout` |

---

## 6. Componentes

| Componente | Especificação |
|---|---|
| **Barra superior** | Altura 56px, fundo `--superficie`, borda inferior 1px `--borda`. Logo à esquerda; usuário e sair à direita em `--texto-sec`. Rótulos sempre em uma linha; com muitas opções, as afins viram um menu suspenso (botão com seta, lista com borda superior `--jae-teal`), ex.: Relatórios no Agendamento. |
| **Abas** | Texto 14px/600; ativa com sublinhado de 3px `--jae-teal` e texto `--texto`; inativas em `--texto-sec`. Sem fundo, sem "pílula". |
| **Painel** | Fundo `--superficie`, borda 1px `--borda`, **canto reto**, padding 16px. Título no padrão de rótulo (§4). |
| **KPI** | Faixa horizontal de células separadas por bordas de 1px (não cards soltos). Rótulo em cima, valor 30px em `--texto`, linha de contexto 11px. Barra de 3px no topo: `--jae-teal` (neutro) ou cor do semáforo quando o KPI tiver faixa. |
| **Botão primário** | Fundo `--teal-700`, texto branco, altura 34px, padding 0 16px, canto reto. Hover `--teal-800`. |
| **Botão secundário** | Fundo `--superficie`, borda 1px `--borda-forte`, texto `--texto`. Hover `--teal-50`. |
| **Input / select** | Altura 34px, fundo branco, borda 1px `--borda-forte`, canto reto; foco com borda 2px `--jae-teal` (sem halo/glow). |
| **Tabela** | Cabeçalho `--superficie-alt` fixo no rolar; linhas de 32px; divisor 1px `--borda`; números à direita em Source Code Pro; hover `--teal-50`. |
| **Semáforo** | Quadrado de 10px na cor + texto em maiúsculas 11px/600. Em tabela: célula com fundo `-bg` e texto na cor. |
| **Badge / tag** | Retangular, borda 1px, 11px, sem fundo saturado. |
| **Alerta** | Borda esquerda de 3px na cor do status, fundo `-bg`, ícone Carbon + texto. |
| **Modal** | Canto reto, largura máx. 640px, cabeçalho com borda inferior, ações à direita no rodapé. |
| **Gráficos** | Barras sem arredondamento (`borderRadius: 0`); linhas de 2px sem preenchimento de área; grade horizontal 1px `--borda`, sem grade vertical; legenda em cima à esquerda; fonte 11px. Nada de 3D, pizza com mais de 5 fatias ou rosca decorativa. |

---

## 7. Layout

- Grade de **8px** (espaçamentos: 4, 8, 12, 16, 24, 32).
- Largura útil máx. 1440px; dashboards usam a largura toda em telas grandes.
- **Densidade alta:** é ferramenta de trabalho diário; prefira mostrar mais dados por tela a deixar muito espaço vazio.
- Filtros numa faixa fixa logo abaixo da barra superior, sempre visíveis, fundo `--superficie`.
- **Reentrega e cancelamento com cor em toda tabela** (decisão de 24/11/2026): número de reentregas no marrom (`--amarelo`) e de cancelamentos no vermelho (`--vermelho`), e de realizados/entregues no verde (`--verde`), em negrito, sempre que maior que zero. O componente de tabela aplica sozinho pelas colunas que começam com "Reent", "Cancel", "Realiz" e "Entreg"; tabelas próprias (Ao vivo, detalhe da rota) usam `data-tom`.
- **Blocos lado a lado têm sempre a mesma altura** (decisão de 24/11/2026): numa linha com dois quadros, o mais baixo estica até a altura do vizinho, com o fundo e a borda do quadro acompanhando. Vale para todas as abas e para o PDF em paisagem. Implementado em `.g2` e `.colunas` (dashboard.module.css): nenhum quadro novo deve quebrar isso.
- Responsivo: abaixo de 768px os KPIs viram 2 colunas e as tabelas ganham rolagem horizontal dentro do painel (a página nunca rola na horizontal).

---

## 8. Relatórios exportados

- **PDF:** A4 paisagem; cabeçalho com logo + título + período + data de geração, separado por linha de 2px `--jae-teal`; rodapé com "Página X de Y". Mesmas cores e fontes da interface.
- **Excel:** primeira linha congelada, cabeçalho `--teal-900` com texto branco, números com formato `#.##0` e `0,0%`, semáforo como preenchimento da célula com os tons `-bg`. Uma aba por seção (Resumo, Rotas, Equipe, Devoluções, Registros).

---

## 9. Checklist de revisão de tela

- [ ] Algum `border-radius` diferente de 0?
- [ ] Algum emoji em qualquer texto?
- [ ] Gradiente (fora da logo), sombra decorativa ou blur?
- [ ] Hex solto no código em vez de token?
- [ ] Teal ou lima puros usados como cor de texto?
- [ ] Semáforo depende só da cor?
- [ ] Ícone fora do Carbon?
- [ ] Fonte diferente de Source Sans 3 / Source Code Pro?
