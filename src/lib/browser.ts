export interface BrowserCookie {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  httpOnly?: boolean;
  secure?: boolean;
}

export interface BrowserTab {
  id?: number;
  url?: string;
  incognito?: boolean;
  cookieStoreId?: string;
}

interface WebExtensionAPI {
  cookies: {
    getAll(details: {
      domain: string;
      storeId?: string;
    }): Promise<BrowserCookie[]>;
  };
  tabs: {
    query(queryInfo: {
      active: boolean;
      currentWindow: boolean;
    }): Promise<BrowserTab[]>;
    create(createProperties: { url: string }): Promise<BrowserTab>;
    update?(
      tabId: number,
      updateProperties: { url: string }
    ): Promise<BrowserTab>;
  };
  storage: {
    local: {
      get(keys: string | string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
  };
  runtime?: {
    getURL(path: string): string;
  };
  scripting?: {
    executeScript<T>(injection: {
      target: { tabId: number };
      func: () => T;
    }): Promise<Array<{ result?: T }>>;
  };
}

function getExtensionAPI(): WebExtensionAPI {
  const g = globalThis as unknown as {
    browser?: WebExtensionAPI;
    chrome?: WebExtensionAPI;
  };
  const api = g.browser ?? g.chrome;
  if (!api) {
    throw new Error(
      "WebExtension API is unavailable outside a browser extension context"
    );
  }
  return api;
}

export async function getActiveTab(): Promise<BrowserTab | null> {
  const tabs = await getExtensionAPI().tabs.query({
    active: true,
    currentWindow: true,
  });
  return tabs[0] ?? null;
}

export async function openTab(url: string): Promise<void> {
  await getExtensionAPI().tabs.create({ url });
}

export async function navigateToUrl(
  url: string,
  tabId?: number
): Promise<void> {
  const api = getExtensionAPI();
  if (tabId !== undefined && api.tabs.update) {
    await api.tabs.update(tabId, { url });
    return;
  }
  await api.tabs.create({ url });
}

export async function openSettingsTab(providerId?: string): Promise<boolean> {
  const api = getExtensionAPI();
  if (!api.runtime?.getURL) {
    return false;
  }
  const params = new URLSearchParams({ view: "settings" });
  if (providerId) {
    params.set("provider", providerId);
  }
  await api.tabs.create({
    url: api.runtime.getURL(`index.html?${params.toString()}`),
  });
  return true;
}

export async function getCookiesForDomain(
  domain: string,
  storeId?: string
): Promise<BrowserCookie[]> {
  return getExtensionAPI().cookies.getAll(
    storeId ? { domain, storeId } : { domain }
  );
}

export async function readLocalStorageFromTab(
  tabId: number
): Promise<Record<string, string>> {
  const api = getExtensionAPI();
  if (!api.scripting) {
    throw new Error("Browser scripting API is unavailable");
  }
  const results = await api.scripting.executeScript({
    target: { tabId },
    func: () => {
      const snapshot: Record<string, string> = {};
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key !== null) {
          snapshot[key] = window.localStorage.getItem(key) ?? "";
        }
      }
      return snapshot;
    },
  });
  return results[0]?.result ?? {};
}

export async function storageGet<T>(key: string): Promise<T | undefined> {
  const result = await getExtensionAPI().storage.local.get(key);
  return result[key] as T | undefined;
}

export async function storageSet(key: string, value: unknown): Promise<void> {
  await getExtensionAPI().storage.local.set({ [key]: value });
}
