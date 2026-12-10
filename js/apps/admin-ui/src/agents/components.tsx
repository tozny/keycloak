// TozID: small pieces shared by the Agents and Tools pages.
import {
  EmptyState,
  EmptyStateBody,
  EmptyStateHeader,
  Label,
  PageSection,
} from "@patternfly/react-core";
import { useTranslation } from "react-i18next";
import type { Agent, RiskLevel } from "./api";

export const riskLevels: RiskLevel[] = ["low", "medium", "high"];

export const RiskLabel = ({ risk }: { risk?: string }) => {
  const { t } = useTranslation();
  const color =
    risk === "high" ? "red" : risk === "medium" ? "orange" : "green";
  return <Label color={color}>{t(`tozRisk.${risk || "medium"}`)}</Label>;
};

export const AgentStatusLabel = ({ status }: { status: Agent["status"] }) => {
  const { t } = useTranslation();
  const color =
    status === "active" ? "green" : status === "suspended" ? "orange" : "grey";
  return <Label color={color}>{t(`tozAgentStatus.${status}`)}</Label>;
};

/** Shown when the realm has no Tozny API host, so Identity Service can't be reached. */
export const AgentsUnavailable = () => {
  const { t } = useTranslation();
  return (
    <PageSection variant="light">
      <EmptyState>
        <EmptyStateHeader
          titleText={t("tozAgentsUnavailable")}
          headingLevel="h2"
        />
        <EmptyStateBody>{t("tozAgentsUnavailableHelp")}</EmptyStateBody>
      </EmptyState>
    </PageSection>
  );
};

export const formatDate = (value?: string) =>
  value ? new Date(value).toLocaleString() : "—";
