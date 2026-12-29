// TozID: agent detail page (TozID Agent Identity design, sections 8.1, 9.7 and 12).
import {
  FormSubmitButton,
  KeycloakDataTable,
  KeycloakSpinner,
  SelectControl,
  SelectVariant,
  TextAreaControl,
  TextControl,
  useAlerts,
  useFetch,
} from "@keycloak/keycloak-ui-shared";
import {
  ActionGroup,
  Alert,
  AlertVariant,
  Button,
  ButtonVariant,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  DropdownItem,
  Form,
  FormSection,
  PageSection,
  Tab,
  TabTitleText,
} from "@patternfly/react-core";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useConfirmDialog } from "../components/confirm-dialog/ConfirmDialog";
import {
  RoutableTabs,
  useRoutableTab,
} from "../components/routable-tabs/RoutableTabs";
import { ViewHeader } from "../components/view-header/ViewHeader";
import { useRealm } from "../context/realm-context/RealmContext";
import { emailRegexPattern } from "../util";
import { useParams } from "../utils/useParams";
import type {
  Agent,
  AgentPermissions,
  AuditEvent,
  ToolPermission,
  TozAgentsClient,
} from "./api";
import { AgentOrganizationSelect } from "./AgentOrganizationSelect";
import { AgentOwnerSelect } from "./AgentOwnerSelect";
import {
  AgentStatusLabel,
  AgentsUnavailable,
  formatDate,
  RiskLabel,
} from "./components";
import { useRolesAndGroups } from "./CreateAgent";
import {
  fromKeySource,
  KeySourceFields,
  KeySourceFormValues,
  toKeySource,
} from "./KeySourceFields";
import { AgentTab, toAgentDetails, toAgents } from "./routes";
import { useTozAgentsClient } from "./useTozAgentsClient";

type AgentParams = { realm: string; agentId: string; tab: AgentTab };

export default function AgentDetails() {
  const { t } = useTranslation();
  const { realm } = useRealm();
  const { agentId } = useParams<AgentParams>();
  const navigate = useNavigate();
  const { addAlert, addError } = useAlerts();
  const client = useTozAgentsClient();
  const [agent, setAgent] = useState<Agent>();
  const [key, setKey] = useState(0);
  const refresh = () => setKey(key + 1);

  useFetch(
    async () => (client ? client.getAgent(agentId) : undefined),
    (agent) => setAgent(agent),
    [client, agentId, key],
  );

  const useTab = (tab: AgentTab) =>
    useRoutableTab(toAgentDetails({ realm, agentId, tab }));
  const detailsTab = useTab("details");
  const keysTab = useTab("keys");
  const toolsTab = useTab("tools");
  const activityTab = useTab("activity");

  const [toggleDeleteDialog, DeleteConfirm] = useConfirmDialog({
    titleKey: t("tozAgentDeleteTitle", { name: agent?.name }),
    messageKey: t("tozAgentDeleteConfirm"),
    continueButtonLabel: "delete",
    continueButtonVariant: ButtonVariant.danger,
    onConfirm: async () => {
      try {
        await client!.deleteAgent(agentId);
        addAlert(t("tozAgentDeleted"), AlertVariant.success);
        void navigate(toAgents({ realm }));
      } catch (error) {
        addError("tozAgentDeleteError", error);
      }
    },
  });

  if (!client) {
    return <AgentsUnavailable />;
  }
  if (!agent) {
    return <KeycloakSpinner />;
  }

  const suspended = agent.status === "suspended";
  const toggleSuspended = async () => {
    try {
      if (suspended) {
        await client.resumeAgent(agentId);
        addAlert(t("tozAgentResumed"), AlertVariant.success);
      } else {
        await client.suspendAgent(agentId);
        addAlert(t("tozAgentSuspended"), AlertVariant.success);
      }
      refresh();
    } catch (error) {
      addError("tozAgentStatusError", error);
    }
  };

  return (
    <>
      <DeleteConfirm />
      <ViewHeader
        titleKey={agent.name || agent.agent_id}
        noTranslate
        subKey={agent.description}
        badges={[
          { id: "status", text: <AgentStatusLabel status={agent.status} /> },
        ]}
        dropdownItems={[
          <DropdownItem
            key="suspend"
            component="button"
            isDisabled={agent.status === "provisioning"}
            onClick={toggleSuspended}
          >
            {suspended ? t("tozAgentResume") : t("tozAgentSuspend")}
          </DropdownItem>,
          <DropdownItem
            key="delete"
            component="button"
            onClick={toggleDeleteDialog}
          >
            {t("delete")}
          </DropdownItem>,
        ]}
      />
      {agent.owner_status === "ineligible" && (
        <Alert
          variant="warning"
          isInline
          title={t("tozAgentOwnerIneligible")}
        />
      )}
      <PageSection variant="light" className="pf-v5-u-p-0">
        <RoutableTabs isBox mountOnEnter aria-label={t("tozAgentDetails")}>
          <Tab
            id="details"
            title={<TabTitleText>{t("details")}</TabTitleText>}
            {...detailsTab}
          >
            <AgentDetailsTab agent={agent} client={client} onSaved={setAgent} />
          </Tab>
          <Tab
            id="keys"
            title={<TabTitleText>{t("tozAgentKeys")}</TabTitleText>}
            {...keysTab}
          >
            <AgentKeysTab agent={agent} client={client} onSaved={setAgent} />
          </Tab>
          <Tab
            id="tools"
            title={<TabTitleText>{t("tozTools")}</TabTitleText>}
            {...toolsTab}
          >
            <AgentToolsTab agent={agent} client={client} />
          </Tab>
          <Tab
            id="activity"
            title={<TabTitleText>{t("tozAgentActivity")}</TabTitleText>}
            {...activityTab}
          >
            <AgentActivityTab agentId={agent.agent_id} client={client} />
          </Tab>
        </RoutableTabs>
      </PageSection>
    </>
  );
}

