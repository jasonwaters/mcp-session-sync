// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SyncView } from "./SyncView";
import * as browserMod from "@/lib/browser";
import { getProvider } from "@/lib/providers";
import * as storageMod from "@/lib/storage";
import * as syncMod from "@/lib/sync";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SyncView", () => {
  it("loads accounts from the server and lets the user switch before syncing", async () => {
    const user = userEvent.setup();
    const cfg = storageMod.defaultExtensionConfig();
    cfg.providers.walmart = {
      endpointUrl: "https://walmart-mcp.example.com",
      uploadToken: "secret",
    };

    vi.spyOn(syncMod, "fetchServerAccounts").mockResolvedValue([
      "alice",
      "bob",
    ]);
    vi.spyOn(storageMod, "rememberLastAccount").mockResolvedValue(cfg);
    const syncSpy = vi.spyOn(syncMod, "syncSession").mockResolvedValue({
      account: "bob",
      cookieCount: 66,
      verified: true,
    });

    render(
      <SyncView
        activeProvider={getProvider("walmart")}
        activeTab={{ id: 1, url: "https://www.walmart.com/orders" }}
        config={cfg}
        onConfigUpdated={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    const bobButton = await screen.findByRole("button", { name: "bob" });
    await user.click(bobButton);
    await user.click(
      screen.getByRole("button", { name: /Sync Walmart \(bob\)/i })
    );

    expect(syncSpy).toHaveBeenCalledWith(
      expect.objectContaining({ account: "bob" })
    );
    expect(await screen.findByText(/66 cookies uploaded/i)).toBeTruthy();
  });

  it("shows supported sites when not on a retail tab", () => {
    render(
      <SyncView
        activeProvider={null}
        activeTab={{ id: 1, url: "https://example.com" }}
        config={storageMod.defaultExtensionConfig()}
        onConfigUpdated={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    expect(screen.getByText("Supported Sites")).toBeTruthy();
    expect(screen.getByText("Walmart")).toBeTruthy();
    expect(screen.getByText("Costco")).toBeTruthy();
  });

  it("warns and disables sync when syncing Target outside a private window", () => {
    const cfg = storageMod.defaultExtensionConfig();
    cfg.providers.target = {
      endpointUrl: "https://target-mcp.example.com",
      uploadToken: "secret",
    };
    vi.spyOn(syncMod, "fetchServerAccounts").mockResolvedValue(["jason"]);

    render(
      <SyncView
        activeProvider={getProvider("target")}
        activeTab={{
          id: 2,
          url: "https://www.target.com/orders",
          incognito: false,
        }}
        config={cfg}
        onConfigUpdated={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    expect(screen.getByText(/Private\/Incognito window/i)).toBeTruthy();
    const syncBtn = screen.getByRole("button", { name: /Sync Target/i });
    expect(syncBtn.hasAttribute("disabled")).toBe(true);
  });

  it("blocks syncing on Amazon homepage with an Open Amazon Orders prompt", () => {
    const cfg = storageMod.defaultExtensionConfig();
    cfg.providers.amazon = {
      endpointUrl: "https://amazon-mcp.example.com",
      uploadToken: "secret",
    };
    vi.spyOn(syncMod, "fetchServerAccounts").mockResolvedValue(["jason"]);

    render(
      <SyncView
        activeProvider={getProvider("amazon")}
        activeTab={{ id: 7, url: "https://www.amazon.com/" }}
        config={cfg}
        onConfigUpdated={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    const syncBtn = screen.getByRole("button", { name: /Sync Amazon/i });
    expect(syncBtn.hasAttribute("disabled")).toBe(true);
    expect(
      screen.getByRole("button", { name: /Open Amazon Orders/i })
    ).toBeTruthy();
  });

  it("navigates to Amazon Orders, dismisses the warning, and enables syncing", async () => {
    const user = userEvent.setup();
    const cfg = storageMod.defaultExtensionConfig();
    cfg.providers.amazon = {
      endpointUrl: "https://amazon-mcp.example.com",
      uploadToken: "secret",
    };
    vi.spyOn(syncMod, "fetchServerAccounts").mockResolvedValue(["jason"]);
    const navSpy = vi
      .spyOn(browserMod, "navigateToUrl")
      .mockResolvedValue(undefined);
    const syncSpy = vi.spyOn(syncMod, "syncSession").mockResolvedValue({
      account: "jason",
      cookieCount: 12,
      verified: true,
    });
    vi.spyOn(storageMod, "rememberLastAccount").mockResolvedValue(cfg);

    render(
      <SyncView
        activeProvider={getProvider("amazon")}
        activeTab={{ id: 7, url: "https://www.amazon.com/" }}
        config={cfg}
        onConfigUpdated={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Open Amazon Orders/i })
    );

    expect(navSpy).toHaveBeenCalledWith(
      "https://www.amazon.com/your-orders/orders",
      7
    );
    expect(
      screen.queryByRole("button", { name: /Open Amazon Orders/i })
    ).toBeNull();
    const syncBtn = screen.getByRole("button", { name: /Sync Amazon/i });
    expect(syncBtn.hasAttribute("disabled")).toBe(false);

    await user.click(syncBtn);
    expect(syncSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        tabUrl: "https://www.amazon.com/your-orders/orders",
      })
    );
  });

  it("keeps the warning and surfaces an error if opening Amazon Orders fails", async () => {
    const user = userEvent.setup();
    const cfg = storageMod.defaultExtensionConfig();
    cfg.providers.amazon = {
      endpointUrl: "https://amazon-mcp.example.com",
      uploadToken: "secret",
    };
    vi.spyOn(syncMod, "fetchServerAccounts").mockResolvedValue(["jason"]);
    vi.spyOn(browserMod, "navigateToUrl").mockRejectedValue(
      new Error("Tab closed")
    );

    render(
      <SyncView
        activeProvider={getProvider("amazon")}
        activeTab={{ id: 7, url: "https://www.amazon.com/" }}
        config={cfg}
        onConfigUpdated={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Open Amazon Orders/i })
    );

    expect(await screen.findByText(/Tab closed/i)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Open Amazon Orders/i })
    ).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: /Sync Amazon/i })
        .hasAttribute("disabled")
    ).toBe(true);
  });
});
