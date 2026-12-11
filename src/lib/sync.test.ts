import { describe, expect, it, vi } from "vitest";
import { getProvider } from "./providers";
import { buildCookieMap, extractCostcoRefreshToken, syncSession } from "./sync";

describe("sync helpers", () => {
  it("builds a flat cookie map", () => {
    expect(
      buildCookieMap([
        { name: "CID", value: "1" },
        { name: "SPID", value: "2" },
      ]),
    ).toEqual({ CID: "1", SPID: "2" });
  });

  it("extracts Costco refresh token from localStorage snapshot", () => {
    const token = extractCostcoRefreshToken({
      "msal.refreshtoken.abc": JSON.stringify({ secret: "my-refresh-token" }),
    });
    expect(token).toBe("my-refresh-token");
  });

  it("uploads Walmart cookies with Bearer token and verifies", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ account: "jason", cookie_count: 3, verified: true }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await syncSession(
      {
        provider: getProvider("walmart"),
        account: "jason",
        config: {
          endpointUrl: "https://walmart-mcp.radfam.com",
          uploadToken: "secret-tok",
          defaultAccount: "jason",
          accounts: ["jason", "spouse"],
        },
      },
      {
        fetchFn,
        userAgent: "Mozilla/5.0 Firefox/135.0",
        getCookies: async () => [
          { name: "CID", value: "a" },
          { name: "SPID", value: "b" },
          { name: "auth", value: "c" },
        ],
      },
    );

    expect(result).toEqual({
      account: "jason",
      cookieCount: 3,
      verified: true,
      lastUpdate: undefined,
    });
    expect(fetchFn).toHaveBeenCalledWith(
      "https://walmart-mcp.radfam.com/session",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer secret-tok",
        }),
      }),
    );
  });

  it("fails fast when required Walmart cookies are missing", async () => {
    await expect(
      syncSession(
        {
          provider: getProvider("walmart"),
          account: "jason",
          config: {
            endpointUrl: "https://walmart-mcp.radfam.com",
            uploadToken: "secret-tok",
            defaultAccount: "jason",
            accounts: ["jason"],
          },
        },
        {
          fetchFn: vi.fn(),
          getCookies: async () => [{ name: "CID", value: "only-cid" }],
        },
      ),
    ).rejects.toThrow("Missing required Walmart cookie (SPID)");
  });

  it("uploads Costco refresh token from active tab localStorage", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ account: "spouse", verified: true }), { status: 200 }),
    );

    const result = await syncSession(
      {
        provider: getProvider("costco"),
        account: "spouse",
        tabId: 42,
        config: {
          endpointUrl: "https://costco-mcp.radfam.com",
          uploadToken: "costco-tok",
          defaultAccount: "spouse",
          accounts: ["spouse"],
        },
      },
      {
        fetchFn,
        readLocalStorage: async () => ({
          "msal.refreshtoken.123": JSON.stringify({ secret: "tok-xyz" }),
        }),
      },
    );

    expect(result.account).toBe("spouse");
    expect(fetchFn).toHaveBeenCalledWith(
      "https://costco-mcp.radfam.com/session",
      expect.objectContaining({
        body: JSON.stringify({ account: "spouse", refresh_token: "tok-xyz" }),
      }),
    );
  });

  it("surfaces server error message on non-200 HTTP response", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 }),
    );

    await expect(
      syncSession(
        {
          provider: getProvider("walmart"),
          account: "jason",
          config: {
            endpointUrl: "https://walmart-mcp.radfam.com",
            uploadToken: "bad-tok",
            defaultAccount: "jason",
            accounts: ["jason"],
          },
        },
        {
          fetchFn,
          getCookies: async () => [
            { name: "CID", value: "a" },
            { name: "SPID", value: "b" },
            { name: "auth", value: "c" },
          ],
        },
      ),
    ).rejects.toThrow("unauthorized");
  });

  it("throws when Costco refresh token is missing or malformed", () => {
    expect(() => extractCostcoRefreshToken({})).toThrow("No Costco refresh token found");
    expect(() =>
      extractCostcoRefreshToken({ "msal.refreshtoken.1": JSON.stringify({}) }),
    ).toThrow("missing its secret field");
  });

  it("throws when provider is unconfigured", async () => {
    await expect(
      syncSession({
        provider: getProvider("walmart"),
        account: "jason",
        config: { endpointUrl: "", uploadToken: "", defaultAccount: "jason", accounts: ["jason"] },
      }),
    ).rejects.toThrow("not configured yet");
  });
});
