import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { type BrowserTab, openTab } from "@/lib/browser";
import { PROVIDERS, type SiteProvider } from "@/lib/providers";
import {
  DEFAULT_ACCOUNT,
  type ExtensionConfig,
  isProviderConfigured,
  rememberLastAccount,
  validateAccountName,
} from "@/lib/storage";
import { fetchServerAccounts, type SyncResult, syncSession } from "@/lib/sync";

interface SyncViewProps {
  activeProvider: SiteProvider | null;
  activeTab: BrowserTab | null;
  config: ExtensionConfig;
  onConfigUpdated: (next: ExtensionConfig) => void;
  onOpenSettings: (providerId?: SiteProvider["id"]) => void;
}

type SyncState =
  | { kind: "idle" }
  | { kind: "syncing" }
  | { kind: "success"; result: SyncResult }
  | { kind: "error"; message: string };

export function SyncView({
  activeProvider,
  activeTab,
  config,
  onConfigUpdated,
  onOpenSettings,
}: SyncViewProps) {
  const providerConfig = activeProvider
    ? config.providers[activeProvider.id]
    : null;
  const configured = providerConfig
    ? isProviderConfigured(providerConfig)
    : false;

  const [accounts, setAccounts] = useState<string[]>(() =>
    providerConfig?.lastAccount
      ? [providerConfig.lastAccount]
      : [DEFAULT_ACCOUNT]
  );
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<string>(
    providerConfig?.lastAccount ?? DEFAULT_ACCOUNT
  );
  const [addingAccount, setAddingAccount] = useState(false);
  const [newAccountName, setNewAccountName] = useState("");
  const [state, setState] = useState<SyncState>({ kind: "idle" });

  useEffect(() => {
    if (!activeProvider || !providerConfig || !configured) {
      return;
    }
    let cancelled = false;
    setLoadingAccounts(true);
    void fetchServerAccounts(
      providerConfig.endpointUrl,
      providerConfig.uploadToken
    )
      .then((serverAccounts) => {
        if (cancelled) {
          return;
        }
        const resolved =
          serverAccounts.length > 0 ? serverAccounts : [DEFAULT_ACCOUNT];
        setAccounts(resolved);
        const preferred =
          providerConfig.lastAccount &&
          resolved.includes(providerConfig.lastAccount)
            ? providerConfig.lastAccount
            : resolved[0];
        setSelectedAccount(preferred);
      })
      .catch(() => {
        // Keep fallback account pill if server status check fails; sync will surface the error.
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingAccounts(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeProvider,
    providerConfig?.endpointUrl,
    providerConfig?.uploadToken,
    configured,
  ]);

  if (!activeProvider || !providerConfig) {
    return <OtherSiteView config={config} onOpenSettings={onOpenSettings} />;
  }

  function handleAddAccount() {
    const trimmed = newAccountName.trim();
    if (!validateAccountName(trimmed)) {
      setState({
        kind: "error",
        message: "Account name must use letters, digits, - or _ only.",
      });
      return;
    }
    if (!accounts.includes(trimmed)) {
      setAccounts((prev) => [...prev, trimmed]);
    }
    setSelectedAccount(trimmed);
    setNewAccountName("");
    setAddingAccount(false);
    setState({ kind: "idle" });
  }

  async function handleSync() {
    if (!activeProvider || !providerConfig) {
      return;
    }
    setState({ kind: "syncing" });
    try {
      const result = await syncSession({
        provider: activeProvider,
        config: providerConfig,
        account: selectedAccount,
        tabId: activeTab?.id,
      });
      const updated = await rememberLastAccount(
        config,
        activeProvider.id,
        result.account
      ).catch(() => config);
      onConfigUpdated(updated);
      setState({ kind: "success", result });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to sync session";
      setState({ kind: "error", message });
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            {activeProvider.name}
            <Badge variant={configured ? "success" : "warning"}>
              {configured ? "Ready" : "Setup needed"}
            </Badge>
          </CardTitle>
          <CardDescription>
            {configured
              ? providerConfig.endpointUrl
              : `Configure your ${activeProvider.name} MCP endpoint`}
          </CardDescription>
        </div>
        <Button
          variant="ghost"
          size="icon"
          title={`Configure ${activeProvider.name}`}
          onClick={() => onOpenSettings(activeProvider.id)}
        >
          <Settings className="h-4 w-4" />
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {activeProvider.requirePrivateWindowWarning &&
          !activeTab?.incognito && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{activeProvider.requirePrivateWindowWarning}</span>
            </div>
          )}

        {configured ? (
          <>
            <AccountPicker
              accounts={accounts}
              selected={selectedAccount}
              loading={loadingAccounts}
              adding={addingAccount}
              newName={newAccountName}
              onSelect={setSelectedAccount}
              onToggleAdd={() => setAddingAccount((v) => !v)}
              onNewNameChange={setNewAccountName}
              onConfirmAdd={handleAddAccount}
            />

            <Button
              className="w-full"
              disabled={state.kind === "syncing"}
              onClick={handleSync}
            >
              {state.kind === "syncing" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Syncing &amp; verifying…
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" />
                  Sync {activeProvider.name} ({selectedAccount})
                </>
              )}
            </Button>

            <SyncStatusBanner state={state} />
          </>
        ) : (
          <Button
            className="w-full"
            onClick={() => onOpenSettings(activeProvider.id)}
          >
            <Settings className="h-4 w-4" />
            Configure {activeProvider.name}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function AccountPicker({
  accounts,
  selected,
  loading,
  adding,
  newName,
  onSelect,
  onToggleAdd,
  onNewNameChange,
  onConfirmAdd,
}: {
  accounts: string[];
  selected: string;
  loading: boolean;
  adding: boolean;
  newName: string;
  onSelect: (account: string) => void;
  onToggleAdd: () => void;
  onNewNameChange: (value: string) => void;
  onConfirmAdd: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        <span>Account</span>
        {loading && <Loader2 className="h-3 w-3 animate-spin" />}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {accounts.map((acc) => (
          <Button
            key={acc}
            type="button"
            size="sm"
            variant={acc === selected ? "default" : "outline"}
            onClick={() => onSelect(acc)}
          >
            {acc}
          </Button>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={onToggleAdd}>
          <Plus className="h-3 w-3" />
          New
        </Button>
      </div>
      {adding && (
        <div className="flex gap-1.5 pt-1">
          <Input
            placeholder="account name"
            value={newName}
            onChange={(e) => onNewNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onConfirmAdd();
              }
            }}
          />
          <Button type="button" size="sm" onClick={onConfirmAdd}>
            Add
          </Button>
        </div>
      )}
    </div>
  );
}

function SyncStatusBanner({ state }: { state: SyncState }) {
  if (state.kind === "success") {
    return (
      <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-800 dark:text-emerald-300">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <div className="font-medium">
            Synced <strong>{state.result.account}</strong>
            {state.result.verified ? " (verified)" : ""}
          </div>
          {state.result.cookieCount !== undefined && (
            <div className="text-[11px] opacity-85">
              {state.result.cookieCount} cookies uploaded. You can retry in
              ChatGPT now.
            </div>
          )}
        </div>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="break-words">{state.message}</span>
      </div>
    );
  }
  return null;
}

function OtherSiteView({
  config,
  onOpenSettings,
}: {
  config: ExtensionConfig;
  onOpenSettings: (providerId?: SiteProvider["id"]) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Supported Sites</CardTitle>
        <CardDescription>
          Open a retail site below, sign in, then click this icon to sync your
          session.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {PROVIDERS.map((provider) => {
          const configured = isProviderConfigured(
            config.providers[provider.id]
          );
          return (
            <div
              key={provider.id}
              className="flex items-center justify-between rounded-md border px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium">{provider.name}</span>
                <Badge variant={configured ? "success" : "secondary"}>
                  {configured ? "Configured" : "Not set"}
                </Badge>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void openTab(provider.ordersUrl)}
                >
                  Open
                  <ExternalLink className="h-3 w-3" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title={`Configure ${provider.name}`}
                  onClick={() => onOpenSettings(provider.id)}
                >
                  <Settings className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
