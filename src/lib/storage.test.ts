import { describe, expect, it } from "vitest";
import {
  defaultExtensionConfig,
  exportConfigJson,
  importConfigJson,
  normalizeEndpointUrl,
  parseAccountList,
} from "./storage";

describe("storage helpers", () => {
  it("normalizes endpoint URLs, strips trailing /mcp, and rejects invalid protocols", () => {
    expect(normalizeEndpointUrl("https://walmart-mcp.example.com///")).toBe(
      "https://walmart-mcp.example.com"
    );
    expect(normalizeEndpointUrl("https://walmart-mcp.example.com/mcp")).toBe(
      "https://walmart-mcp.example.com"
    );
    expect(normalizeEndpointUrl("https://walmart-mcp.example.com/MCP/")).toBe(
      "https://walmart-mcp.example.com"
    );
    expect(() => normalizeEndpointUrl("javascript:alert(1)")).toThrow();
  });

  it("parses comma-separated multi-user accounts and deduplicates", () => {
    expect(parseAccountList("alice, bob, alice, ../bad")).toEqual([
      "alice",
      "bob",
    ]);
    expect(parseAccountList("   ")).toEqual(["default"]);
  });

  it("round-trips config export and import", () => {
    const cfg = defaultExtensionConfig();
    cfg.providers.walmart = {
      endpointUrl: "https://walmart-mcp.example.com",
      uploadToken: "tok-123",
      defaultAccount: "alice",
      accounts: ["alice", "bob"],
    };

    const imported = importConfigJson(exportConfigJson(cfg));
    expect(imported.providers.walmart).toEqual(cfg.providers.walmart);
  });

  it("rejects malformed import JSON", () => {
    expect(() => importConfigJson("{}")).toThrow("missing 'providers'");
  });
});
