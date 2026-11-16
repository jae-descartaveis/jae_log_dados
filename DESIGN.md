# DESIGN — JAE Dados

Guia visual obrigatório para todas as telas, relatórios exportados (PDF/Excel) e componentes.

**Objetivo:** parecer um **sistema operacional de empresa de logística**, sóbrio, denso e confiável. **Não** pode ter a "cara de IA" genérica: cards arredondados flutuando, gradientes, emojis, roxo e brilho.

> **Status das cores:** provisórias. Foram tiradas do dashboard HTML de referência (azul-marinho + azul institucional) até recebermos a **logo oficial**. Quando a logo chegar, os tons exatos são extraídos dela e só a seção 2 muda; todo o resto continua valendo.

---

## 1. Regras inegociáveis

| # | Regra |
|---|---|
| 1 | **Zero cantos arredondados.** `border-radius: 0` em tudo: botões, inputs, cards, tabelas, modais, tooltips, badges, barras de gráfico, imagens, indicadores. Sem exceções. |
| 2 | **Zero emojis.** Nem em títulos, abas, alertas, botões, toasts ou relatórios. Ícones só da biblioteca definida (§5). |
| 3 | **Sem gradientes, glassmorphism, blur ou brilho.** Cores chapadas. |
| 4 | **Sem sombras decorativas.** Separação por **bordas de 1px**. Sombra só em elementos que flutuam sobre a página (modal, dropdown), e discreta: `0 2px 8px rgb(0 0 0 / .12)`. |
| 5 | **Sem roxo, violeta, rosa ou ciano neon.** Esses tons são a assinatura visual de produto de IA. |
| 6 | **Sem ilustrações, mascotes, "hero" ou texto de marketing.** A tela abre direto nos dados. |
| 7 | **Sem animações chamativas.** Transições de no máximo 120ms, só em hover/foco. Nada de contadores girando, confete ou skeletons pulsando em loop. |
| 8 | **Cor nunca é a única informação.** Todo semáforo tem também o texto (VERDE / AMARELO / VERMELHO) ou o percentual. |
| 9 | **Textos sóbrios.** Sem exclamações nem "Ops!" ou "Tudo certo! 🎉". Use, por exemplo: "Importação concluída: 31 operações, 0 rejeitadas." |

---

## 2. Cores

Tokens CSS definidos em `:root`. **Nunca usar hex solto no código:** sempre `var(--token)`.

### 2.1 Marca (provisório, até a logo)

| Token | Hex | Uso |
|---|---|---|
| `--jae-marinho` | `#1B2A48` | Barra superior, cabeçalho de relatórios, títulos fortes |
| `--jae-azul` | `#155098` | Ação primária, links, aba ativa, série principal dos gráficos |
| `--jae-azul-escuro` | `#0F3D75` | Hover/pressionado da ação primária |
| `--jae-azul-claro` | `#E6EEF8` | Linha selecionada, fundo de filtro ativo |

### 2.2 Neutros

| Token | Hex | Uso |
|---|---|---|
| `--fundo` | `#F3F5F8` | Fundo da página |
| `--superficie` | `#FFFFFF` | Painéis, tabelas |
| `--superficie-alt` | `#F8F9FB` | Cabeçalho de tabela, linhas zebradas |
| `--borda` | `#D3D9E2` | Bordas e divisores (1px) |
| `--borda-forte` | `#AEB8C6` | Borda de input, separador de seção |
| `--texto` | `#16233A` | Texto principal |
| `--texto-sec` | `#55657A` | Rótulos, legendas, texto auxiliar |
| `--texto-desab` | `#98A3B3` | Desabilitado |

### 2.3 Semáforo (régua do Excel: ≥98% / 95–97,99% / <95%)

| Token | Hex | Fundo (`-bg`) | Uso |
|---|---|---|---|
| `--verde` | `#0A6B50` | `#E3F2EC` | ≥ 98% |
| `--amarelo` | `#A86A00` | `#FBF0DA` | 95% – 97,99% |
| `--vermelho` | `#A82626` | `#F8E3E3` | < 95% |

Os mesmos três tons servem para status de sistema (sucesso, aviso, erro). Não criar outros verdes/vermelhos.

### 2.4 Gráficos

Séries categóricas, nesta ordem: `--jae-azul` `#155098` · `--jae-marinho` `#1B2A48` · `#6B8BB8` (aço) · `#8C96A3` (cinza) · `#3E7C8C` (petróleo).
"Pedidos × Realizadas": pedidos em `#6B8BB8`, realizadas em `--jae-azul`.
Cores do semáforo **só** quando o dado é de semáforo.

---

## 3. Logo

- **Pendente:** arquivo oficial da logo (preferência SVG; senão PNG ≥ 512px com fundo transparente), em versão normal e versão para fundo escuro, se existir.
- Local no projeto: `public/marca/logo.svg` e `public/marca/logo-negativa.svg`.
- Uso: na barra superior (fundo `--jae-marinho`, logo negativa, altura 28px), na tela de login (versão normal, 48px de altura) e no cabeçalho de PDF/Excel.
- Margem livre mínima ao redor = altura da letra "J" da logo.
- **Proibido:** recriar, redesenhar ou "estilizar" a logo; aplicar sombra, gradiente ou contorno; distorcer proporção. Até o arquivo chegar, usar só o texto **JAE DESCARTÁVEIS** na fonte do sistema, em peso 600, sem caixa decorativa.

