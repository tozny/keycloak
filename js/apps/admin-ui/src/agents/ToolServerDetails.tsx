// TozID: tool server detail page (TozID Agent Identity design, section 9.7).
import {
  FormSubmitButton,
  KeycloakDataTable,
  KeycloakSpinner,
  ListEmptyState,
  TextAreaControl,
  TextControl,
  useAlerts,
  useFetch,
} from "@keycloak/keycloak-ui-shared";
import {
  ActionGroup,
  AlertVariant,
  Button,
  ButtonVariant,
  DropdownItem,
  Form,
  Label,
  PageSection,
  Tab,
  TabTitleText,
  ToolbarItem,
} from "@patternfly/react-core";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useConfirmDialog } from "../components/confirm-dialog/ConfirmDialog";
import {
  RoutableTabs,
  useRoutableTab,
} from "../components/routable-tabs/RoutableTabs";
import { ViewHeader } from "../components/view-header/ViewHeader";
import { useRealm } from "../context/realm-context/RealmContext";
import { useParams } from "../utils/useParams";
import type { ToolPermission, ToolServer, TozAgentsClient } from "./api";
import { AgentsUnavailable, RiskLabel } from "./components";
import {
  toAgentDetails,
  toTools,
  toToolServerDetails,
  ToolServerTab,
} from "./routes";
import { ToolPermissionModal } from "./ToolPermissionModal";
import { useTozAgentsClient } from "./useTozAgentsClient";

type ToolServerParams = { realm: string; serverId: string; tab: ToolServerTab };

