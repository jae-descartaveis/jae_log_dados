# Colocando o sistema no ar (Vercel)

O site sai do seu computador e passa a ter um endereço na internet (ex.: `jae-dados.vercel.app`), com o mesmo login de hoje. O banco continua no Supabase. Leva uns 20 minutos.

> O código já está pronto para a Vercel: o PDF usa o Chromium próprio da Vercel (`@sparticuz/chromium`) e a planilha Google lê a credencial das variáveis de ambiente. O corte das 22h e o robô do Fusion rodam no GitHub (não dependem da Vercel).

## 1. Criar a conta e importar o projeto

1. Acesse **vercel.com** → **Sign Up** → **Continue with GitHub** (use a conta que tem o repositório `jae_dados`). Plano **Hobby** (gratuito).
2. **Add New → Project** → em "Import Git Repository", escolha **jae_dados** → **Import**.
   - Se o repositório não aparecer: "Adjust GitHub App Permissions" e libere o acesso a ele.
3. Antes de clicar em Deploy, abra **Environment Variables** (passo 2).

## 2. Variáveis de ambiente

Copie os valores do seu `.env.local` (e do `credenciais-google.json`). **Não cole esses valores no chat.**

| Nome | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | igual ao `.env.local` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | igual ao `.env.local` |
| `SUPABASE_SECRET_KEY` | igual ao `.env.local` |
| `GOOGLE_PLANILHA_DIARIA_ID` | igual ao `.env.local` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | o `client_email` de dentro do `credenciais-google.json` |
| `GOOGLE_PRIVATE_KEY` | o `private_key` de dentro do `credenciais-google.json`, **inteiro**, de `-----BEGIN PRIVATE KEY-----` até `-----END PRIVATE KEY-----\n` (com os `\n`, como está no arquivo) |

Não crie `AO_VIVO_ARQUIVO_TESTE` nem `NAVEGADOR_PDF` (são só do computador).

Depois: **Deploy**. Em 2 a 4 minutos sai o endereço.

## 3. Região (deixa o site mais rápido)

**Project → Settings → Functions → Function Region**: a mesma região do Supabase. O nosso Supabase está no **leste dos EUA**, então a Vercel fica em **Washington, D.C., USA (iad1)**, que já é o padrão: normalmente não precisa mexer. Se mudar algo: **Deployments → ⋯ → Redeploy**.

O Supabase não muda de região sem criar outro projeto e migrar tudo (banco, usuários, chaves). Não vale a pena agora: site e banco no mesmo lugar é o que mais importa para a velocidade; a distância Brasil–EUA soma cerca de 0,1 s por página. Só migrar se a empresa exigir os dados no Brasil.

## 4. Supabase: avisar o endereço novo

No Supabase: **Authentication → URL Configuration**:
- **Site URL**: o endereço da Vercel (ex.: `https://jae-dados.vercel.app`).
- **Redirect URLs**: adicione `https://jae-dados.vercel.app/**` e mantenha `http://localhost:3000/**` (para continuar usando no computador).

## 5. Conferir

1. Abra o endereço, entre com seu usuário.
2. Dashboard, Comparativo e Ao vivo devem abrir com os mesmos dados.
3. Gere um PDF pequeno (Gerar PDF → 1 bloco) para confirmar o Chromium da Vercel.
4. Avise o Claude: **"Vercel no ar"** (sem colar o endereço se não quiser; o endereço não é segredo, mas o login protege tudo).

## Observações

- **Deploy automático desligado desde 25/11/2026** (`vercel.json` com `git.deploymentEnabled: false`): o `git push` não publica nada enquanto o Agendamento estiver na primeira versão. Para voltar a publicar a cada envio, remova o `vercel.json`.
- Planilhas pela tela **Importar**: limite de 4,5 MB por arquivo na Vercel (a planilha do dia tem ~0,2 MB). Cargas históricas grandes continuam pelo terminal (`npm run importar`).
- O cadastro aberto no Supabase (item 20) fica mais importante com o site na internet: desligue "Allow new users to sign up" antes de divulgar o endereço.
