import {
  type BrowserCookie,
  getCookiesForDomain,
  readLocalStorageFromTab,
} from "./browser";
import { isOnExpectedPage, type SiteProvider } from "./providers";
import { normalizeEndpointUrl, type ProviderConfig } from "./storage";

export interface SyncResult {
  account: string;
  cookieCount?: number;
  verified: boolean;
  lastUpdate?: string;
}

export interface SyncDependencies {
  fetchFn?: typeof fetch;
  getCookies?: (domain: string, storeId?: string) => Promise<BrowserCookie[]>;
  readLocalStorage?: (tabId: number) => Promise<Record<string, string>>;
  userAgent?: string;
}

export interface SyncRequest {
  provider: SiteProvider;
  config: ProviderConfig;
  account: string;
  tabId?: number;
  tabUrl?: string;
  cookieStoreId?: string;
  incognito?: boolean;
}

const APEX_DOMAIN_PRIORITY = 3;
const WWW_DOMAIN_PRIORITY = 2;
const SUBDOMAIN_PRIORITY = 1;
const UNRELATED_DOMAIN_PRIORITY = 0;

function cookieDomainPriority(
  cookieDomain: string | undefined,
  targetDomain?: string
): number {
  if (!cookieDomain || !targetDomain) {
    return UNRELATED_DOMAIN_PRIORITY;
  }
  const normalized = cookieDomain.toLowerCase().replace(/^\./, "");
  const target = targetDomain.toLowerCase().replace(/^\./, "");
  if (normalized === target) {
    return APEX_DOMAIN_PRIORITY;
  }
  if (normalized === `www.${target}`) {
    return WWW_DOMAIN_PRIORITY;
  }
  if (normalized.endsWith(`.${target}`)) {
    return SUBDOMAIN_PRIORITY;
  }
  return UNRELATED_DOMAIN_PRIORITY;
}

export function buildCookieMap(
  cookies: BrowserCookie[],
  cookieDomain?: string
): Record<string, string> {
  const result: Record<string, string> = {};
  const priorities: Record<string, number> = {};
  for (const cookie of cookies) {
    if (!cookie.name || cookie.value === undefined) {
      continue;
    }
    const priority = cookieDomainPriority(cookie.domain, cookieDomain);
    if (
      priorities[cookie.name] === undefined ||
      priority >= priorities[cookie.name]
    ) {
      result[cookie.name] = cookie.value;
      priorities[cookie.name] = priority;
    }
  }
  return result;
}

export function extractCostcoRefreshToken(
  storage: Record<string, string>
): string {
  const key = Object.keys(storage).find((k) =>
    k.toLowerCase().includes("refreshtoken")
  );
  if (!key) {
    throw new Error(
      "No Costco refresh token found in localStorage. Open Costco Orders & Returns first."
    );
  }
  const parsed = JSON.parse(storage[key]) as { secret?: string };
  if (!parsed.secret) {
    throw new Error("Costco refresh token entry is missing its secret field.");
  }
  return parsed.secret;
}

function buildSessionEndpoint(baseUrl: string): string {
  const clean = normalizeEndpointUrl(baseUrl);
  return clean.endsWith("/session") ? clean : `${clean}/session`;
}

export async function fetchServerAccounts(
  endpointUrl: string,
  uploadToken: string,
  fetchFn: typeof fetch = globalThis.fetch
): Promise<string[]> {
  if (!endpointUrl.trim() || !uploadToken.trim()) {
    throw new Error("Enter both the MCP Server URL and Server Secret first.");
  }
  const statusUrl = `${buildSessionEndpoint(endpointUrl)}/status`;
  const response = await fetchFn(statusUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${uploadToken.trim()}`,
    },
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    accounts?: Array<{ account?: string } | string>;
  };

  if (!response.ok) {
    throw new Error(payload.error || `Server returned HTTP ${response.status}`);
  }

  const names: string[] = [];
  for (const entry of payload.accounts ?? []) {
    const name = typeof entry === "string" ? entry : entry.account;
    if (name && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

function validateSyncRequest(req: SyncRequest): void {
  if (!req.config.endpointUrl || !req.config.uploadToken) {
    throw new Error(
      `${req.provider.name} is not configured yet. Open Settings to add its URL and secret.`
    );
  }

  if (req.tabUrl !== undefined && !isOnExpectedPage(req.provider, req.tabUrl)) {
    throw new Error(
      `Open ${req.provider.name} Orders (${req.provider.ordersUrl}) before syncing. ${req.provider.pageRequirementReason}`
    );
  }

  if (req.provider.requirePrivateWindow && req.incognito !== true) {
    throw new Error(
      req.provider.requirePrivateWindowWarning ??
        `${req.provider.name} must be synced from a Private/Incognito window.`
    );
  }
}

export async function syncSession(
  req: SyncRequest,
  deps: SyncDependencies = {}
): Promise<SyncResult> {
  const fetchFn = deps.fetchFn ?? globalThis.fetch;
  const getCookies = deps.getCookies ?? getCookiesForDomain;
  const readStorage = deps.readLocalStorage ?? readLocalStorageFromTab;
  const userAgent = deps.userAgent ?? globalThis.navigator?.userAgent ?? "";

  validateSyncRequest(req);

  const body = await buildUploadPayload(req, {
    getCookies,
    readStorage,
    userAgent,
  });
  const endpoint = buildSessionEndpoint(req.config.endpointUrl);

  const response = await fetchFn(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${req.config.uploadToken}`,
    },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    account?: string;
    cookie_count?: number;
    verified?: boolean;
    last_update?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || `Server returned HTTP ${response.status}`);
  }

  return {
    account: payload.account ?? req.account,
    cookieCount: payload.cookie_count,
    verified: Boolean(payload.verified),
    lastUpdate: payload.last_update,
  };
}

async function buildUploadPayload(
  req: SyncRequest,
  io: {
    getCookies: (domain: string, storeId?: string) => Promise<BrowserCookie[]>;
    readStorage: (tabId: number) => Promise<Record<string, string>>;
    userAgent: string;
  }
): Promise<Record<string, unknown>> {
  if (req.provider.strategy === "localStorageRefreshToken") {
    if (req.tabId === undefined) {
      throw new Error(
        `Open ${req.provider.name} in the active tab before syncing.`
      );
    }
    const storage = await io.readStorage(req.tabId);
    const refreshToken = extractCostcoRefreshToken(storage);
    return {
      account: req.account,
      refresh_token: refreshToken,
    };
  }

  const rawCookies = await io.getCookies(
    req.provider.cookieDomain,
    req.cookieStoreId
  );
  const cookies = buildCookieMap(rawCookies, req.provider.cookieDomain);
  for (const required of req.provider.requiredCookies ?? []) {
    if (!cookies[required]) {
      throw new Error(
        `Missing required ${req.provider.name} cookie (${required}). Make sure you are signed into ${req.provider.cookieDomain}.`
      );
    }
  }

  return {
    account: req.account,
    cookies,
    user_agent: io.userAgent,
    verify: true,
  };
}
