import { NextResponse } from "next/server";
import { logoutUser } from "@/lib/auth";
import { limitByClientIp } from "@/lib/rate-limit";
import { rejectCrossOriginMutation } from "@/lib/security";

export async function POST(request: Request) {
  const crossOrigin = rejectCrossOriginMutation(request);
  if (crossOrigin) return crossOrigin;

  const rateLimited = await limitByClientIp(
    request,
    "admin-logout",
    30,
    60_000
  );
  if (rateLimited) return rateLimited;

  try {
    await logoutUser();
    return NextResponse.json({ success: true, message: "Sessão encerrada com sucesso." });
  } catch (error) {
    console.error("Logout error:", error);
    return NextResponse.json(
      { error: "Erro ao encerrar sessão." },
      { status: 500 }
    );
  }
}