---

## 4. Tipografia

| Uso | Fonte | Observação |
|---|---|---|
| Interface e relatórios | **IBM Plex Sans** (400, 500, 600) | Desenho técnico e corporativo; fica longe do visual Inter/SF que domina os produtos de IA. |
| Números em tabelas, placas, NF, IDs | **IBM Plex Mono** (400, 500) | Dígitos de largura fixa: colunas alinham e placas ficam legíveis. |

- Servidas localmente via `next/font` (sem depender de CDN em produção).
- KPIs usam Plex Sans com `font-variant-numeric: tabular-nums`.
- **Escala (px):** 11 rótulo · 12 tabela · 13 corpo · 15 subtítulo · 18 título de seção · 28 valor de KPI. Nada acima de 28px.
- Rótulos de seção e cabeçalhos de tabela em **MAIÚSCULAS**, 11px, peso 600, `letter-spacing: .04em`, cor `--texto-sec`.
- Sem itálico decorativo. Negrito (600) só para valores e títulos.

---

## 5. Ícones

- Biblioteca única: **IBM Carbon Icons** (`@carbon/icons-react`). Traço técnico e reto, combina com o Plex.
- Tamanhos: 16px (padrão, tabelas e botões) e 20px (barra superior). Cor herdada do texto (`currentColor`).
- Ícone sempre acompanhado de texto, exceto em botões de ação repetitiva em tabela (com `aria-label` e tooltip).
- **Proibido:** emojis, ícones coloridos/ilustrados, misturar bibliotecas, ícones "mágicos" (varinha, estrelinhas, raio) e Lucide/Heroicons (identidade padrão de produto gerado por IA).

Mapeamento base:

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
| **Barra superior** | Altura 48px, fundo `--jae-marinho`, logo à esquerda, usuário + sair à direita. Sem sombra; borda inferior 1px `#000` a 20%. |
| **Abas** | Texto 13px/500; ativa com sublinhado de 2px `--jae-azul` e texto `--texto`; inativas em `--texto-sec`. Sem fundo, sem "pílula". |
| **Painel / card** | Fundo `--superficie`, borda 1px `--borda`, **canto reto**, padding 16px. Título do painel no padrão de rótulo (§4). |
| **KPI** | Faixa horizontal de células separadas por bordas de 1px (não cards soltos com espaço entre si). Rótulo em cima, valor 28px, linha de contexto 11px. Barra de 3px à esquerda **só** se o KPI tiver semáforo. |
| **Botão primário** | Fundo `--jae-azul`, texto branco, altura 32px, padding 0 14px, canto reto. Hover `--jae-azul-escuro`. |
| **Botão secundário** | Fundo transparente, borda 1px `--borda-forte`, texto `--texto`. |
| **Input / select** | Altura 32px, borda 1px `--borda-forte`, canto reto; foco com borda 2px `--jae-azul` (sem halo/glow). |
| **Tabela** | Cabeçalho `--superficie-alt` fixo no rolar; linhas de 32px; divisor 1px `--borda`; números alinhados à direita em Plex Mono; hover `--jae-azul-claro`. Zebra opcional em tabelas com mais de 20 linhas. |
| **Semáforo** | Quadrado de 10px na cor + texto em maiúsculas 11px/600. Em tabela: célula com fundo `-bg` e texto na cor. |
| **Badge / tag** | Retangular, borda 1px, 11px, sem fundo saturado. |
| **Alerta** | Faixa com borda esquerda de 3px na cor do status, fundo `-bg`, ícone Carbon + texto. |
| **Modal** | Canto reto, largura máx. 640px, cabeçalho com borda inferior, ações à direita no rodapé. |
| **Gráficos** | Barras sem arredondamento (`borderRadius: 0`); linhas de 2px sem preenchimento de área; grade horizontal 1px `--borda`, sem grade vertical; legenda em cima à esquerda; fonte Plex 11px. Nada de 3D, pizza com mais de 5 fatias ou rosca decorativa. |

---

## 7. Layout

- Grade de **8px** (espaçamentos: 4, 8, 12, 16, 24, 32).
- Largura útil máx. 1440px; dashboards usam a largura toda em telas grandes.
- **Densidade alta:** é ferramenta de trabalho diário; prefira mostrar mais dados por tela a "respirar" com muito espaço vazio.
- Filtros numa faixa fixa logo abaixo da barra superior, sempre visíveis.
- Responsivo: abaixo de 768px os KPIs viram 2 colunas e as tabelas ganham rolagem horizontal dentro do painel (a página nunca rola na horizontal).

---

## 8. Relatórios exportados

- **PDF:** A4 paisagem, cabeçalho com logo + título + período + data de geração, rodapé com "Página X de Y". Mesmas cores e fontes da interface.
- **Excel:** primeira linha congelada, cabeçalho `--jae-marinho` com texto branco, números com formato `#.##0` e `0,0%`, semáforo como preenchimento da célula com os tons `-bg`. Uma aba por seção (Resumo, Rotas, Equipe, Devoluções, Registros).

---

## 9. Checklist de revisão de tela

- [ ] Algum `border-radius` diferente de 0?
- [ ] Algum emoji em qualquer texto?
- [ ] Gradiente, sombra decorativa ou blur?
- [ ] Hex solto no código em vez de token?
- [ ] Semáforo depende só da cor?
- [ ] Ícone fora do Carbon?
- [ ] Fonte diferente de Plex Sans/Mono?
