import { RefreshCw, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { SettingsView } from "@/components/SettingsView";
import { SyncView } from "@/components/SyncView";
import { Button } from "@/components/ui/button";
import { type BrowserTab, getActiveTab } from "@/lib/browser";
import { detectProviderFromUrl, type ProviderId, type SiteProvider } from "@/lib/providers";
import { defaultExtensionConfig, type ExtensionConfig, loadConfig } from "@/lib/storage";

export function App() {
  const [config, setConfig] = useState<ExtensionConfig>(defaultExtensionConfig);
  const [activeTab, setActiveTab] = useState<BrowserTab | null>(null);
  const [activeProvider, setActiveProvider] = useState<SiteProvider | null>(null);
  const [view, setView] = useState<"sync" | "settings">("sync");
  const [settingsProvider, setSettingsProvider] = useState<ProviderId>("walmart");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [cfg, tab] = await Promise.all([loadConfig(), getActiveTab()]);
        setConfig(cfg);
        setActiveTab(tab);
        setActiveProvider(detectProviderFromUrl(tab?.url));
      } catch {
        // Fallback for local vite dev preview outside an extension host.
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  function openSettings(providerId?: ProviderId) {
    if (providerId) {
      setSettingsProvider(providerId);
    } else if (activeProvider) {
      setSettingsProvider(activeProvider.id);
    }
    setView("settings");
  }

  return (
    <div className="p-3 space-y-3">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
            <RefreshCw className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight">MCP Session Sync</span>
        </div>
        {view === "sync" && (
          <Button variant="ghost" size="icon" title="Settings" onClick={() => openSettings()}>
            <Settings className="h-4 w-4" />
          </Button>
        )}
      </header>

      {!loaded ? (
        <div className="py-8 text-center text-xs text-muted-foreground">Loading…</div>
      ) : view === "settings" ? (
        <SettingsView
          config={config}
          initialProvider={settingsProvider}
          onConfigSaved={setConfig}
          onBack={() => setView("sync")}
        />
      ) : (
        <SyncView
          activeProvider={activeProvider}
          activeTab={activeTab}
          config={config}
          onOpenSettings={openSettings}
        />
      )}
    </div>
  );
}
