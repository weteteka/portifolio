# API Pública de Formações (Cursos e Inscrições)

Guia de integração para consumir os endpoints públicos de **Formações** a partir de uma aplicação front-end externa.

---

## Base URL e Segurança

- **Base URL local:** `http://localhost:3000`
- **Base URL produção:** `https://seu-dominio.com`

### Headers e Autenticação (API Key opcional)

Se a variável de ambiente `PUBLIC_COURSES_API_KEY` estiver configurada no servidor, todas as requisições devem incluir a chave em **um** dos headers abaixo:

```http
x-api-key: SUA_CHAVE_PUBLICA
```
ou:
```http
Authorization: Bearer SUA_CHAVE_PUBLICA
```

> Se `PUBLIC_COURSES_API_KEY` não estiver definida no `.env`, os endpoints públicos aceitam requisições sem chave.

### CORS e Rate Limiting

- **CORS:** controlado por `COURSES_ALLOWED_ORIGINS` no `.env` (ex: `http://localhost:3000,https://meuapp.com`). Métodos permitidos: `GET, POST, OPTIONS`.
- **Rate Limit (por IP / minuto):**
  - `GET /api/public/courses` e `GET /api/public/courses/[id]`: **60 req/min**
  - `POST` de inscrição: **10 req/min**

---

## 1. Listar Formações

Retorna apenas cursos com `published: true`.

```http
GET /api/public/courses
```

### Query Params (opcional)

| Parâmetro | Valores aceitos | Descrição |
| --- | --- | --- |
| `level` | `BASIC_INTERMEDIATE` \| `ADVANCED` | Filtra os cursos por nível |

### Exemplo de Resposta (`200 OK`)

```json
{
  "courses": [
    {
      "id": "uuid-do-curso",
      "slug": "full-stack-com-nextjs",
      "name": "Full Stack com Next.js",
      "description": "Aprenda Next.js, TypeScript e Prisma na prática.",
      "level": "BASIC_INTERMEDIATE",
      "levelLabel": "Nível Básico ao Intermediário",
      "technologies": ["Next.js", "TypeScript", "Prisma"],
      "pricingType": "PAID",
      "price": 150,
      "discount": 20,
      "finalPrice": 120,
      "location": "Zoom / Google Meet",
      "modality": "Online",
      "schedule": "Seg, Qua • 19:00 - 21:00",
      "classDays": ["Seg", "Qua"],
      "classStartTime": "19:00",
      "classEndTime": "21:00",
      "startDate": "2026-05-10T00:00:00.000Z",
      "endDate": "2026-07-15T00:00:00.000Z",
      "duration": "40h (2h/dia • 20 dias)",
      "totalHours": 40,
      "hoursPerDay": 2,
      "calculatedDays": 20,
      "maxStudents": 30,
      "spotsRemaining": 24,
      "imageUrl": "/default-project.svg",
      "createdAt": "2026-04-01T12:00:00.000Z"
    }
  ],
  "grouped": {
    "BASIC_INTERMEDIATE": [],
    "ADVANCED": []
  },
  "paymentMethods": [
    {
      "id": "uuid-metodo",
      "type": "EXPRESS",
      "label": "Express",
      "phone": "923 456 789",
      "iban": null,
      "holderName": null
    },
    {
      "id": "uuid-metodo-2",
      "type": "IBAN",
      "label": "IBAN",
      "phone": null,
      "iban": "0040 0000 1234 5678 9012 3",
      "holderName": "Nome do Titular"
    }
  ]
}
```

---

## 1.1 Listar Coordenadas / Métodos de Pagamento

Retorna apenas os métodos de pagamento ativos (`EXPRESS`, `UNITEL_MONEY`, `IBAN`).

```http
GET /api/public/payment-methods
```

### Exemplo de Resposta (`200 OK`)

```json
{
  "paymentMethods": [
    {
      "id": "uuid-metodo",
      "type": "EXPRESS",
      "label": "Express",
      "phone": "923 456 789",
      "iban": null,
      "holderName": null
    }
  ]
}
```

---

## 2. Buscar Formação por ID ou Slug

Retorna os detalhes públicos de um curso publicado usando `id` (UUID) ou `slug`.

```http
GET /api/public/courses/{idOuSlug}
```

### Exemplo de Resposta (`200 OK`)

```json
{
  "course": {
    "id": "uuid-do-curso",
    "slug": "full-stack-com-nextjs",
    "name": "Full Stack com Next.js",
    "description": "Aprenda Next.js, TypeScript e Prisma na prática.",
    "level": "BASIC_INTERMEDIATE",
    "levelLabel": "Nível Básico ao Intermediário",
    "technologies": ["Next.js", "TypeScript", "Prisma"],
    "pricingType": "FREE",
    "price": 0,
    "discount": 0,
    "finalPrice": 0,
    "location": "Zoom",
    "modality": "Online",
    "schedule": "Seg, Qua • 19:00 - 21:00",
    "classDays": ["Seg", "Qua"],
    "classStartTime": "19:00",
    "classEndTime": "21:00",
    "startDate": null,
    "endDate": null,
    "duration": "40h (2h/dia • 20 dias)",
    "totalHours": 40,
    "hoursPerDay": 2,
    "calculatedDays": 20,
    "maxStudents": null,
    "spotsRemaining": null,
    "imageUrl": "/default-project.svg",
    "createdAt": "2026-04-01T12:00:00.000Z"
  }
}
```

- **Erro `404`:** `{ "error": "Formação não encontrada." }`

---

## 3. Realizar Inscrição em uma Formação

Você pode usar qualquer uma das duas rotas equivalentes:

