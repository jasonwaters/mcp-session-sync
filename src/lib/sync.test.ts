import { describe, expect, it, vi } from "vitest";
import { getProvider } from "./providers";
import {
  buildCookieMap,
  extractCostcoRefreshToken,
  fetchServerAccounts,
  syncSession,
} from "./sync";

describe("sync helpers", () => {
  it("builds a flat cookie map", () => {
    expect(
      buildCookieMap([
        { name: "CID", value: "1" },
        { name: "SPID", value: "2" },
      ])
    ).toEqual({ CID: "1", SPID: "2" });
  });

  it("extracts Costco refresh token from localStorage snapshot", () => {
    const token = extractCostcoRefreshToken({
      "msal.refreshtoken.abc": JSON.stringify({ secret: "my-refresh-token" }),
    });
    expect(token).toBe("my-refresh-token");
  });

  it("fetches account list from GET /session/status", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          accounts: [{ account: "alice" }, { account: "bob" }],
        }),
        { status: 200 }
      )
    );

    const accounts = await fetchServerAccounts(
      "https://walmart-mcp.example.com/mcp",
      "secret-tok",
      fetchFn
    );

    expect(accounts).toEqual(["alice", "bob"]);
    expect(fetchFn).toHaveBeenCalledWith(
      "https://walmart-mcp.example.com/session/status",
      expect.objectContaining({
        method: "GET",
        headers: { Authorization: "Bearer secret-tok" },
      })
    );
  });

  it("surfaces auth errors from GET /session/status", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })
      );

    await expect(
      fetchServerAccounts("https://walmart-mcp.example.com", "bad", fetchFn)
    ).rejects.toThrow("unauthorized");
  });

  it("uploads Walmart cookies with Bearer token and verifies", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ account: "alice", cookie_count: 3, verified: true }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const result = await syncSession(
      {
        provider: getProvider("walmart"),
        account: "alice",
        config: {
          endpointUrl: "https://walmart-mcp.example.com",
          uploadToken: "secret-tok",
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
      }
    );

    expect(result).toEqual({
      account: "alice",
      cookieCount: 3,
      verified: true,
      lastUpdate: undefined,
    });
    expect(fetchFn).toHaveBeenCalledWith(
      "https://walmart-mcp.example.com/session",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer secret-tok",
        }),
      })
    );
  });

  it("fails fast when required Walmart cookies are missing", async () => {
    await expect(
      syncSession(
        {
          provider: getProvider("walmart"),
          account: "alice",
          config: {
            endpointUrl: "https://walmart-mcp.example.com",
            uploadToken: "secret-tok",
          },
        },
        {
          fetchFn: vi.fn(),
          getCookies: async () => [{ name: "CID", value: "only-cid" }],
        }
      )
    ).rejects.toThrow("Missing required Walmart cookie (SPID)");
  });

  it("uploads Costco refresh token from active tab localStorage", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ account: "bob", verified: true }), {
        status: 200,
      })
    );

    const result = await syncSession(
      {
        provider: getProvider("costco"),
        account: "bob",
        tabId: 42,
        config: {
          endpointUrl: "https://costco-mcp.example.com",
          uploadToken: "costco-tok",
        },
      },
      {
        fetchFn,
        readLocalStorage: async () => ({
          "msal.refreshtoken.123": JSON.stringify({ secret: "tok-xyz" }),
        }),
      }
    );

    expect(result.account).toBe("bob");
    expect(fetchFn).toHaveBeenCalledWith(
      "https://costco-mcp.example.com/session",
      expect.objectContaining({
        body: JSON.stringify({ account: "bob", refresh_token: "tok-xyz" }),
      })
    );
  });

  it("surfaces server error message on non-200 HTTP response", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })
      );

    await expect(
      syncSession(
        {
          provider: getProvider("walmart"),
          account: "alice",
          config: {
            endpointUrl: "https://walmart-mcp.example.com",
            uploadToken: "bad-tok",
          },
        },
        {
          fetchFn,
          getCookies: async () => [
            { name: "CID", value: "a" },
            { name: "SPID", value: "b" },
            { name: "auth", value: "c" },
          ],
        }
      )
    ).rejects.toThrow("unauthorized");
  });

  it("throws when Costco refresh token is missing or malformed", () => {
    expect(() => extractCostcoRefreshToken({})).toThrow(
      "No Costco refresh token found"
    );
    expect(() =>
      extractCostcoRefreshToken({ "msal.refreshtoken.1": JSON.stringify({}) })
    ).toThrow("missing its secret field");
  });

  it("strips trailing /mcp from endpoint URLs before posting to /session", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ account: "alice", cookie_count: 3, verified: true }),
          { status: 200 }
        )
      );

    await syncSession(
      {
        provider: getProvider("walmart"),
        account: "alice",
        config: {
          endpointUrl: "https://walmart-mcp.example.com/mcp",
          uploadToken: "secret-tok",
        },
      },
      {
        fetchFn,
        getCookies: async () => [
          { name: "CID", value: "a" },
          { name: "SPID", value: "b" },
          { name: "auth", value: "c" },
        ],
      }
    );

    expect(fetchFn).toHaveBeenCalledWith(
      "https://walmart-mcp.example.com/session",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("throws when provider is unconfigured", async () => {
    await expect(
      syncSession({
        provider: getProvider("walmart"),
        account: "alice",
        config: { endpointUrl: "", uploadToken: "" },
      })
    ).rejects.toThrow("not configured yet");
  });

  it("prefers apex domain cookies over unrelated subdomains when deduplicating", () => {
    expect(
      buildCookieMap(
        [
          { name: "session-id", value: "apex-val", domain: ".amazon.com" },
          { name: "session-id", value: "aws-val", domain: "aws.amazon.com" },
          { name: "x-main", value: "www-val", domain: "www.amazon.com" },
          { name: "x-main", value: "apex-x", domain: ".amazon.com" },
        ],
        "amazon.com"
      )
    ).toEqual({
      "session-id": "apex-val",
      "x-main": "apex-x",
    });
  });

  it("refuses to sync when active tab is not on the provider's expected orders page", async () => {
    await expect(
      syncSession(
        {
          provider: getProvider("amazon"),
          account: "jason",
          tabUrl: "https://www.amazon.com/ap/signin",
          config: {
            endpointUrl: "https://amazon-mcp.example.com",
            uploadToken: "secret",
          },
        },
        { fetchFn: vi.fn(), getCookies: vi.fn() }
      )
    ).rejects.toThrow("Open Amazon Orders");
  });

  it("refuses to sync Target outside a Private/Incognito window", async () => {
    await expect(
      syncSession(
        {
          provider: getProvider("target"),
          account: "jason",
          tabUrl: "https://www.target.com/orders",
          incognito: false,
          config: {
            endpointUrl: "https://target-mcp.example.com",
            uploadToken: "secret",
          },
        },
        { fetchFn: vi.fn(), getCookies: vi.fn() }
      )
    ).rejects.toThrow("Private/Incognito");
  });

  it("fails closed when Target incognito state is omitted", async () => {
    await expect(
      syncSession(
        {
          provider: getProvider("target"),
          account: "jason",
          tabUrl: "https://www.target.com/orders",
          config: {
            endpointUrl: "https://target-mcp.example.com",
            uploadToken: "secret",
          },
        },
        { fetchFn: vi.fn(), getCookies: vi.fn() }
      )
    ).rejects.toThrow("Private/Incognito");
  });

  it("fails fast when Amazon x-main auth cookie is missing and passes cookieStoreId", async () => {
    const getCookies = vi
      .fn()
      .mockResolvedValue([{ name: "session-id", value: "only-session-id" }]);

    await expect(
      syncSession(
        {
          provider: getProvider("amazon"),
          account: "jason",
          tabUrl: "https://www.amazon.com/your-orders/orders",
          cookieStoreId: "firefox-container-1",
          config: {
            endpointUrl: "https://amazon-mcp.example.com",
            uploadToken: "secret",
          },
        },
        { fetchFn: vi.fn(), getCookies }
      )
    ).rejects.toThrow("Missing required Amazon cookie (x-main)");

    expect(getCookies).toHaveBeenCalledWith(
      "amazon.com",
      "firefox-container-1"
    );
  });
});
