import { describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ signIn: vi.fn() }));
vi.mock("next-auth", () => ({ AuthError: class extends Error {} }));

import { safeNext } from "@/app/admin/login/actions";

describe("after signing in", () => {
  it("goes back to the Umi app or an admin page", async () => {
    expect(await safeNext("/admin/chat")).toBe("/admin/chat");
    expect(await safeNext("/admin/work")).toBe("/admin/work");
  });
  it("keeps only the path of the address Auth.js adds", async () => {
    expect(await safeNext("http://localhost:3000/admin/chat")).toBe("/admin/chat");
    expect(await safeNext("https://evil.test/admin/chat")).toBe("/admin/chat");
    expect(await safeNext("https://evil.test/elsewhere")).toBe("/admin");
  });
  it("never to another site or anything odd", async () => {
    for (const bad of [
      "https://evil.test",
      "//evil.test",
      "/admin/../x",
      "/admin?x=1",
      "javascript:alert(1)",
      undefined,
      42,
    ])
      expect(await safeNext(bad)).toBe("/admin");
  });
});
