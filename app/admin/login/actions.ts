"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";

/** Where to go after signing in: only the admin or the Umi app (never another site) */
/**
 * Where to go after signing in: an admin page only. Accepts a path (`?next=`)
 * or the full address Auth.js adds (`?callbackUrl=`), keeping just its path,
 * so it can never lead to another site.
 */
export async function safeNext(next: unknown): Promise<string> {
  let path = next;
  if (typeof next === "string" && /^https?:\/\//i.test(next)) {
    try {
      path = new URL(next).pathname;
    } catch {
      path = null;
    }
  }
  return typeof path === "string" && /^\/admin(\/[\w/-]*)?$/.test(path) ? path : "/admin";
}

export async function login(_: string | null, form: FormData): Promise<string | null> {
  try {
    await signIn("credentials", {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      redirectTo: await safeNext(form.get("next")),
    });
    return null;
  } catch (e) {
    if (e instanceof AuthError) {
      const code = (e as AuthError & { code?: string }).code;
      if (code === "rate_limited") return "Too many attempts. Please wait 15 minutes and try again.";
      return "That email and password don’t match.";
    }
    throw e; // the successful redirect
  }
}