export default function ToolServerDetails() {
  const { t } = useTranslation();
  const { realm } = useRealm();
  const { serverId } = useParams<ToolServerParams>();
  const navigate = useNavigate();
  const { addAlert, addError } = useAlerts();
  const client = useTozAgentsClient();
  const [server, setServer] = useState<ToolServer>();
  const [key, setKey] = useState(0);
  const refresh = () => setKey(key + 1);
  const [editing, setEditing] = useState<ToolPermission | "new">();
  const [toDelete, setToDelete] = useState<ToolPermission>();

  useFetch(
    async () => (client ? client.getToolServer(serverId) : undefined),
    (server) => setServer(server),
    [client, serverId, key],
  );

  const useTab = (tab: ToolServerTab) =>
    useRoutableTab(toToolServerDetails({ realm, serverId, tab }));
  const permissionsTab = useTab("permissions");
  const agentsTab = useTab("agents");
  const settingsTab = useTab("settings");

  const [toggleDeleteServer, DeleteServerConfirm] = useConfirmDialog({
    titleKey: t("tozToolServerDeleteTitle", { name: server?.name }),
    messageKey: t("tozToolServerDeleteConfirm", {
      permissions: server?.permission_count ?? 0,
      agents: server?.agent_count ?? 0,
    }),
    continueButtonLabel: "delete",
    continueButtonVariant: ButtonVariant.danger,
    onConfirm: async () => {
      try {
        await client!.deleteToolServer(serverId);
        addAlert(t("tozToolServerDeleted"), AlertVariant.success);
        void navigate(toTools({ realm }));
      } catch (error) {
        addError("tozToolServerDeleteError", error);
      }
    },
  });

  // Deleting a permission removes it from every agent: list them first (design section 9.8).
  const [toggleDeletePermission, DeletePermissionConfirm] = useConfirmDialog({
    titleKey: t("tozPermissionDeleteTitle", { name: toDelete?.permission_id }),
    messageKey: toDelete?.agents?.length
      ? t("tozPermissionDeleteConfirmAgents", {
          agents: toDelete.agents.join(", "),
        })
      : t("tozPermissionDeleteConfirm"),
    continueButtonLabel: "delete",
    continueButtonVariant: ButtonVariant.danger,
    onConfirm: async () => {
      try {
        await client!.deleteToolPermission(serverId, toDelete!.permission_id);
        addAlert(t("tozPermissionDeleted"), AlertVariant.success);
        refresh();
      } catch (error) {
        addError("tozPermissionDeleteError", error);
      }
    },
  });

  if (!client) {
    return <AgentsUnavailable />;
  }
  if (!server) {
    return <KeycloakSpinner />;
  }

  const runImport = async () => {
    try {
      const result = await client.importToolPermissions(serverId);
      addAlert(
        t("tozToolServerImported", {
          created: result.created.length,
          skipped: result.skipped.length,
        }),
        result.created.length > 0 ? AlertVariant.success : AlertVariant.warning,
      );
      refresh();
    } catch (error) {
      addError("tozToolServerImportError", error);
    }
  };

  const permissions = server.permissions ?? [];
  const agentRows = Object.entries(
    permissions.reduce<Record<string, string[]>>((byAgent, permission) => {
      for (const agent of permission.agents ?? []) {
        (byAgent[agent] ??= []).push(permission.permission_id);
      }
      return byAgent;
    }, {}),
  ).map(([agentId, held]) => ({ agentId, permissions: held.join(", ") }));

  return (
    <>
      <DeleteServerConfirm />
      <DeletePermissionConfirm />
      {editing && (
        <ToolPermissionModal
          client={client}
          serverId={serverId}
          permission={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            refresh();
          }}
        />
      )}
      <ViewHeader
        titleKey={server.name}
        noTranslate
        subKey={server.url}
        dropdownItems={[
          <DropdownItem key="import" component="button" onClick={runImport}>
            {t("tozToolServerImportNow")}
          </DropdownItem>,
          <DropdownItem
            key="delete"
            component="button"
            onClick={toggleDeleteServer}
          >
            {t("delete")}
          </DropdownItem>,
        ]}
      />
      <PageSection variant="light" className="pf-v5-u-p-0">
        <RoutableTabs isBox mountOnEnter aria-label={t("tozToolServerDetails")}>
          <Tab
            id="permissions"
            title={<TabTitleText>{t("tozPermissions")}</TabTitleText>}
            {...permissionsTab}
          >
            <KeycloakDataTable<ToolPermission>
              key={`permissions-${key}`}
              loader={permissions}
              ariaLabelKey="tozPermissions"
              toolbarItem={
                <ToolbarItem>
                  <Button onClick={() => setEditing("new")}>
                    {t("tozPermissionCreate")}
                  </Button>
                </ToolbarItem>
              }
              actions={[
                {
                  title: t("edit"),
                  onRowClick: (permission) => setEditing(permission),
                },
                {
                  title: t("delete"),
                  onRowClick: (permission) => {
                    setToDelete(permission);
                    toggleDeletePermission();
                  },
                },
              ]}
              columns={[
                {
                  name: "name",
                  displayKey: "name",
                  cellRenderer: (permission) => (
                    <>
                      {permission.name}{" "}
                      {permission.needs_review && (
                        <Label color="orange">
                          {t("tozPermissionNeedsReview")}
                        </Label>
                      )}
                    </>
                  ),
                },
                {
                  name: "consent_text",
                  displayKey: "tozPermissionConsentText",
                },
                {
                  name: "risk",
                  displayKey: "tozRisk",
                  cellRenderer: (permission) => (
                    <RiskLabel risk={permission.risk} />
                  ),
                },
                {
                  name: "roles",
                  displayKey: "tozPermissionRoles",
                  cellRenderer: (permission) =>
                    permission.roles.length
                      ? permission.roles.join(", ")
                      : t("tozPermissionAnyone"),
                },
                {
                  name: "permission_id",
                  displayKey: "tozPermissionId",
                  cellRenderer: (permission) => (
                    <small>{permission.permission_id}</small>
                  ),
                },
              ]}
              emptyState={
                <ListEmptyState
                  message={t("tozPermissionsEmpty")}
                  instructions={t("tozPermissionsEmptyInstructions")}
                  primaryActionText={t("tozPermissionCreate")}
                  onPrimaryAction={() => setEditing("new")}
                />
              }
            />
          </Tab>
          <Tab
            id="agents"
            title={<TabTitleText>{t("tozAgents")}</TabTitleText>}
            {...agentsTab}
          >
            <KeycloakDataTable
              key={`agents-${key}`}
              loader={agentRows}
              ariaLabelKey="tozAgents"
              columns={[
                {
                  name: "agentId",
                  displayKey: "tozAgentId",
                  cellRenderer: (row) => (
                    <Link
                      to={toAgentDetails({
                        realm,
                        agentId: row.agentId,
                        tab: "tools",
                      })}
                    >
                      {row.agentId}
                    </Link>
                  ),
                },
                { name: "permissions", displayKey: "tozPermissions" },
              ]}
              emptyState={
                <p className="pf-v5-u-p-md">{t("tozToolServerNoAgents")}</p>
              }
            />
          </Tab>
          <Tab
            id="settings"
            title={<TabTitleText>{t("settings")}</TabTitleText>}
            {...settingsTab}
          >
            <ToolServerSettingsTab
              key={server.server_id}
              server={server}
              client={client}
              onSaved={refresh}
            />
          </Tab>
        </RoutableTabs>
      </PageSection>
    </>
  );
}

type SettingsForm = { name: string; description: string; url: string };

type ToolServerSettingsTabProps = {
  server: ToolServer;
  client: TozAgentsClient;
  onSaved: () => void;
};

// Its own component so the form is created together with its save button. A form created
// earlier, while the page still loads, misses the first change and leaves save disabled.
const ToolServerSettingsTab = ({
  server,
  client,
  onSaved,
}: ToolServerSettingsTabProps) => {
  const { t } = useTranslation();
  const { addAlert, addError } = useAlerts();
  const form = useForm<SettingsForm>({
    defaultValues: {
      name: server.name,
      description: server.description ?? "",
      url: server.url,
    },
  });

  const save = async (values: SettingsForm) => {
    try {
      await client.updateToolServer(server.server_id, {
        name: values.name,
        description: values.description,
      });
      form.reset(values);
      addAlert(t("tozToolServerSaved"), AlertVariant.success);
      onSaved();
    } catch (error) {
      addError("tozToolServerSaveError", error);
    }
  };

  return (
    <PageSection variant="light">
      <FormProvider {...form}>
        <Form isHorizontal onSubmit={form.handleSubmit(save)}>
          <TextControl
            name="name"
            label={t("name")}
            rules={{ required: t("required") }}
          />
          <TextAreaControl name="description" label={t("description")} />
          <TextControl
            name="url"
            label={t("tozToolServerUrl")}
            labelIcon={t("tozToolServerUrlPermanent")}
            isDisabled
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
