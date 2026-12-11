import { describe, expect, it } from "vitest";
import {
  defaultExtensionConfig,
  exportConfigJson,
  importConfigJson,
  normalizeEndpointUrl,
  parseAccountList,
} from "./storage";

describe("storage helpers", () => {
  it("normalizes endpoint URLs and rejects invalid protocols", () => {
    expect(normalizeEndpointUrl("https://walmart-mcp.radfam.com///")).toBe(
      "https://walmart-mcp.radfam.com",
    );
    expect(() => normalizeEndpointUrl("javascript:alert(1)")).toThrow();
  });

  it("parses comma-separated multi-user accounts and deduplicates", () => {
    expect(parseAccountList("jason, spouse, jason, ../bad")).toEqual(["jason", "spouse"]);
    expect(parseAccountList("   ")).toEqual(["default"]);
  });

  it("round-trips config export and import", () => {
    const cfg = defaultExtensionConfig();
    cfg.providers.walmart = {
      endpointUrl: "https://walmart-mcp.radfam.com",
      uploadToken: "tok-123",
      defaultAccount: "jason",
      accounts: ["jason", "spouse"],
    };

    const imported = importConfigJson(exportConfigJson(cfg));
    expect(imported.providers.walmart).toEqual(cfg.providers.walmart);
  });

  it("rejects malformed import JSON", () => {
    expect(() => importConfigJson("{}")).toThrow("missing 'providers'");
  });
});
