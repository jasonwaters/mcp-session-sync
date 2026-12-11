import { ArrowLeft, Check, Copy, Eye, EyeOff, Upload } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PROVIDERS, type ProviderId } from "@/lib/providers";
import {
  DEFAULT_ACCOUNT,
  type ExtensionConfig,
  exportConfigJson,
  importConfigJson,
  normalizeEndpointUrl,
  type ProviderConfig,
  parseAccountList,
  saveConfig,
} from "@/lib/storage";

const COPIED_FEEDBACK_MS = 1800;

interface SettingsViewProps {
  config: ExtensionConfig;
  initialProvider?: ProviderId;
  onConfigSaved: (next: ExtensionConfig) => void;
  onBack?: () => void;
}

export function SettingsView({
  config,
  initialProvider = "walmart",
  onConfigSaved,
  onBack,
}: SettingsViewProps) {
  const [selectedId, setSelectedId] = useState<ProviderId>(initialProvider);
  const current = config.providers[selectedId];

  const [endpointUrl, setEndpointUrl] = useState(current.endpointUrl);
  const [uploadToken, setUploadToken] = useState(current.uploadToken);
  const [accountsInput, setAccountsInput] = useState(
    current.accounts.join(", ")
  );
  const [showToken, setShowToken] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  function applyProviderToForm(providerConfig: ProviderConfig) {
    setEndpointUrl(providerConfig.endpointUrl);
    setUploadToken(providerConfig.uploadToken);
    setAccountsInput(providerConfig.accounts.join(", "));
  }

  function selectProvider(id: ProviderId) {
    setSelectedId(id);
    applyProviderToForm(config.providers[id]);
    setFeedback(null);
  }

  async function handleSave() {
    try {
      const normalized = endpointUrl.trim()
        ? normalizeEndpointUrl(endpointUrl)
        : "";
      const accounts = parseAccountList(accountsInput, DEFAULT_ACCOUNT);
      const next: ExtensionConfig = {
        providers: {
          ...config.providers,
          [selectedId]: {
            endpointUrl: normalized,
            uploadToken: uploadToken.trim(),
            defaultAccount: accounts[0],
            accounts,
          },
        },
      };
      await saveConfig(next);
      onConfigSaved(next);
      setFeedback({ kind: "ok", text: "Saved" });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not save settings",
      });
    }
  }

  async function handleCopySetup() {
    try {
      await navigator.clipboard.writeText(exportConfigJson(config));
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    } catch {
      setFeedback({ kind: "err", text: "Could not copy to clipboard" });
    }
  }

  async function handleImportSetup(rawJson: string) {
    try {
      const imported = importConfigJson(rawJson);
      await saveConfig(imported);
      onConfigSaved(imported);
      applyProviderToForm(imported.providers[selectedId]);
      setImportOpen(false);
      setFeedback({ kind: "ok", text: "Imported setup" });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Invalid setup JSON",
      });
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">
            Settings
          </span>
        )}
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={handleCopySetup}>
            {copied ? (
              <Check className="h-3 w-3" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            {copied ? "Copied" : "Export"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setImportOpen((v) => !v)}
          >
            <Upload className="h-3 w-3" />
            Import
          </Button>
        </div>
      </div>

      {importOpen && <ImportSetupCard onImport={handleImportSetup} />}

      <div className="grid grid-cols-4 gap-1 rounded-md bg-muted p-1">
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => selectProvider(p.id)}
            className={`rounded-sm px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
              p.id === selectedId
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="space-y-3 pt-4">
          <div className="space-y-1">
            <Label htmlFor="endpoint-url">MCP Server URL</Label>
            <Input
              id="endpoint-url"
              type="url"
              placeholder={`https://${selectedId}-mcp.example.com`}
              value={endpointUrl}
              onChange={(e) => setEndpointUrl(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="upload-token">Session Upload Token</Label>
            <div className="flex gap-1.5">
              <Input
                id="upload-token"
                type={showToken ? "text" : "password"}
                placeholder="Paste bearer token"
                value={uploadToken}
                onChange={(e) => setUploadToken(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setShowToken((v) => !v)}
              >
                {showToken ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="accounts">Account(s)</Label>
            <Input
              id="accounts"
              placeholder="alice (or alice, bob)"
              value={accountsInput}
              onChange={(e) => setAccountsInput(e.target.value)}
            />
            <p className="text-[11px] text-muted-foreground">
              First name is your default. Separate multiple accounts with
              commas.
            </p>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span
              className={`text-xs ${
                feedback?.kind === "err"
                  ? "text-destructive"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {feedback?.text ?? ""}
            </span>
            <Button size="sm" onClick={handleSave}>
              Save
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ImportSetupCard({
  onImport,
}: {
  onImport: (rawJson: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Import Setup JSON</CardTitle>
        <CardDescription>
          Paste exported setup from another browser or family member.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <textarea
          className="h-24 w-full rounded-md border border-input bg-background p-2 font-mono text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder='{"providers": { ... }}'
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button
          size="sm"
          className="w-full"
          onClick={() => void onImport(text)}
        >
          Apply Setup
        </Button>
      </CardContent>
    </Card>
  );
}
