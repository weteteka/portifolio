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

### Body

| Campo | Tipo | Obrigatório | Descrição |
| --- | --- | --- | --- |
| `courseId` | `string` | Apenas na Opção B | `id` ou `slug` do curso |
| `studentName` | `string` | Sim | Nome completo (2 a 120 caracteres) |
| `studentEmail` | `string` | Sim | E-mail válido do aluno |
| `studentPhone` | `string` | Não | Telefone / WhatsApp (máx. 40 caracteres) |
| `notes` | `string` | Não | Observação ou motivação (máx. 1000 caracteres) |
| `acceptedTerms` | `boolean` | Sim | Confirmação de aceitação dos termos |
| `humanVerified` | `boolean` | Sim | Confirmação da verificação anti-robô |
| `company` | `string` | Não (honeypot) | **Não exibir ao usuário.** Deixe vazio; bots que preenchem são ignorados |
| `payment` | `string` (JSON) | Para formações pagas | Em `multipart/form-data`, contém parcela, canal e método |
| `proofUrl` | `string` | Pagamento na plataforma | URL `secure_url` do comprovativo enviado diretamente ao Cloudinary |

O ficheiro nunca é enviado ao servidor da API. Para pagamentos na plataforma:

1. Peça uma assinatura ao endpoint `POST /api/public/proofs/signature`, enviando o MIME type do ficheiro.
2. Envie o ficheiro diretamente para o endpoint de upload do Cloudinary indicado pela assinatura.
3. Envie a `secure_url` devolvida pelo Cloudinary como `proofUrl` na inscrição.

O endpoint de assinatura limita o upload à pasta `enrollments/receipts`, a um nome aleatório e a formatos permitidos. O cliente deve usar a pasta retornada na assinatura e limitar o ficheiro a 4 MB antes do upload. PDFs usam o tipo de recurso `raw`; imagens usam `image`. O servidor valida que `proofUrl` pertence ao Cloudinary configurado e a uma pasta de comprovativos antes de guardar a URL na base de dados. URLs existentes em `portfolio/proofs` continuam aceites.

Para inscrições sem comprovativo, use `application/json`. Se usar `multipart/form-data` para incluir `payment`, envie `proofUrl` como texto e **não** inclua o ficheiro.

### Obter assinatura para upload direto

```http
POST /api/public/proofs/signature
Content-Type: application/json
```

```json
{ "mimeType": "application/pdf" }
```

O endpoint aceita `application/pdf`, `image/png`, `image/jpeg`, `image/jpg`, `image/webp` e `image/gif`. A resposta contém `cloudName`, `apiKey`, `timestamp`, `folder`, `publicId`, `overwrite`, `allowedFormats`, `resourceType`, `signature` e `maxFileSize`. `apiKey` é a chave pública do Cloudinary; o segredo nunca é enviado ao navegador.

Envie um `Idempotency-Key` único por inscrição (por exemplo, `crypto.randomUUID()`) e reutilize-o apenas ao repetir exatamente o mesmo pedido. Não reutilize uma chave fixa entre inscrições diferentes. O servidor também usa a combinação formação/e-mail como proteção adicional quando o header não é enviado.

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
| `409` | E-mail já inscrito, vagas esgotadas, chave reutilizada com dados diferentes ou pedido ainda em processamento |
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

async function uploadComprovativo(file: File): Promise<string> {
  if (file.size === 0 || file.size > 4 * 1024 * 1024) {
    throw new Error("O comprovativo deve ter entre 1 byte e 4 MB.");
  }

  const signatureResponse = await fetch(
    `${API_BASE}/api/public/proofs/signature`,
    {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify({ mimeType: file.type }),
      cache: "no-store",
    }
  );
  const signature = await signatureResponse.json();
  if (!signatureResponse.ok) {
    throw new Error(signature.error || "Não foi possível iniciar o upload.");
  }

  const uploadData = new FormData();
  uploadData.set("file", file);
  uploadData.set("api_key", signature.apiKey);
  uploadData.set("timestamp", String(signature.timestamp));
  uploadData.set("folder", signature.folder);
  uploadData.set("public_id", signature.publicId);
  uploadData.set("overwrite", String(signature.overwrite));
  uploadData.set("allowed_formats", signature.allowedFormats);
  uploadData.set("signature", signature.signature);

  const uploadResponse = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/${signature.resourceType}/upload`,
    { method: "POST", body: uploadData }
  );
  const uploaded = await uploadResponse.json();
  if (!uploadResponse.ok || typeof uploaded.secure_url !== "string") {
    throw new Error(uploaded.error?.message || "Falha no upload para o Cloudinary.");
  }

  return uploaded.secure_url;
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
    acceptedTerms: boolean;
    payment?: {
      installments: 1 | 2;
      channel: "PLATFORM" | "IN_PERSON";
      method?: "EXPRESS" | "UNITEL_MONEY" | "IBAN";
    };
    receiptFile?: File;
  },
  idempotencyKey: string
) {
  const proofUrl = dados.receiptFile
    ? await uploadComprovativo(dados.receiptFile)
    : null;
  const formData = new FormData();
  formData.set("studentName", dados.studentName);
  formData.set("studentEmail", dados.studentEmail);
  formData.set("studentPhone", dados.studentPhone ?? "");
  formData.set("notes", dados.notes ?? "");
  formData.set("acceptedTerms", String(dados.acceptedTerms));
  formData.set("humanVerified", "true");
  if (dados.payment) formData.set("payment", JSON.stringify(dados.payment));
  if (proofUrl) formData.set("proofUrl", proofUrl);

  const res = await fetch(
    `${API_BASE}/api/public/courses/${encodeURIComponent(idOuSlug)}/enroll`,
    {
      method: "POST",
      headers: {
        ...(API_KEY ? { "x-api-key": API_KEY } : {}),
        "Idempotency-Key": idempotencyKey,
      },
      body: formData,
    }
  );

  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(result.error || "Não foi possível concluir a inscrição.");
  }

  return result;
}
```
