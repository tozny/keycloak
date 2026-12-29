import { ErrorBoundaryProvider, Help } from "@keycloak/keycloak-ui-shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentOrganizationSelect } from "./AgentOrganizationSelect";

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  realm: { organizationsEnabled: true },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../admin-client", () => ({
  useAdminClient: () => ({
    adminClient: { organizations: { find: mocks.find } },
  }),
}));
vi.mock("../context/realm-context/RealmContext", () => ({
  useRealm: () => ({ realmRepresentation: mocks.realm }),
}));
vi.mock("../utils/useIsFeatureEnabled", () => ({
  default: () => () => true,
  Feature: { Organizations: "ORGANIZATION" },
}));

const acme = { id: "org-a", name: "acme" };

const TestForm = ({ current }: { current?: typeof acme }) => {
  const form = useForm({ defaultValues: { organization: current?.id ?? "" } });
  return (
    <ErrorBoundaryProvider>
      <FormProvider {...form}>
        <Help>
          <AgentOrganizationSelect name="organization" current={current} />
        </Help>
        <output data-testid="value">{form.watch("organization")}</output>
      </FormProvider>
    </ErrorBoundaryProvider>
  );
};

const value = () => screen.getByTestId("value").textContent;

describe("AgentOrganizationSelect", () => {
  beforeEach(() => {
    mocks.realm.organizationsEnabled = true;
    mocks.find.mockReset().mockResolvedValue([
      { ...acme, enabled: true },
      { id: "org-g", name: "globex", enabled: true },
      { id: "org-d", name: "dormant", enabled: false },
    ]);
  });
  afterEach(cleanup);

  it("is hidden, and loads nothing, when the realm has no organizations", () => {
    mocks.realm.organizationsEnabled = false;
    render(<TestForm />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("offers enabled organizations and stores the chosen ID", async () => {
    render(<TestForm />);
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("globex"));
    expect(value()).toBe("org-g");
    expect(screen.queryByText("dormant")).toBeNull();
  });

  it("shows and clears the current organization when none can be loaded", async () => {
    mocks.find.mockRejectedValue(new Error("403"));
    render(<TestForm current={acme} />);
    expect(await screen.findByDisplayValue("acme")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Clear input value"));
    expect(value()).toBe("");
  });
});
