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
import AgentDetails from "./AgentDetails";

const mocks = vi.hoisted(() => ({
  client: {
    getAgent: vi.fn(),
    getAgentPermissions: vi.fn(),
    listAllToolPermissions: vi.fn(),
    setAgentPermissions: vi.fn(),
    updateAgent: vi.fn(),
  },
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
vi.mock("./CreateAgent", () => ({
  useRolesAndGroups: () => ({ roles: [], groups: [] }),
}));
vi.mock("./AgentOrganizationSelect", () => ({
  AgentOrganizationSelect: () => null,
}));
vi.mock("./AgentOwnerSelect", () => ({ AgentOwnerSelect: () => null }));
vi.mock("./useTozAgentsClient", () => ({
  useTozAgentsClient: () => mocks.client,
}));

const permission = (id: string) => ({
  permission_id: id,
  server_id: "files",
  name: id,
  consent_text: id,
  risk: "low",
  roles: [],
  needs_review: false,
});
const held = (...ids: string[]) => ({
  tool_servers: ids.length
    ? [
        {
          server_id: "files",
          name: "Files",
          url: "https://files.example.com",
          permissions: ids.map(permission),
        },
      ]
    : [],
  pending_approval: [],
});

const show = (tab: string) =>
  render(
    <ErrorBoundaryProvider>
      <Help>
        <MemoryRouter initialEntries={[`/test/agents/bot/${tab}`]}>
          <Routes>
            <Route
              path="/:realm/agents/:agentId/:tab"
              element={<AgentDetails />}
            />
          </Routes>
        </MemoryRouter>
      </Help>
    </ErrorBoundaryProvider>,
  );
const showTools = async () => {
  show("tools");
  await screen.findByRole("combobox");
  await act(() => Promise.resolve());
};
const saveButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "save" });
const pick = async (id: string) => {
  if (screen.queryAllByRole("option").length === 0) {
    fireEvent.click(screen.getByRole("combobox"));
  }
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(id) }));
  await act(() => Promise.resolve());
};

describe("AgentDetails tools tab", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.client.getAgent.mockResolvedValue({
      agent_id: "bot",
      name: "Bot",
      principal_id: "p",
      owner: "u",
      risk_tier: "low",
      status: "active",
    });
    mocks.client.getAgentPermissions.mockResolvedValue(held());
    mocks.client.listAllToolPermissions.mockResolvedValue([
      permission("files:read"),
      permission("files:write"),
    ]);
  });
  afterEach(cleanup);

  it("enables save after the first tool is selected", async () => {
    await showTools();
    expect(saveButton().disabled).toBe(true);
    await pick("files:read");
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  it("enables save again for a change made after saving", async () => {
    mocks.client.setAgentPermissions.mockResolvedValue(held("files:read"));
    await showTools();
    await pick("files:read");
    await waitFor(() => expect(saveButton().disabled).toBe(false));

    mocks.client.getAgentPermissions.mockResolvedValue(held("files:read"));
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mocks.client.setAgentPermissions).toHaveBeenCalledWith("bot", [
        "files:read",
      ]),
    );
    await waitFor(() => expect(saveButton().disabled).toBe(true));

    await pick("files:write");
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });
});

describe("AgentDetails details tab", () => {
  const agent = {
    agent_id: "bot",
    name: "Bot",
    principal_id: "p",
    email: "bot@example.com",
    owner: "u",
    risk_tier: "low",
    status: "active",
  };
  const emailField = () => screen.findByTestId<HTMLInputElement>("email");
  const enterEmail = async (value: string) =>
    fireEvent.change(await emailField(), { target: { value } });

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.client.getAgent.mockResolvedValue(agent);
  });
  afterEach(cleanup);

  it.each(["planner@example.com", ""])("saves the email %j", async (email) => {
    mocks.client.updateAgent.mockResolvedValue({ ...agent, email });
    show("details");
    expect((await emailField()).value).toBe("bot@example.com");
    await enterEmail(email);
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mocks.client.updateAgent).toHaveBeenCalledWith(
        "bot",
        expect.objectContaining({ email }),
      ),
    );
  });

  it("refuses an invalid email", async () => {
    show("details");
    await enterEmail("not-an-email");
    await screen.findByText("emailInvalid");
    expect(saveButton().disabled).toBe(true);
  });
});
