export type ProviderId = "walmart" | "amazon" | "costco" | "target";

export type ExtractionStrategy = "cookies" | "localStorageRefreshToken";

export interface SiteProvider {
  id: ProviderId;
  name: string;
  cookieDomain: string;
  hostSuffixes: string[];
  ordersUrl: string;
  strategy: ExtractionStrategy;
  requiredCookies?: string[];
  requirePrivateWindowWarning?: string;
}

export const PROVIDERS: readonly SiteProvider[] = [
  {
    id: "walmart",
    name: "Walmart",
    cookieDomain: "walmart.com",
    hostSuffixes: ["walmart.com"],
    ordersUrl: "https://www.walmart.com/orders",
    strategy: "cookies",
    requiredCookies: ["CID", "SPID", "auth"],
  },
  {
    id: "amazon",
    name: "Amazon",
    cookieDomain: "amazon.com",
    hostSuffixes: ["amazon.com"],
    ordersUrl: "https://www.amazon.com/gp/css/order-history",
    strategy: "cookies",
    requiredCookies: ["session-id"],
  },
  {
    id: "costco",
    name: "Costco",
    cookieDomain: "costco.com",
    hostSuffixes: ["costco.com"],
    ordersUrl: "https://www.costco.com/myaccount/#/app/4900eb1f-0c10-4bd9-99c3-c59e6c1ecebf/ordersandpurchases",
    strategy: "localStorageRefreshToken",
  },
  {
    id: "target",
    name: "Target",
    cookieDomain: "target.com",
    hostSuffixes: ["target.com"],
    ordersUrl: "https://www.target.com/orders",
    strategy: "cookies",
    requirePrivateWindowWarning:
      "Target rotates refresh tokens on renewal. Sync only from a Private/Incognito window and close it without signing out.",
  },
];

export function getProvider(id: ProviderId): SiteProvider {
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) {
    throw new Error(`Unknown provider: ${id}`);
  }
  return provider;
}

export function detectProviderFromUrl(rawUrl?: string): SiteProvider | null {
  if (!rawUrl) {
    return null;
  }
  let hostname: string;
  try {
    hostname = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
  return (
    PROVIDERS.find((provider) =>
      provider.hostSuffixes.some(
        (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
      ),
    ) ?? null
  );
}