type TabProps = {
  agent: Agent;
  client: TozAgentsClient;
  onSaved?: (agent: Agent) => void;
};

type DetailsForm = {
  name: string;
  description: string;
  email: string;
  owner: string[];
  organization: string;
  roles: string[];
  groups: string[];
  encryptionPublicKey: string;
};

const AgentDetailsTab = ({ agent, client, onSaved }: TabProps) => {
  const { t } = useTranslation();
  const { addAlert, addError } = useAlerts();
  const { roles, groups } = useRolesAndGroups();
  const toForm = (agent: Agent): DetailsForm => ({
    name: agent.name,
    description: agent.description ?? "",
    email: agent.email ?? "",
    owner: agent.owner ? [agent.owner] : [],
    organization: agent.organization_id ?? "",
    roles: agent.roles ?? [],
    groups: (agent.groups ?? []).filter((path) => path !== "/agents"),
    encryptionPublicKey: agent.encryption_public_key ?? "",
  });
  const form = useForm<DetailsForm>({
    mode: "onChange",
    defaultValues: toForm(agent),
  });

  const save = async (values: DetailsForm) => {
    try {
      const updated = await client.updateAgent(agent.agent_id, {
        name: values.name,
        description: values.description,
        email: values.email,
        owner: values.owner[0],
        // Left out unless changed, so saving other fields never touches membership.
        organization_id:
          values.organization !== (agent.organization_id ?? "")
            ? values.organization
            : undefined,
        roles: values.roles,
        groups: values.groups,
        encryption_public_key: values.encryptionPublicKey,
      });
      form.reset(toForm(updated));
      onSaved?.(updated);
      addAlert(t("tozAgentSaved"), AlertVariant.success);
    } catch (error) {
      addError("tozAgentSaveError", error);
    }
  };

  const facts: [string, string][] = [
    ["tozAgentId", agent.agent_id],
    ["tozAgentPrincipalId", agent.principal_id],
    ["tozAgentOwnerCurrent", agent.owner_username || agent.owner],
    ["tozAgentCreatedBy", agent.created_by || "—"],
    ["tozCreated", formatDate(agent.created_at)],
    ["tozAgentLastUsed", formatDate(agent.last_used_at)],
  ];

  return (
    <PageSection variant="light">
      <DescriptionList isHorizontal className="pf-v5-u-mb-lg">
        {facts.map(([label, value]) => (
          <DescriptionListGroup key={label}>
            <DescriptionListTerm>{t(label)}</DescriptionListTerm>
            <DescriptionListDescription>{value}</DescriptionListDescription>
          </DescriptionListGroup>
        ))}
      </DescriptionList>
      <FormProvider {...form}>
        <Form isHorizontal onSubmit={form.handleSubmit(save)}>
          <TextControl
            name="name"
            label={t("name")}
            rules={{ required: t("required") }}
          />
          <TextAreaControl name="description" label={t("description")} />
          <TextControl
            name="email"
            type="email"
            label={t("email")}
            labelIcon={t("tozAgentEmailHelp")}
            rules={{
              pattern: {
                value: emailRegexPattern,
                message: t("emailInvalid"),
              },
            }}
          />
          <AgentOrganizationSelect
            name="organization"
            current={
              agent.organization_id
                ? {
                    id: agent.organization_id,
                    name: agent.organization_name || agent.organization_id,
                  }
                : undefined
            }
          />
          <AgentOwnerSelect helpText={t("tozAgentOwnerTransferHelp")} />
          <SelectControl
            name="roles"
            label={t("tozAgentRoles")}
            labelIcon={t("tozAgentRolesHelp")}
            variant={SelectVariant.typeaheadMulti}
            controller={{ defaultValue: [] }}
            options={roles}
          />
          <SelectControl
            name="groups"
            label={t("tozAgentGroups")}
            labelIcon={t("tozAgentGroupsHelp")}
            variant={SelectVariant.typeaheadMulti}
            controller={{ defaultValue: [] }}
            options={groups}
          />
          <TextAreaControl
            name="encryptionPublicKey"
            label={t("tozAgentEncryptionKey")}
            labelIcon={t("tozAgentEncryptionKeyHelp")}
            rows={3}
          />
          <ActionGroup>
            <FormSubmitButton formState={form.formState}>
              {t("save")}
            </FormSubmitButton>
            <Button variant="link" onClick={() => form.reset(toForm(agent))}>
              {t("revert")}
            </Button>
          </ActionGroup>
        </Form>
      </FormProvider>
    </PageSection>
  );
};

