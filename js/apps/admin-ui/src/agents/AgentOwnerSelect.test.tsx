import { NetworkError } from "@keycloak/keycloak-admin-client";
import { ErrorBoundaryProvider, Help } from "@keycloak/keycloak-ui-shared";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { FormProvider, useForm, type UseFormReturn } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentOwnerSelect } from "./AgentOwnerSelect";

const mocks = vi.hoisted(() => ({
  users: { find: vi.fn(), findOne: vi.fn() },
  organizations: { listMembers: vi.fn(), getMember: vi.fn() },
  addAlert: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../admin-client", () => ({
  useAdminClient: () => ({ adminClient: mocks }),
}));
vi.mock("@keycloak/keycloak-ui-shared", async (original) => ({
  ...(await original<object>()),
  useAlerts: () => ({ addAlert: mocks.addAlert }),
}));

const alice = { id: "u-alice", username: "alice" };
const bob = { id: "u-bob", username: "bob" };
const agentUser = { id: "u-agent", username: "service-account-agent-x" };

const failure = (status: number) =>
  new NetworkError("failed", {
    response: new Response(null, { status }),
    responseData: {},
  });

type Values = { owner: string[]; organization: string };
let form: UseFormReturn<Values>;

const TestForm = ({ values }: { values: Values }) => {
  form = useForm<Values>({ defaultValues: values });
  return (
    <ErrorBoundaryProvider>
      <FormProvider {...form}>
        <Help>
          <AgentOwnerSelect helpText="help" />
        </Help>
      </FormProvider>
    </ErrorBoundaryProvider>
  );
};

const show = async (values: Values) => {
  render(<TestForm values={values} />);
  // Lets the first loads finish.
  await act(() => Promise.resolve());
};
const choose = (organization: string) =>
  act(async () => form.setValue("organization", organization));

describe("AgentOwnerSelect", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.users.find.mockResolvedValue([alice, bob]);
    mocks.users.findOne.mockImplementation(async ({ id }) =>
      [alice, bob].find((user) => user.id === id),
    );
    mocks.organizations.listMembers.mockResolvedValue([bob, agentUser]);
    mocks.organizations.getMember.mockResolvedValue(bob);
  });
  afterEach(cleanup);

  it("offers every user without an organization", async () => {
    await show({ owner: [], organization: "" });
    fireEvent.click(screen.getByRole("combobox"));
    expect(await screen.findByText("alice")).toBeTruthy();
    expect(screen.getByText("bob")).toBeTruthy();
    expect(mocks.organizations.listMembers).not.toHaveBeenCalled();
  });

  it("offers only people in the chosen organization, not its agents", async () => {
    await show({ owner: [], organization: "" });
    await choose("org-a");
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("bob"));
    expect(form.getValues("owner")).toEqual(["u-bob"]);
    expect(screen.queryByText("alice")).toBeNull();
    expect(screen.queryByText(agentUser.username)).toBeNull();
    expect(mocks.organizations.listMembers).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: "org-a", first: 0 }),
    );
  });

  it("clears an owner who isn't in the newly chosen organization", async () => {
    mocks.organizations.getMember.mockRejectedValue(failure(404));
    await show({ owner: ["u-alice"], organization: "" });
    expect(await screen.findByDisplayValue("alice")).toBeTruthy();
    await choose("org-a");
    await waitFor(() => expect(form.getValues("owner")).toEqual([]));
    expect(screen.queryByDisplayValue("alice")).toBeNull();
    expect(mocks.addAlert).toHaveBeenCalledOnce();
  });

  it("keeps an owner who is in the newly chosen organization", async () => {
    await show({ owner: ["u-bob"], organization: "" });
    await choose("org-a");
    expect(mocks.organizations.getMember).toHaveBeenCalledOnce();
    expect(form.getValues("owner")).toEqual(["u-bob"]);
    expect(await screen.findByDisplayValue("bob")).toBeTruthy();
  });

  it("leaves the saved owner alone when the page opens", async () => {
    mocks.organizations.getMember.mockRejectedValue(failure(404));
    await show({ owner: ["u-alice"], organization: "org-a" });
    expect(form.getValues("owner")).toEqual(["u-alice"]);
    expect(mocks.organizations.getMember).not.toHaveBeenCalled();
  });

  it("offers every user when the admin may not see the organization", async () => {
    mocks.organizations.getMember.mockRejectedValue(failure(403));
    mocks.organizations.listMembers.mockRejectedValue(failure(403));
    await show({ owner: ["u-alice"], organization: "" });
    await choose("org-a");
    expect(form.getValues("owner")).toEqual(["u-alice"]);
    fireEvent.click(screen.getByRole("combobox"));
    expect(await screen.findByText("bob")).toBeTruthy();
  });
});
