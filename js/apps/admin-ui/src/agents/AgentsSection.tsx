// TozID: Agents menu, the list of the realm's agents (TozID Agent Identity design, section 8.4).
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
import type { Agent } from "./api";
import {
  AgentStatusLabel,
  AgentsUnavailable,
  formatDate,
  RiskLabel,
} from "./components";
import { toAgentDetails, toCreateAgent } from "./routes";
import { useTozAgentsClient } from "./useTozAgentsClient";

export default function AgentsSection() {
  const { t } = useTranslation();
  const { realm } = useRealm();
  const navigate = useNavigate();
  const { addAlert, addError } = useAlerts();
  const client = useTozAgentsClient();
  const [key, setKey] = useState(0);
  const [selected, setSelected] = useState<Agent>();
  const refresh = () => setKey(key + 1);

  const [toggleDeleteDialog, DeleteConfirm] = useConfirmDialog({
    titleKey: t("tozAgentDeleteTitle", { name: selected?.name }),
    messageKey: t("tozAgentDeleteConfirm"),
    continueButtonLabel: "delete",
    continueButtonVariant: ButtonVariant.danger,
    onConfirm: async () => {
      try {
        await client!.deleteAgent(selected!.agent_id);
        addAlert(t("tozAgentDeleted"), AlertVariant.success);
        refresh();
      } catch (error) {
        addError("tozAgentDeleteError", error);
      }
    },
  });

  if (!client) {
    return <AgentsUnavailable />;
  }

  const loader = async (first?: number, max?: number, search?: string) => {
    try {
      const agents = await client.listAgents(first ?? 0, max ?? 100);
      const term = search?.toLowerCase();
      return term
        ? agents.filter(
            (agent) =>
              agent.name.toLowerCase().includes(term) ||
              agent.agent_id.includes(term),
          )
        : agents;
    } catch (error) {
      addError("tozAgentsLoadError", error);
      return [];
    }
  };

  const createButton = (
    <Button
      data-testid="createAgent"
      onClick={() => navigate(toCreateAgent({ realm }))}
    >
      {t("tozAgentCreate")}
    </Button>
  );

  return (
    <>
      <DeleteConfirm />
      <ViewHeader titleKey="tozAgents" subKey="tozAgentsExplain" />
      <PageSection variant="light" className="pf-v5-u-p-0">
        <KeycloakDataTable
          key={key}
          loader={loader}
          isPaginated
          ariaLabelKey="tozAgents"
          searchPlaceholderKey="tozAgentSearch"
          toolbarItem={<ToolbarItem>{createButton}</ToolbarItem>}
          actions={[
            {
              title: t("delete"),
              onRowClick: (agent) => {
                setSelected(agent);
                toggleDeleteDialog();
              },
            },
          ]}
          columns={[
            {
              name: "name",
              displayKey: "name",
              cellRenderer: (agent: Agent) => (
                <Link
                  to={toAgentDetails({
                    realm,
                    agentId: agent.agent_id,
                    tab: "details",
                  })}
                >
                  {agent.name || agent.agent_id}
                </Link>
              ),
            },
            { name: "agent_id", displayKey: "tozAgentId" },
            {
              name: "risk_tier",
              displayKey: "tozRiskTier",
              cellRenderer: (agent: Agent) => (
                <RiskLabel risk={agent.risk_tier} />
              ),
            },
            {
              name: "status",
              displayKey: "status",
              cellRenderer: (agent: Agent) => (
                <>
                  <AgentStatusLabel status={agent.status} />{" "}
                  {agent.owner_status === "ineligible" &&
                    t("tozAgentOwnerNeedsReassign")}
                </>
              ),
            },
            {
              name: "created_at",
              displayKey: "tozCreated",
              cellRenderer: (agent: Agent) => formatDate(agent.created_at),
            },
          ]}
          emptyState={
            <ListEmptyState
              message={t("tozAgentsEmpty")}
              instructions={t("tozAgentsEmptyInstructions")}
              primaryActionText={t("tozAgentCreate")}
              onPrimaryAction={() => navigate(toCreateAgent({ realm }))}
            />
          }
        />
      </PageSection>
    </>
  );
}