const AgentKeysTab = ({ agent, client, onSaved }: TabProps) => {
  const { t } = useTranslation();
  const { addAlert, addError } = useAlerts();
  const form = useForm<{ keySource: KeySourceFormValues }>({
    defaultValues: {
      keySource: fromKeySource(agent.key_source, agent.signing_alg),
    },
  });

  const save = async ({ keySource }: { keySource: KeySourceFormValues }) => {
    let converted;
    try {
      converted = toKeySource(keySource);
    } catch {
      addAlert(t("tozAgentKeysJsonInvalid"), AlertVariant.danger);
      return;
    }
    try {
      const updated = await client.setAgentKeys(
        agent.agent_id,
        converted.keySource,
        converted.signingAlg,
      );
      form.reset({
        keySource: fromKeySource(updated.key_source, updated.signing_alg),
      });
      onSaved?.(updated);
      addAlert(t("tozAgentKeysSaved"), AlertVariant.success);
    } catch (error) {
      addError("tozAgentKeysSaveError", error);
    }
  };

  return (
    <PageSection variant="light">
      <Alert
        variant="info"
        isInline
        title={t("tozAgentKeysExplain")}
        className="pf-v5-u-mb-md"
      />
      <FormProvider {...form}>
        <Form isHorizontal onSubmit={form.handleSubmit(save)}>
          <KeySourceFields
            name="keySource"
            hostedJwksUrl={
              agent.key_source?.type === "tozid_hosted"
                ? agent.key_source.jwks_url
                : undefined
            }
          />
          <ActionGroup>
            <FormSubmitButton formState={form.formState}>
              {t("save")}
            </FormSubmitButton>
          </ActionGroup>
        </Form>
      </FormProvider>
    </PageSection>
  );
};

