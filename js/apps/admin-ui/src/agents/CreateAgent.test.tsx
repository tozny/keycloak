import { ErrorBoundaryProvider, Help } from "@keycloak/keycloak-ui-shared";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateAgent from "./CreateAgent";

const mocks = vi.hoisted(() => ({
  client: { createAgent: vi.fn(), listAllToolPermissions: vi.fn() },
  adminClient: { roles: { find: vi.fn() }, groups: { find: vi.fn() } },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@keycloak/keycloak-ui-shared", async (original) => ({
  ...(await original<object>()),
  useAlerts: () => ({ addAlert: vi.fn(), addError: vi.fn() }),
}));
vi.mock("../admin-client", () => ({
  useAdminClient: () => ({ adminClient: mocks.adminClient }),
}));
vi.mock("../context/realm-context/RealmContext", () => ({
  useRealm: () => ({ realm: "test" }),
}));
vi.mock("../components/view-header/ViewHeader", () => ({
  ViewHeader: () => null,
}));
vi.mock("./AgentOrganizationSelect", () => ({
  AgentOrganizationSelect: () => null,
}));
vi.mock("./AgentOwnerSelect", () => ({ AgentOwnerSelect: () => null }));
vi.mock("./KeySourceFields", () => ({
  keySourceDefaults: {},
  KeySourceFields: () => null,
  toKeySource: () => ({ keySource: { type: "tozid_hosted" } }),
}));
vi.mock("./useTozAgentsClient", () => ({
  useTozAgentsClient: () => mocks.client,
}));

const enter = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
const suggestedId = () => screen.getByTestId("suggestedAgentId").textContent;
const submitButton = () =>
  screen.getByTestId<HTMLButtonElement>("createAgentSubmit");
const expectCreatedWith = async (agentId: string) => {
  await waitFor(() => expect(submitButton().disabled).toBe(false));
  fireEvent.click(submitButton());
  await waitFor(() =>
    expect(mocks.client.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ agent_id: agentId }),
    ),
  );
};

describe("CreateAgent agent ID", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    mocks.client.listAllToolPermissions.mockResolvedValue([]);
    mocks.client.createAgent.mockResolvedValue({ agent_id: "agent-x" });
    mocks.adminClient.roles.find.mockResolvedValue([]);
    mocks.adminClient.groups.find.mockResolvedValue([]);
    render(
      <ErrorBoundaryProvider>
        <Help>
          <MemoryRouter>
            <CreateAgent />
          </MemoryRouter>
        </Help>
      </ErrorBoundaryProvider>,
    );
    await act(() => Promise.resolve());
  });
  afterEach(cleanup);

  it("is made from the name without asking for it", async () => {
    expect(suggestedId()).toBe("tozAgentIdFromName");
    enter("name", "Planner Bot");
    expect(suggestedId()).toBe("agent-planner-bot");
    expect(screen.queryByTestId("agentId")).toBeNull();
    await expectCreatedWith("agent-planner-bot");
  });

  it.each([
    ["Agent Planner", "agent-planner"],
    ["Agent", "agent-agent"],
    ["\u00c9quipe #1", "agent-equipe-1"],
    ["a".repeat(47) + " b", `agent-${"a".repeat(47)}`],
  ])("makes a valid ID from %j", (name, id) => {
    enter("name", name);
    expect(suggestedId()).toBe(id);
  });

  it("can be edited, and then no longer follows the name", async () => {
    enter("name", "Planner");
    fireEvent.click(screen.getByTestId("editAgentId"));
    expect(screen.getByTestId<HTMLInputElement>("agentId").value).toBe(
      "agent-planner",
    );
    enter("agentId", "Not valid");
    await screen.findByText("tozAgentIdInvalid");
    enter("agentId", "agent-planner-2");
    enter("name", "Scheduler");
    await expectCreatedWith("agent-planner-2");
  });

  it("is asked for when the name can't make one", async () => {
    enter("name", "\u4f1a\u8b70");
    await waitFor(() => expect(submitButton().disabled).toBe(true));
    enter("agentId", "meetings");
    await expectCreatedWith("meetings");
  });

  it("goes back to the name's ID when the field was left empty", async () => {
    enter("name", "\u4f1a\u8b70");
    enter("agentId", "m");
    enter("agentId", "");
    await screen.findByText("required");
    enter("name", "Meetings");
    expect(suggestedId()).toBe("agent-meetings");
    await expectCreatedWith("agent-meetings");
  });
});
