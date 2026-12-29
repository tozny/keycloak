import { ErrorBoundaryProvider, Help } from "@keycloak/keycloak-ui-shared";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ToolServerDetails from "./ToolServerDetails";

const mocks = vi.hoisted(() => ({
  client: { getToolServer: vi.fn(), updateToolServer: vi.fn() },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@keycloak/keycloak-ui-shared", async (original) => ({
  ...(await original<object>()),
  useAlerts: () => ({ addAlert: vi.fn(), addError: vi.fn() }),
}));
vi.mock("../context/realm-context/RealmContext", () => ({
  useRealm: () => ({ realm: "test" }),
}));
vi.mock("../context/server-info/ServerInfoProvider", () => ({
  useServerInfo: () => ({ componentTypes: {} }),
}));
vi.mock("../context/access/Access", () => ({
  useAccess: () => ({ hasAccess: () => true }),
}));
vi.mock("../components/view-header/ViewHeader", () => ({
  ViewHeader: () => null,
}));
vi.mock("./ToolPermissionModal", () => ({ ToolPermissionModal: () => null }));
vi.mock("./useTozAgentsClient", () => ({
  useTozAgentsClient: () => mocks.client,
}));

const server = {
  server_id: "tool-files",
  name: "Files",
  description: "Shared files",
  url: "https://files.example.com",
  permission_count: 0,
  agent_count: 0,
  permissions: [],
};

const showSettings = async () => {
  render(
    <ErrorBoundaryProvider>
      <Help>
        <MemoryRouter initialEntries={["/test/tools/tool-files/settings"]}>
          <Routes>
            <Route
              path="/:realm/tools/:serverId/:tab"
              element={<ToolServerDetails />}
            />
          </Routes>
        </MemoryRouter>
      </Help>
    </ErrorBoundaryProvider>,
  );
  await screen.findByDisplayValue("Files");
  await act(() => Promise.resolve());
};
const saveButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "save" });
const change = (from: string, to: string) =>
  act(async () => {
    fireEvent.change(screen.getByDisplayValue(from), { target: { value: to } });
  });

describe("ToolServerDetails settings tab", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.client.getToolServer.mockResolvedValue(server);
  });
  afterEach(cleanup);

  it("enables save after a single change", async () => {
    await showSettings();
    expect(saveButton().disabled).toBe(true);
    expect(screen.getByDisplayValue(server.url)).toBeTruthy();
    await change("Files", "Documents");
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  it("keeps save disabled without a name", async () => {
    await showSettings();
    await change("Files", "");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(saveButton().disabled).toBe(true);
  });

  it("saves, then enables save again for the next change", async () => {
    const renamed = { ...server, name: "Documents" };
    mocks.client.updateToolServer.mockResolvedValue(renamed);
    await showSettings();
    await change("Files", "Documents");
    await waitFor(() => expect(saveButton().disabled).toBe(false));

    mocks.client.getToolServer.mockResolvedValue(renamed);
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mocks.client.updateToolServer).toHaveBeenCalledWith("tool-files", {
        name: "Documents",
        description: "Shared files",
      }),
    );
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(screen.getByDisplayValue("Documents")).toBeTruthy();

    await change("Shared files", "Team files");
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });
});
