import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("portfolio_admin_token")?.value;

  const isAuthPage =
    pathname === "/admin/login" ||
    pathname === "/admin/register" ||
    pathname === "/admin/setup";
  const isAdminDashboard =
    !isAuthPage &&
    (pathname === "/admin" || pathname.startsWith("/admin/"));

  // If trying to access admin dashboard without token, redirect to login
  // (server-side pages will redirect to setup when no user exists)
  if (isAdminDashboard && !token) {
    const loginUrl = new URL("/admin/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/admin"],
};
