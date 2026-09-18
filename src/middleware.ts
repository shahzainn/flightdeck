import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";

/**
 * Runs the edge-safe half of the auth config so unauthenticated requests never
 * reach a page that would query the database.
 */
export default NextAuth(authConfig).auth;

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.svg).*)"],
};
