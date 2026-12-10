// TozID: Tools area, the list of tool servers (TozID Agent Identity design, section 9.7).
import {
  KeycloakDataTable,
  ListEmptyState,
  useAlerts,
} from "@keycloak/keycloak-ui-shared";
import {
  AlertVariant,
  Button,
  ButtonVariant,
  PageSection,
  ToolbarItem,
} from "@patternfly/react-core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { useConfirmDialog } from "../components/confirm-dialog/ConfirmDialog";
import { ViewHeader } from "../components/view-header/ViewHeader";
import { useRealm } from "../context/realm-context/RealmContext";
import type { ToolServer } from "./api";
import { AgentsUnavailable } from "./components";
import { toCreateToolServer, toToolServerDetails } from "./routes";
import { useTozAgentsClient } from "./useTozAgentsClient";

export default function ToolsSection() {
  const { t } = useTranslation();
  const { realm } = useRealm();
  const navigate = useNavigate();
  const { addAlert, addError } = useAlerts();
  const client = useTozAgentsClient();
  const [key, setKey] = useState(0);
  const [selected, setSelected] = useState<ToolServer>();

  const [toggleDeleteDialog, DeleteConfirm] = useConfirmDialog({
    titleKey: t("tozToolServerDeleteTitle", { name: selected?.name }),
    messageKey: t("tozToolServerDeleteConfirm", {
      permissions: selected?.permission_count ?? 0,
      agents: selected?.agent_count ?? 0,
    }),
    continueButtonLabel: "delete",
    continueButtonVariant: ButtonVariant.danger,
    onConfirm: async () => {
      try {
        await client!.deleteToolServer(selected!.server_id);
        addAlert(t("tozToolServerDeleted"), AlertVariant.success);
        setKey(key + 1);
      } catch (error) {
        addError("tozToolServerDeleteError", error);
      }
    },
  });

  if (!client) {
    return <AgentsUnavailable />;
  }

  const loader = async (first?: number, max?: number, search?: string) => {
    try {
      const servers = await client.listToolServers();
      const term = search?.toLowerCase();
      const filtered = term
        ? servers.filter(
            (server) =>
              server.name.toLowerCase().includes(term) ||
              server.url.toLowerCase().includes(term),
          )
        : servers;
      return filtered.slice(
        first ?? 0,
        (first ?? 0) + (max ?? filtered.length),
      );
    } catch (error) {
      addError("tozToolServersLoadError", error);
      return [];
    }
  };

  return (
    <>
      <DeleteConfirm />
      <ViewHeader titleKey="tozTools" subKey="tozToolsExplain" />
      <PageSection variant="light" className="pf-v5-u-p-0">
        <KeycloakDataTable
          key={key}
          loader={loader}
          isPaginated
          ariaLabelKey="tozTools"
          searchPlaceholderKey="tozToolServerSearch"
          toolbarItem={
            <ToolbarItem>
              <Button onClick={() => navigate(toCreateToolServer({ realm }))}>
                {t("tozToolServerAdd")}
              </Button>
            </ToolbarItem>
          }
          actions={[
            {
              title: t("delete"),
              onRowClick: (server) => {
                setSelected(server);
                toggleDeleteDialog();
              },
            },
          ]}
          columns={[
            {
              name: "name",
              displayKey: "name",
              cellRenderer: (server: ToolServer) => (
                <Link
                  to={toToolServerDetails({
                    realm,
                    serverId: server.server_id,
                    tab: "permissions",
                  })}
                >
                  {server.name}
                </Link>
              ),
            },
            { name: "url", displayKey: "tozToolServerUrl" },
            {
              name: "permission_count",
              displayKey: "tozToolServerPermissionCount",
            },
            { name: "agent_count", displayKey: "tozToolServerAgentCount" },
          ]}
          emptyState={
            <ListEmptyState
              message={t("tozToolServersEmpty")}
              instructions={t("tozToolServersEmptyInstructions")}
              primaryActionText={t("tozToolServerAdd")}
              onPrimaryAction={() => navigate(toCreateToolServer({ realm }))}
            />
          }
        />
      </PageSection>
    </>
  );
}
