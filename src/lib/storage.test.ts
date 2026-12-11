import { describe, expect, it } from "vitest";
import {
  defaultExtensionConfig,
  exportConfigJson,
  importConfigJson,
  normalizeEndpointUrl,
  validateAccountName,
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

  it("validates account names", () => {
    expect(validateAccountName("alice")).toBe(true);
    expect(validateAccountName("alice_2-home")).toBe(true);
    expect(validateAccountName("../bad")).toBe(false);
    expect(validateAccountName("")).toBe(false);
  });

  it("round-trips config export and import", () => {
    const cfg = defaultExtensionConfig();
    cfg.providers.walmart = {
      endpointUrl: "https://walmart-mcp.example.com",
      uploadToken: "tok-123",
      lastAccount: "alice",
    };

    const imported = importConfigJson(exportConfigJson(cfg));
    expect(imported.providers.walmart).toEqual(cfg.providers.walmart);
  });

  it("rejects malformed import JSON", () => {
    expect(() => importConfigJson("{}")).toThrow("missing 'providers'");
  });
});
