# Corte das 22h (planilha Google → banco)

Todo dia às 22h (horário de Brasília) o GitHub roda `npm run corte-google`, que lê a aba do dia (`DD-MM-AAAA`) da planilha Google "ENTREGAS" e grava no banco pela **mesma importação do upload**: só o que mudou, com antes/depois no histórico de importações.

- Arquivo do agendamento: `.github/workflows/corte-22h.yml`.
- Não depende do site estar no ar (roda nos servidores do GitHub, no plano gratuito do repositório privado).
- O GitHub pode atrasar o início em alguns minutos nos horários de pico.
- Dia sem aba (fim de semana, feriado): o corte só registra "nada a gravar".
- O log do GitHub mostra só datas, IDs de carga, rotas e números; nomes de pessoas não são impressos.

## Prioridade entre as fontes (decisão de 18/11/2026)

A planilha Google é a **mesma** planilha "diária" que antes chegava baixada (`ENTREGAS - 22.09-16.11.xlsx`), só que em tempo real. Ela e o **dashboard Excel** têm a **mesma prioridade**:

- operações das duas fontes entram (nada é apagado);
- num mesmo campo com valores diferentes, vale a **importação mais recente**, e a mudança fica registrada com antes/depois;
- campo vazio nunca apaga um valor já gravado.

Fluxo normal: 22h a planilha Google grava o dia; de manhã o dashboard Excel é importado e grava só o que tiver de diferente ou a mais (placa, recebido por, base de devoluções).

Conferência em 18/11/2026: de 22/09 a 17/11 (39 dias), planilha Google e banco **não têm nenhuma diferença**.

## Configurar (uma vez, uns 5 minutos)

Os valores ficam guardados criptografados no GitHub e só o agendamento consegue lê-los. **Não cole esses valores no chat.**

1. Abra **github.com/igortoste/jae_dados** → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
2. Crie estes 4 segredos (nome exatamente como abaixo; o valor vem dos seus arquivos locais):

| Nome do segredo | Valor |
|---|---|
| `SUPABASE_URL` | o valor de `NEXT_PUBLIC_SUPABASE_URL` no `.env.local` |
| `SUPABASE_SECRET_KEY` | o valor de `SUPABASE_SECRET_KEY` no `.env.local` |
| `GOOGLE_PLANILHA_DIARIA_ID` | o valor de `GOOGLE_PLANILHA_DIARIA_ID` no `.env.local` |
| `GOOGLE_CREDENCIAIS_JSON` | o **conteúdo inteiro** do arquivo `credenciais-google.json` (abra no Bloco de Notas, Ctrl+A, Ctrl+C) |

3. **Teste**: aba **Actions** → **Corte das 22h** → **Run workflow** → em "Dia a gravar" coloque `2026-11-17` → **Run workflow**. Em 1 a 2 minutos deve terminar verde com "0 nova(s), 0 alterada(s)" (o dia 17 já está igual no banco).
4. Pronto: a partir daí roda sozinho às 22h. Avise o Claude: **"corte configurado"**.

## Rodar à mão (no seu computador)

```
npm run corte-google                         # hoje
npm run corte-google -- --data 2026-11-18    # um dia
npm run corte-google -- --de 2026-11-01 --ate 2026-11-18 --previa   # só mostra o que mudaria
```
