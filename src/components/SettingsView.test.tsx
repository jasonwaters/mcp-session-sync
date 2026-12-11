// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsView } from "./SettingsView";
import * as storageMod from "@/lib/storage";
import * as syncMod from "@/lib/sync";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SettingsView", () => {
  it("tests connection before saving and displays discovered accounts", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(syncMod, "fetchServerAccounts")
      .mockResolvedValue(["alice", "bob"]);

    render(
      <SettingsView
        config={storageMod.defaultExtensionConfig()}
        initialProvider="walmart"
        onConfigSaved={vi.fn()}
      />
    );

    await user.type(
      screen.getByLabelText("MCP Server URL"),
      "https://walmart-mcp.example.com/mcp"
    );
    await user.type(
      screen.getByLabelText("Server Secret / Token"),
      "my-secret"
    );
    await user.click(screen.getByRole("button", { name: "Test" }));

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://walmart-mcp.example.com",
      "my-secret"
    );
    expect(
      await screen.findByText(/Connected \(accounts: alice, bob\)/i)
    ).toBeTruthy();
  });

  it("saves normalized URL and secret", async () => {
    const user = userEvent.setup();
    const saveSpy = vi.spyOn(storageMod, "saveConfig").mockResolvedValue();
    const onConfigSaved = vi.fn();

    render(
      <SettingsView
        config={storageMod.defaultExtensionConfig()}
        initialProvider="walmart"
        onConfigSaved={onConfigSaved}
      />
    );

    await user.type(
      screen.getByLabelText("MCP Server URL"),
      "https://walmart-mcp.example.com/mcp"
    );
    await user.type(
      screen.getByLabelText("Server Secret / Token"),
      "my-secret"
    );
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(onConfigSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        providers: expect.objectContaining({
          walmart: {
            endpointUrl: "https://walmart-mcp.example.com",
            uploadToken: "my-secret",
          },
        }),
      })
    );
    expect(await screen.findByText("Saved")).toBeTruthy();
  });
});
