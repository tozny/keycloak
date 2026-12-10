// TozID: Create agent form (TozID Agent Identity design, section 8.3).
// The agent is created through Identity Service's Agents API, never through Keycloak's
// Clients pages. Users, roles and groups are only read here, to fill the pickers.
import {
  FormSubmitButton,
  SelectControl,
  SelectVariant,
  TextAreaControl,
  TextControl,
  useAlerts,
  useFetch,
} from "@keycloak/keycloak-ui-shared";
import {
  ActionGroup,
  AlertVariant,
  Button,
  Form,
  FormSection,
  PageSection,
} from "@patternfly/react-core";
import { useEffect, useState } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useAdminClient } from "../admin-client";
import { UserSelect } from "../components/users/UserSelect";
import { ViewHeader } from "../components/view-header/ViewHeader";
import { useRealm } from "../context/realm-context/RealmContext";
import type { RiskLevel, ToolPermission } from "./api";
import { AgentsUnavailable, riskLevels } from "./components";
import {
  keySourceDefaults,
  KeySourceFields,
  KeySourceFormValues,
  toKeySource,
} from "./KeySourceFields";
import { toAgentDetails, toAgents } from "./routes";
import { useTozAgentsClient } from "./useTozAgentsClient";

type CreateAgentForm = {
  name: string;
  agentId: string;
  description: string;
  owner: string[];
  publisher: string;
  model: string;
  version: string;
  riskTier: RiskLevel;
  keySource: KeySourceFormValues;
  permissions: string[];
  roles: string[];
  groups: string[];
  encryptionPublicKey: string;
};

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

/** Realm role names and group paths for the pickers. */
export function useRolesAndGroups() {
  const { adminClient } = useAdminClient();
  const [roles, setRoles] = useState<string[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  useFetch(
    () =>
      Promise.all([
        adminClient.roles.find({ max: 500 }),
        adminClient.groups.find({ briefRepresentation: true, max: 500 }),
      ]),
    ([roleList, groupList]) => {
      setRoles(
        roleList
          .map((role) => role.name!)
          .filter((name) => !name.startsWith("default-roles-"))
          .sort(),
      );
      setGroups(
        groupList
          .map((group) => group.path!)
          .filter((path) => path !== "/agents")
          .sort(),
      );
    },
    [],
  );
  return { roles, groups };
}

export default function CreateAgent() {
  const { t } = useTranslation();
  const { realm } = useRealm();
  const navigate = useNavigate();
  const { addAlert, addError } = useAlerts();
  const client = useTozAgentsClient();
  const { roles, groups } = useRolesAndGroups();
  const [permissions, setPermissions] = useState<ToolPermission[]>([]);
  const form = useForm<CreateAgentForm>({
    mode: "onChange",
    defaultValues: {
      riskTier: "medium",
      keySource: keySourceDefaults,
      owner: [],
      permissions: [],
      roles: [],
      groups: [],
    },
  });
  const { control, setValue, getFieldState, handleSubmit, formState } = form;
  const name = useWatch({ control, name: "name" });

  useFetch(
    async () => (client ? client.listAllToolPermissions() : []),
    setPermissions,
    [client],
  );

  // Suggest the agent ID from the name until the admin edits it.
  useEffect(() => {
    if (name && !getFieldState("agentId").isDirty) {
      setValue("agentId", slugify(name), { shouldValidate: true });
    }
  }, [name, getFieldState, setValue]);

  if (!client) {
    return <AgentsUnavailable />;
  }

  const save = async (values: CreateAgentForm) => {
    let keySource;
    try {
      keySource = toKeySource(values.keySource);
    } catch {
      addAlert(t("tozAgentKeysJsonInvalid"), AlertVariant.danger);
      return;
    }
    try {
      const agent = await client.createAgent({
        agent_id: values.agentId,
        name: values.name,
        description: values.description,
        owner: values.owner[0],
        publisher: values.publisher,
        model: values.model,
        version: values.version,
        risk_tier: values.riskTier,
        key_source: keySource.keySource,
        signing_alg: keySource.signingAlg,
        permissions: values.permissions,
        roles: values.roles,
        groups: values.groups,
        encryption_public_key: values.encryptionPublicKey,
      });
      const pending = values.permissions.filter(
        (permission) => !agent.permissions?.includes(permission),
      );
      addAlert(t("tozAgentCreated"), AlertVariant.success);
      if (pending.length > 0) {
        addAlert(
          t("tozAgentPermissionsPending", { permissions: pending.join(", ") }),
          AlertVariant.info,
        );
      }
      void navigate(
        toAgentDetails({ realm, agentId: agent.agent_id, tab: "details" }),
      );
    } catch (error) {
      addError("tozAgentCreateError", error);
    }
  };

  return (
    <>
      <ViewHeader titleKey="tozAgentCreate" subKey="tozAgentCreateExplain" />
      <PageSection variant="light">
        <FormProvider {...form}>
          <Form isHorizontal onSubmit={handleSubmit(save)}>
            <FormSection title={t("tozAgentAbout")}>
              <TextControl
                name="name"
                label={t("name")}
                labelIcon={t("tozAgentNameHelp")}
                rules={{ required: t("required") }}
              />
              <TextControl
                name="agentId"
                label={t("tozAgentId")}
                labelIcon={t("tozAgentIdHelp")}
                rules={{
                  required: t("required"),
                  pattern: {
                    value: /^(agent-)?[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/,
                    message: t("tozAgentIdInvalid"),
                  },
                }}
              />
              <TextAreaControl name="description" label={t("description")} />
              <UserSelect
                name="owner"
                label="tozAgentOwner"
                helpText="tozAgentOwnerHelp"
                defaultValue={[]}
                variant="typeahead"
                isRequired
              />
              <TextControl name="publisher" label={t("tozAgentPublisher")} />
              <TextControl name="model" label={t("tozAgentModel")} />
              <TextControl name="version" label={t("tozAgentVersion")} />
              <SelectControl
                name="riskTier"
                label={t("tozRiskTier")}
                labelIcon={t("tozRiskTierHelp")}
                controller={{ defaultValue: "medium" }}
                options={riskLevels.map((risk) => ({
                  key: risk,
                  value: t(`tozRisk.${risk}`),
                }))}
              />
            </FormSection>
            <FormSection title={t("tozAgentSignIn")}>
              <KeySourceFields name="keySource" />
            </FormSection>
            <FormSection title={t("tozAgentAccess")}>
              <SelectControl
                name="permissions"
                label={t("tozAgentPermissions")}
                labelIcon={t("tozAgentPermissionsHelp")}
                variant={SelectVariant.typeaheadMulti}
                controller={{ defaultValue: [] }}
                placeholderText={t("tozAgentPermissionsPlaceholder")}
                options={permissions.map((permission) => ({
                  key: permission.permission_id,
                  value: `${permission.permission_id} (${t(`tozRisk.${permission.risk}`)})`,
                }))}
              />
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
            </FormSection>
            <ActionGroup>
              <FormSubmitButton
                formState={formState}
                allowNonDirty
                data-testid="createAgentSubmit"
              >
                {t("create")}
              </FormSubmitButton>
              <Button
                variant="link"
                onClick={() => navigate(toAgents({ realm }))}
              >
                {t("cancel")}
              </Button>
            </ActionGroup>
          </Form>
        </FormProvider>
      </PageSection>
    </>
  );
}