- **Opção A (ID ou Slug na URL):**
  ```http
  POST /api/public/courses/{idOuSlug}/enroll
  ```
- **Opção B (`courseId` no corpo):**
  ```http
  POST /api/public/enrollments
  ```

### Body (`application/json`)

| Campo | Tipo | Obrigatório | Descrição |
| --- | --- | --- | --- |
| `courseId` | `string` | Apenas na Opção B | `id` ou `slug` do curso |
| `studentName` | `string` | Sim | Nome completo (2 a 120 caracteres) |
| `studentEmail` | `string` | Sim | E-mail válido do aluno |
| `studentPhone` | `string` | Não | Telefone / WhatsApp (máx. 40 caracteres) |
| `notes` | `string` | Não | Observação ou motivação (máx. 1000 caracteres) |
| `proofUrl` | `string` | Não | URL http(s) ou Data URL base64 do comprovativo. Prefira `multipart` abaixo. |
| `company` | `string` | Não (honeypot) | **Não exibir ao usuário.** Deixe vazio; bots que preenchem são ignorados |

### Body (`multipart/form-data`) — recomendado para comprovativo

Envie os mesmos campos do JSON e um único ficheiro (PNG, JPG, WEBP ou PDF, máx. 4 MB). O nome do campo do ficheiro não altera o armazenamento do comprovativo.

```ts
const form = new FormData();
form.append("studentName", dados.studentName);
form.append("studentEmail", dados.studentEmail);
if (dados.studentPhone) form.append("studentPhone", dados.studentPhone);
if (dados.notes) form.append("notes", dados.notes);
if (ficheiro) form.append("proof", ficheiro);

const res = await fetch(
  `${API_BASE}/api/public/courses/${encodeURIComponent(idOuSlug)}/enroll`,
  {
    method: "POST",
    headers: API_KEY ? { "x-api-key": API_KEY } : undefined,
    body: form,
  }
);
```

> Não defina `Content-Type` manualmente no `fetch` com `FormData` — o browser precisa de incluir o `boundary`. Não use `JSON.stringify` com um `File`; o ficheiro seria descartado.

### Exemplo de Resposta (`201 Created`)

```json
{
  "success": true,
  "message": "Inscrição realizada com sucesso! Aguarde a aprovação.",
  "enrollment": {
    "id": "uuid-da-inscricao",
    "courseId": "uuid-do-curso",
    "status": "PENDING",
    "createdAt": "2026-04-02T14:30:00.000Z",
    "hasProof": true
  }
}
```

### Possíveis Erros

| Status | Motivo |
| --- | --- |
| `400` | Dados inválidos (nome curto, e-mail inválido, etc.) |
| `401` | `x-api-key` ausente ou inválida (quando configurada) |
| `404` | Formação não encontrada ou não publicada |
| `409` | E-mail já inscrito neste curso ou vagas esgotadas |
| `429` | Limite de requisições excedido |

---

## Exemplo Prático em TypeScript / Fetch (Front-end)

```ts
const API_BASE = process.env.NEXT_PUBLIC_COURSES_API_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_COURSES_API_KEY; // opcional

function buildHeaders(extra?: HeadersInit): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(API_KEY ? { "x-api-key": API_KEY } : {}),
    ...extra,
  };
}

export async function listarFormacoes(level?: "BASIC_INTERMEDIATE" | "ADVANCED") {
  const url = new URL(`${API_BASE}/api/public/courses`);
  if (level) url.searchParams.set("level", level);

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: buildHeaders(),
    cache: "no-store",
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Erro ao carregar formações.");
  }

  return res.json();
}

export async function buscarFormacao(idOuSlug: string) {
  const res = await fetch(`${API_BASE}/api/public/courses/${encodeURIComponent(idOuSlug)}`, {
    method: "GET",
    headers: buildHeaders(),
    cache: "no-store",
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Formação não encontrada.");
  }

  return res.json();
}

export async function inscreverNaFormacao(
  idOuSlug: string,
  dados: {
    studentName: string;
    studentEmail: string;
    studentPhone?: string;
    notes?: string;
    proofFile?: File;
  }
) {
  const form = new FormData();
  form.append("studentName", dados.studentName);
  form.append("studentEmail", dados.studentEmail);
  if (dados.studentPhone) form.append("studentPhone", dados.studentPhone);
  if (dados.notes) form.append("notes", dados.notes);
  if (dados.proofFile) form.append("proof", dados.proofFile);

  const res = await fetch(
    `${API_BASE}/api/public/courses/${encodeURIComponent(idOuSlug)}/enroll`,
    {
      method: "POST",
      headers: API_KEY ? { "x-api-key": API_KEY } : undefined,
      body: form,
    }
  );

  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(result.error || "Não foi possível concluir a inscrição.");
  }

  return result;
}
```

> Na resposta de `POST /api/public/courses/{id}/enroll` (e `POST /api/public/enrollments`), o back-end retorna também `whatsappUrl` (`https://wa.me/2449xxxxxxxx?text=...`) e `trackingUrl` (`{COURSES_FRONTEND_URL}/acompanhar/{enrollmentId}`), pronto para ser usado diretamente no front-end:
> ```tsx
> {result.whatsappUrl && (
>   <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer">
>     Confirmar no WhatsApp
>   </a>
> )}
> ```

---

## 4. Consultar Estado da Inscrição

Permite consultar uma inscrição pelo `id` (usado na página `/acompanhar/{id}` do front-end):

```http
GET /api/public/enrollments/{id}
```

Retorna `{ enrollment, course }` com `status` (`PENDING` | `APPROVED` | `REJECTED`), `reviewMessage`, `reviewedAt`, `proofUrl` e os dados da formação.
