import { storageGet, storageSet } from "./browser";
import { PROVIDERS, type ProviderId } from "./providers";

const STORAGE_KEY = "mcp_session_sync_config_v1";
const ACCOUNT_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const DEFAULT_ACCOUNT = "default";

export interface ProviderConfig {
  endpointUrl: string;
  uploadToken: string;
  lastAccount?: string;
}

export interface ExtensionConfig {
  providers: Record<ProviderId, ProviderConfig>;
}

export function emptyProviderConfig(): ProviderConfig {
  return {
    endpointUrl: "",
    uploadToken: "",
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

export function validateAccountName(name: string): boolean {
  return ACCOUNT_NAME_PATTERN.test(name.trim());
}

interface LegacyProviderConfig extends Partial<ProviderConfig> {
  defaultAccount?: string;
}

export async function loadConfig(): Promise<ExtensionConfig> {
  const saved = await storageGet<{
    providers?: Partial<Record<ProviderId, LegacyProviderConfig>>;
  }>(STORAGE_KEY);
  const base = defaultExtensionConfig();
  if (!saved?.providers) {
    return base;
  }
  for (const p of PROVIDERS) {
    const incoming = saved.providers[p.id];
    if (!incoming) {
      continue;
    }
    const remembered = incoming.lastAccount ?? incoming.defaultAccount;
    base.providers[p.id] = {
      endpointUrl: incoming.endpointUrl ?? "",
      uploadToken: incoming.uploadToken ?? "",
      ...(remembered && validateAccountName(remembered)
        ? { lastAccount: remembered }
        : {}),
    };
  }
  return base;
}

export async function saveConfig(config: ExtensionConfig): Promise<void> {
  await storageSet(STORAGE_KEY, config);
}

export async function rememberLastAccount(
  config: ExtensionConfig,
  providerId: ProviderId,
  account: string
): Promise<ExtensionConfig> {
  const next: ExtensionConfig = {
    providers: {
      ...config.providers,
      [providerId]: {
        ...config.providers[providerId],
        lastAccount: account,
      },
    },
  };
  await saveConfig(next);
  return next;
}

export function exportConfigJson(config: ExtensionConfig): string {
  return JSON.stringify(config, null, 2);
}

export function importConfigJson(raw: string): ExtensionConfig {
  const parsed = JSON.parse(raw) as {
    providers?: Partial<Record<ProviderId, LegacyProviderConfig>>;
  };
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
    const remembered = item.lastAccount ?? item.defaultAccount;
    merged.providers[p.id] = {
      endpointUrl,
      uploadToken:
        typeof item.uploadToken === "string" ? item.uploadToken.trim() : "",
      ...(typeof remembered === "string" && validateAccountName(remembered)
        ? { lastAccount: remembered }
        : {}),
    };
  }
  return merged;
}
