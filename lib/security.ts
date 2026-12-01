import { NextResponse } from "next/server";

export function rejectCrossOriginMutation(
  request: Request
): NextResponse | null {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json(
      { error: "Requisição cross-origin não autorizada." },
      { status: 403 }
    );
  }

  const origin = request.headers.get("origin");
  if (!origin) return null;

  try {
    if (new URL(origin).origin === new URL(request.url).origin) return null;
  } catch {
    // Invalid Origin values are rejected below.
  }

  return NextResponse.json(
    { error: "Requisição cross-origin não autorizada." },
    { status: 403 }
  );
}
