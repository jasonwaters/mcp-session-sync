import { RefreshCw, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { SettingsView } from "@/components/SettingsView";
import { SyncView } from "@/components/SyncView";
import { Button } from "@/components/ui/button";
import { type BrowserTab, getActiveTab, openSettingsTab } from "@/lib/browser";
import {
  detectProviderFromUrl,
  PROVIDERS,
  type ProviderId,
  type SiteProvider,
} from "@/lib/providers";
import {
  defaultExtensionConfig,
  type ExtensionConfig,
  loadConfig,
} from "@/lib/storage";

function parseInitialRoute(): { isSettingsTab: boolean; provider: ProviderId } {
  const params = new URLSearchParams(window.location.search);
  const isSettingsTab = params.get("view") === "settings";
  const requested = params.get("provider");
  const matched = PROVIDERS.find((p) => p.id === requested)?.id ?? "walmart";
  return { isSettingsTab, provider: matched };
}

export function App() {
  const initialRoute = parseInitialRoute();
  const [config, setConfig] = useState<ExtensionConfig>(defaultExtensionConfig);
  const [activeTab, setActiveTab] = useState<BrowserTab | null>(null);
  const [activeProvider, setActiveProvider] = useState<SiteProvider | null>(
    null
  );
  const [view, setView] = useState<"sync" | "settings">(
    initialRoute.isSettingsTab ? "settings" : "sync"
  );
  const [settingsProvider, setSettingsProvider] = useState<ProviderId>(
    initialRoute.provider
  );
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [cfg, tab] = await Promise.all([
          loadConfig(),
          initialRoute.isSettingsTab ? Promise.resolve(null) : getActiveTab(),
        ]);
        setConfig(cfg);
        setActiveTab(tab);
        setActiveProvider(detectProviderFromUrl(tab?.url));
      } catch {
        // Fallback for local vite dev preview outside an extension host.
      } finally {
        setLoaded(true);
      }
    })();
  }, [initialRoute.isSettingsTab]);

  async function openSettings(providerId?: ProviderId) {
    const target = providerId ?? activeProvider?.id ?? "walmart";
    try {
      const opened = await openSettingsTab(target);
      if (opened) {
        window.close();
        return;
      }
    } catch {
      // Fallback to inline view outside an extension context.
    }
    setSettingsProvider(target);
    setView("settings");
  }

  const containerClass = initialRoute.isSettingsTab
    ? "mx-auto max-w-lg p-6 space-y-4"
    : "w-[380px] min-h-[320px] p-3 space-y-3";

  return (
    <div className={containerClass}>
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
            <RefreshCw className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight">
            MCP Session Sync
          </span>
        </div>
        {view === "sync" && (
          <Button
            variant="ghost"
            size="icon"
            title="Settings"
            onClick={() => void openSettings()}
          >
            <Settings className="h-4 w-4" />
          </Button>
        )}
      </header>

      {!loaded ? (
        <div className="py-8 text-center text-xs text-muted-foreground">
          Loading…
        </div>
      ) : view === "settings" ? (
        <SettingsView
          config={config}
          initialProvider={settingsProvider}
          onConfigSaved={setConfig}
          onBack={
            initialRoute.isSettingsTab ? undefined : () => setView("sync")
          }
        />
      ) : (
        <SyncView
          activeProvider={activeProvider}
          activeTab={activeTab}
          config={config}
          onConfigUpdated={setConfig}
          onOpenSettings={(id) => void openSettings(id)}
        />
      )}
    </div>
  );
}
