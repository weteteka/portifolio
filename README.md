This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Banco de dados (PostgreSQL + Prisma)

O projeto persiste os dados do portfólio e os usuários administradores em PostgreSQL através do Prisma.

```bash
cp .env.example .env
npm run db:up        # sobe o container do PostgreSQL na porta 5434
npm run db:migrate   # cria/aplica as migrations
npm run db:seed      # popula dados iniciais (e importa data/*.json, se existirem)
npm run dev
```

Outros comandos úteis: `npm run db:deploy` (aplica migrations), `npm run db:generate` (regera o client), `npm run db:studio` e `npm run db:down`.

> A porta host padrão é **5434** porque a porta 5432 já está ocupada por outro container neste ambiente. Ajuste `POSTGRES_PORT` e `DATABASE_URL` no `.env` se necessário.

## Segurança administrativa

Defina `ADMIN_SESSION_SECRET` como um valor aleatório com pelo menos 32 bytes antes de criar a conta administrativa ou iniciar sessão. Gere um valor com:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Configure o segredo no `.env` local e nas variáveis de ambiente da Vercel. Não use valores de exemplo nem reutilize credenciais publicadas. O `vercel.json` aplica `npm run db:deploy` antes do build de Production; configure `DATABASE_URL` nas variáveis Production e habilite as variáveis de sistema da Vercel. Deploys Preview não aplicam migrations.

Em deployments fora da Vercel, configure `TRUSTED_CLIENT_IP_HEADER` apenas quando um proxy confiável substituir esse header; sem isso, a limitação por IP usa um bucket conservador comum.

## Armazenamento de ficheiros

Configure `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` e `R2_PUBLIC_URL` no `.env` (ou nas variáveis de ambiente da Vercel) para armazenar as imagens do portfólio e os comprovativos no Cloudflare R2. As fotos de perfil ficam em `portfolio/`, as imagens dos projetos em `projects/` e os comprovativos em `enrollments/receipts/`. O bucket deve permitir acesso público de leitura pelo URL configurado. Para upload direto de comprovativos, configure também CORS no bucket permitindo `PUT` e `OPTIONS` a partir da origem do front-end e o header `Content-Type`. Sem R2 configurado, o upload local funciona apenas fora de ambientes serverless.

## Formulário de contato

O formulário da página `/contato` envia mensagens pela API do Brevo. Configure `BREVO_API_KEY`, `BREVO_FROM` (remetente verificado; aceita `Nome <email>`) e, opcionalmente, `BREVO_API_URL` (padrão: `https://api.brevo.com/v3/smtp/email`). A mensagem é entregue ao e-mail cadastrado no perfil do portfólio, com `replyTo` para quem preencheu o formulário. Sem as credenciais, a API retorna `503` e o formulário exibe uma mensagem de indisponibilidade.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
