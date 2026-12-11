// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsView } from "./SettingsView";
import * as storageMod from "@/lib/storage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SettingsView", () => {
  it("saves normalized URL, token, and multi-user accounts", async () => {
    const user = userEvent.setup();
    const saveSpy = vi.spyOn(storageMod, "saveConfig").mockResolvedValue();
    const onConfigSaved = vi.fn();

    render(
      <SettingsView
        config={storageMod.defaultExtensionConfig()}
        initialProvider="walmart"
        onConfigSaved={onConfigSaved}
        onBack={vi.fn()}
      />
    );

    await user.type(
      screen.getByLabelText("MCP Server URL"),
      "https://walmart-mcp.example.com/"
    );
    await user.type(screen.getByLabelText("Session Upload Token"), "my-secret");
    const accountsInput = screen.getByLabelText("Account(s)");
    await user.clear(accountsInput);
    await user.type(accountsInput, "alice, bob");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(onConfigSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        providers: expect.objectContaining({
          walmart: {
            endpointUrl: "https://walmart-mcp.example.com",
            uploadToken: "my-secret",
            defaultAccount: "alice",
            accounts: ["alice", "bob"],
          },
        }),
      })
    );
    expect(await screen.findByText("Saved")).toBeTruthy();
  });
});
