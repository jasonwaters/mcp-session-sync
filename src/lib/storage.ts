import { storageGet, storageSet } from "./browser";
import { PROVIDERS, type ProviderId } from "./providers";

const STORAGE_KEY = "mcp_session_sync_config_v1";
const ACCOUNT_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const DEFAULT_ACCOUNT = "default";

export interface ProviderConfig {
  endpointUrl: string;
  uploadToken: string;
  defaultAccount: string;
  accounts: string[];
}

export interface ExtensionConfig {
  providers: Record<ProviderId, ProviderConfig>;
}

export function emptyProviderConfig(): ProviderConfig {
  return {
    endpointUrl: "",
    uploadToken: "",
    defaultAccount: DEFAULT_ACCOUNT,
    accounts: [DEFAULT_ACCOUNT],
  };
}

export function defaultExtensionConfig(): ExtensionConfig {
  const providers = {} as Record<ProviderId, ProviderConfig>;
  for (const p of PROVIDERS) {
    providers[p.id] = emptyProviderConfig();
  }
  return { providers };
}

export function isProviderConfigured(cfg: ProviderConfig): boolean {
  return cfg.endpointUrl.trim().length > 0 && cfg.uploadToken.trim().length > 0;
}

export function normalizeEndpointUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) {
    return "";
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Endpoint URL must start with https:// or http://");
  }
  return parsed
    .toString()
    .replace(/\/+$/, "")
    .replace(/\/mcp$/i, "");
}

export function parseAccountList(raw: string, fallback = "default"): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const name = part.trim();
    if (name && ACCOUNT_NAME_PATTERN.test(name)) {
      seen.add(name);
    }
  }
  if (seen.size === 0) {
    seen.add(fallback);
  }
  return [...seen];
}

export function validateAccountName(name: string): boolean {
  return ACCOUNT_NAME_PATTERN.test(name.trim());
}

export async function loadConfig(): Promise<ExtensionConfig> {
  const saved = await storageGet<Partial<ExtensionConfig>>(STORAGE_KEY);
  const base = defaultExtensionConfig();
  if (!saved?.providers) {
    return base;
  }
  for (const p of PROVIDERS) {
    const incoming = saved.providers[p.id];
    if (!incoming) {
      continue;
    }
    const accounts = incoming.accounts?.length
      ? incoming.accounts
      : [incoming.defaultAccount || "default"];
    base.providers[p.id] = {
      endpointUrl: incoming.endpointUrl ?? "",
      uploadToken: incoming.uploadToken ?? "",
      defaultAccount: incoming.defaultAccount || accounts[0] || "default",
      accounts,
    };
  }
  return base;
}

export async function saveConfig(config: ExtensionConfig): Promise<void> {
  await storageSet(STORAGE_KEY, config);
}

export function exportConfigJson(config: ExtensionConfig): string {
  return JSON.stringify(config, null, 2);
}

export function importConfigJson(raw: string): ExtensionConfig {
  const parsed = JSON.parse(raw) as Partial<ExtensionConfig>;
  if (!parsed || typeof parsed !== "object" || !parsed.providers) {
    throw new Error("Invalid setup JSON: missing 'providers' object");
  }
  const merged = defaultExtensionConfig();
  for (const p of PROVIDERS) {
    const item = parsed.providers[p.id];
    if (!item) {
      continue;
    }
    const endpointUrl = item.endpointUrl
      ? normalizeEndpointUrl(item.endpointUrl)
      : "";
    const accounts =
      Array.isArray(item.accounts) && item.accounts.length > 0
        ? item.accounts.filter(
            (a) => typeof a === "string" && validateAccountName(a)
          )
        : ["default"];
    const defaultAccount =
      typeof item.defaultAccount === "string" &&
      validateAccountName(item.defaultAccount)
        ? item.defaultAccount
        : (accounts[0] ?? "default");
    merged.providers[p.id] = {
      endpointUrl,
      uploadToken:
        typeof item.uploadToken === "string" ? item.uploadToken.trim() : "",
      defaultAccount,
      accounts: accounts.includes(defaultAccount)
        ? accounts
        : [defaultAccount, ...accounts],
    };
  }
  return merged;
}
