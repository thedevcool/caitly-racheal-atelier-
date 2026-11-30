import { afterEach, describe, expect, it, vi } from "vitest";

const listTools = vi.fn();
vi.mock("@modelcontextprotocol/sdk/client/index.js", () => ({
  Client: class {
    connect = async () => {};
    listTools = listTools;
    close = async () => {};
  },
}));
vi.mock("@modelcontextprotocol/sdk/client/streamableHttp.js", () => ({
  StreamableHTTPClientTransport: class {},
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  listTools.mockReset();
});

describe("Umi's connection to CaitlyGen", () => {
  it("is off without a token", async () => {
    vi.stubEnv("CAITLYGEN_MCP_TOKEN", "");
    const { cgToolGuide } = await import("@/lib/caitlygen");
    expect(await cgToolGuide()).toBeNull();
  });

  it("stays connected when the tool list can't be read, with the real reason for the check", async () => {
    vi.stubEnv("CAITLYGEN_MCP_TOKEN", "t");
    listTools.mockRejectedValue(new Error("Request timed out"));
    const { cgToolGuide, cgProblem, CG_FALLBACK_GUIDE } = await import("@/lib/caitlygen");
    const guide = await cgToolGuide();
    expect(guide).toBe(CG_FALLBACK_GUIDE);
    expect(guide).toMatch(/create_draft\(/);
    expect(listTools).toHaveBeenCalledTimes(2); // tried twice
    expect(cgProblem()).toMatch(/couldn’t reach CaitlyGen/);
  });

  it("doesn't retry a refused key, and says so", async () => {
    vi.stubEnv("CAITLYGEN_MCP_TOKEN", "t");
    listTools.mockRejectedValue(new Error("HTTP 401 Unauthorized"));
    const { cgToolGuide, cgProblem } = await import("@/lib/caitlygen");
    await cgToolGuide();
    expect(listTools).toHaveBeenCalledTimes(1);
    expect(cgProblem()).toMatch(/didn’t accept Umi’s key/);
  });

  it("uses the studio's own list when it's there", async () => {
    vi.stubEnv("CAITLYGEN_MCP_TOKEN", "t");
    listTools.mockResolvedValue({
      tools: [
        {
          name: "create_draft",
          inputSchema: { properties: { title: { type: "string" } }, required: ["title"] },
        },
      ],
    });
    const { cgToolGuide, cgProblem } = await import("@/lib/caitlygen");
    expect(await cgToolGuide()).toBe("- create_draft(title: string)");
    expect(cgProblem()).toBeNull();
  });
});

describe("CaitlyGen's settings", () => {
  it("accepts the studio's own names for the token and the webhook secret", async () => {
    vi.stubEnv("CAITLYGEN_MCP_TOKEN", "");
    vi.stubEnv("CG_MCP_TOKEN", "t");
    vi.stubEnv("CAITLYGEN_WEBHOOK_SECRET", "");
    vi.stubEnv("CG_UMI_WEBHOOK_SECRET", "s");
    const { cgOn, verifyWebhook } = await import("@/lib/caitlygen");
    const { createHmac } = await import("node:crypto");
    expect(cgOn()).toBe(true);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = `sha256=${createHmac("sha256", "s").update(`${ts}.{}`).digest("hex")}`;
    expect(verifyWebhook("{}", ts, sig)).toBe(true);
  });
});
