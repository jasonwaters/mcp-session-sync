export type ProviderId = "walmart" | "amazon" | "costco" | "target";

export type ExtractionStrategy = "cookies" | "localStorageRefreshToken";

export interface SiteProvider {
  id: ProviderId;
  name: string;
  cookieDomain: string;
  hostSuffixes: string[];
  ordersUrl: string;
  expectedHosts: string[];
  expectedPathPrefixes: string[];
  pageRequirementReason: string;
  strategy: ExtractionStrategy;
  requiredCookies?: string[];
  requirePrivateWindow?: boolean;
  requirePrivateWindowWarning?: string;
}

export const PROVIDERS: readonly SiteProvider[] = [
  {
    id: "walmart",
    name: "Walmart",
    cookieDomain: "walmart.com",
    hostSuffixes: ["walmart.com"],
    ordersUrl: "https://www.walmart.com/orders",
    expectedHosts: ["www.walmart.com", "walmart.com"],
    expectedPathPrefixes: ["/orders"],
    pageRequirementReason:
      "Open Walmart Purchase History while signed in so your account cookies are active before syncing.",
    strategy: "cookies",
    requiredCookies: ["CID", "SPID", "auth"],
  },
  {
    id: "amazon",
    name: "Amazon",
    cookieDomain: "amazon.com",
    hostSuffixes: ["amazon.com"],
    ordersUrl: "https://www.amazon.com/your-orders/orders",
    expectedHosts: ["www.amazon.com", "amazon.com"],
    expectedPathPrefixes: [
      "/your-orders/orders",
      "/gp/css/order-history",
      "/gp/your-account/order-details",
    ],
    pageRequirementReason:
      "Open Amazon Orders and complete any sign-in or 2FA prompt so your order-history session is fresh before syncing.",
    strategy: "cookies",
    requiredCookies: ["session-id", "x-main"],
  },
  {
    id: "costco",
    name: "Costco",
    cookieDomain: "costco.com",
    hostSuffixes: ["costco.com"],
    ordersUrl:
      "https://www.costco.com/myaccount/#/app/4900eb1f-0c10-4bd9-99c3-c59e6c1ecebf/ordersandpurchases",
    expectedHosts: ["www.costco.com", "costco.com"],
    expectedPathPrefixes: ["/myaccount"],
    pageRequirementReason:
      "Open Costco Orders & Purchases while signed in so the refresh token is loaded into this tab's storage.",
    strategy: "localStorageRefreshToken",
  },
  {
    id: "target",
    name: "Target",
    cookieDomain: "target.com",
    hostSuffixes: ["target.com"],
    ordersUrl: "https://www.target.com/orders",
    expectedHosts: ["www.target.com", "target.com"],
    expectedPathPrefixes: ["/orders"],
    pageRequirementReason:
      "Open Target Orders while signed in so your session cookies are active before syncing.",
    strategy: "cookies",
    requirePrivateWindow: true,
    requirePrivateWindowWarning:
      "Target rotates refresh tokens on renewal. Sync only from a Private/Incognito window and close it without signing out.",
  },
];

export function isOnExpectedPage(
  provider: SiteProvider,
  rawUrl?: string
): boolean {
  if (!rawUrl) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") {
    return false;
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!provider.expectedHosts.includes(hostname)) {
    return false;
  }
  const pathname = parsed.pathname.toLowerCase();
  return provider.expectedPathPrefixes.some((prefix) => {
    const normalized = prefix.toLowerCase();
    return pathname === normalized || pathname.startsWith(`${normalized}/`);
  });
}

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
        (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
      )
    ) ?? null
  );
}