const AgentToolsTab = ({ agent, client }: TabProps) => {
  const { t } = useTranslation();
  const { addAlert, addError } = useAlerts();
  const [permissions, setPermissions] = useState<AgentPermissions>();
  const [allPermissions, setAllPermissions] = useState<ToolPermission[]>([]);
  const [key, setKey] = useState(0);
  const form = useForm<{ permissions: string[] }>({
    defaultValues: { permissions: [] },
  });

  useFetch(
    () =>
      Promise.all([
        client.getAgentPermissions(agent.agent_id),
        client.listAllToolPermissions(),
      ]),
    ([held, all]) => {
      setPermissions(held);
      setAllPermissions(all);
      form.reset({
        permissions: held.tool_servers.flatMap((server) =>
          server.permissions.map((permission) => permission.permission_id),
        ),
      });
    },
    [agent.agent_id, key],
  );

  const save = async ({ permissions: wanted }: { permissions: string[] }) => {
    try {
      const pendingBefore = new Set(
        permissions?.pending_approval.map((approval) => approval.permission_id),
      );
      const updated = await client.setAgentPermissions(agent.agent_id, wanted);
      const newlyPending = updated.pending_approval
        .map((approval) => approval.permission_id)
        .filter((permission) => !pendingBefore.has(permission));
      addAlert(t("tozAgentPermissionsSaved"), AlertVariant.success);
      if (newlyPending.length > 0) {
        addAlert(
          t("tozAgentPermissionsPending", {
            permissions: newlyPending.join(", "),
          }),
          AlertVariant.info,
        );
      }
      setKey(key + 1);
    } catch (error) {
      addError("tozAgentPermissionsSaveError", error);
    }
  };

  const decide = async (approvalId: number, decision: "approve" | "reject") => {
    try {
      await client.decideApproval(agent.agent_id, approvalId, decision);
      addAlert(
        t(decision === "approve" ? "tozAgentApproved" : "tozAgentRejected"),
        AlertVariant.success,
      );
      setKey(key + 1);
    } catch (error) {
      addError("tozAgentDecisionError", error);
    }
  };

  if (!permissions) {
    return <KeycloakSpinner />;
  }

  return (
    <PageSection variant="light">
      {permissions.pending_approval.length > 0 && (
        <FormSection
          title={t("tozAgentPendingApproval")}
          className="pf-v5-u-mb-lg"
        >
          <Alert
            variant="info"
            isInline
            title={t("tozAgentPendingApprovalExplain")}
          />
          <KeycloakDataTable
            key={`pending-${key}`}
            loader={permissions.pending_approval}
            ariaLabelKey="tozAgentPendingApproval"
            columns={[
              { name: "permission_id", displayKey: "tozPermissionId" },
              { name: "requested_by", displayKey: "tozAgentRequestedBy" },
              {
                name: "created_at",
                displayKey: "tozCreated",
                cellRenderer: (row) => formatDate(row.created_at),
              },
              {
                name: "id",
                displayKey: "action",
                cellRenderer: (row) => (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => decide(row.id, "approve")}
                    >
                      {t("tozAgentApprove")}
                    </Button>{" "}
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => decide(row.id, "reject")}
                    >
                      {t("tozAgentReject")}
                    </Button>
                  </>
                ),
              },
            ]}
          />
        </FormSection>
      )}
      <FormSection title={t("tozAgentHeldPermissions")}>
        <KeycloakDataTable
          key={`held-${key}`}
          loader={permissions.tool_servers.flatMap((server) =>
            server.permissions.map((permission) => ({
              ...permission,
              server: server.name,
            })),
          )}
          ariaLabelKey="tozAgentHeldPermissions"
          columns={[
            { name: "server", displayKey: "tozToolServer" },
            { name: "name", displayKey: "name" },
            { name: "permission_id", displayKey: "tozPermissionId" },
            {
              name: "risk",
              displayKey: "tozRisk",
              cellRenderer: (row) => <RiskLabel risk={row.risk} />,
            },
          ]}
          emptyState={
            <p className="pf-v5-u-p-md">{t("tozAgentNoPermissions")}</p>
          }
        />
      </FormSection>
      <FormProvider {...form}>
        <Form
          isHorizontal
          onSubmit={form.handleSubmit(save)}
          className="pf-v5-u-mt-lg"
        >
          <SelectControl
            name="permissions"
            label={t("tozAgentPermissions")}
            labelIcon={t("tozAgentPermissionsHelp")}
            variant={SelectVariant.typeaheadMulti}
            controller={{ defaultValue: [] }}
            options={allPermissions.map((permission) => ({
              key: permission.permission_id,
              value: `${permission.permission_id} (${t(`tozRisk.${permission.risk}`)})`,
            }))}
          />
          <ActionGroup>
            {/* The form has no rules, and it's created before this button shows, so isValid
                starts out false. Without allowInvalid the button would stop there and never
                read isDirty, and react-hook-form only tracks what has been read. */}
            <FormSubmitButton formState={form.formState} allowInvalid>
              {t("save")}
            </FormSubmitButton>
          </ActionGroup>
        </Form>
      </FormProvider>
    </PageSection>
  );
};

const AgentActivityTab = ({
  agentId,
  client,
}: {
  agentId: string;
  client: TozAgentsClient;
}) => {
  const { addError } = useAlerts();
  const loader = async () => {
    try {
      return await client.listAgentEvents(agentId, 200);
    } catch (error) {
      addError("tozAgentActivityError", error);
      return [];
    }
  };
  return (
    <PageSection variant="light" className="pf-v5-u-p-0">
      <KeycloakDataTable<AuditEvent>
        loader={loader}
        ariaLabelKey="tozAgentActivity"
        columns={[
          {
            name: "created_at",
            displayKey: "time",
            cellRenderer: (event) => formatDate(event.created_at),
          },
          { name: "action", displayKey: "tozAgentAction" },
          { name: "caller", displayKey: "tozAgentCaller" },
          { name: "result", displayKey: "tozAgentResult" },
          { name: "detail", displayKey: "details" },
        ]}
      />
    </PageSection>
  );
};
