// TozID: Create agent form (TozID Agent Identity design, section 8.3).
// The agent is created through Identity Service's Agents API, never through Keycloak's
// Clients pages. Users, roles and groups are only read here, to fill the pickers.
import {
  FormSubmitButton,
  HelpItem,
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
  FormGroup,
  FormSection,
  PageSection,
} from "@patternfly/react-core";
import { useState } from "react";
import {
  FormProvider,
  useForm,
  useFormContext,
  useWatch,
} from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useAdminClient } from "../admin-client";
import { ViewHeader } from "../components/view-header/ViewHeader";
import { useRealm } from "../context/realm-context/RealmContext";
import { emailRegexPattern } from "../util";
import type { ToolPermission } from "./api";
import { AgentsUnavailable } from "./components";
import {
  keySourceDefaults,
  KeySourceFields,
  KeySourceFormValues,
  toKeySource,
} from "./KeySourceFields";
import { AgentOrganizationSelect } from "./AgentOrganizationSelect";
import { AgentOwnerSelect } from "./AgentOwnerSelect";
import { toAgentDetails, toAgents } from "./routes";
import { useTozAgentsClient } from "./useTozAgentsClient";

type CreateAgentForm = {
  name: string;
  /** Empty unless the admin chose one; then the ID is made from the name. */
  agentId: string;
  description: string;
  email: string;
  owner: string[];
  organization: string;
  keySource: KeySourceFormValues;
  permissions: string[];
  roles: string[];
  groups: string[];
  encryptionPublicKey: string;
};

/** The agent ID made from a name, or "" when the name has no Latin letters or digits. */
const agentIdFromName = (name: string) => {
  const slug = name
    // Splits accents off their letters, so "é" becomes "e".
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .replace(/^agent-(?=.)/, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return slug && `agent-${slug}`;
};

/** Shows the agent ID made from the name, and turns into a field to choose another. */
const AgentIdField = () => {
  const { t } = useTranslation();
  const { control, setValue } = useFormContext<CreateAgentForm>();
  const [editing, setEditing] = useState(false);
  const name = useWatch({ control, name: "name" });
  const agentId = useWatch({ control, name: "agentId" });
  const suggested = agentIdFromName(name);

  if (editing || agentId || (name && !suggested)) {
    return (
      <TextControl
        name="agentId"
        label={t("tozAgentId")}
        labelIcon={t("tozAgentIdHelp")}
        autoFocus={editing}
        rules={{
          required: t("required"),
          pattern: {
            value: /^(agent-)?[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/,
            message: t("tozAgentIdInvalid"),
          },
        }}
      />
    );
  }
  return (
    <FormGroup
      label={t("tozAgentId")}
      labelIcon={
        <HelpItem helpText={t("tozAgentIdHelp")} fieldLabelId="tozAgentId" />
      }
      hasNoPaddingTop
    >
      <span data-testid="suggestedAgentId">
        {suggested || t("tozAgentIdFromName")}
      </span>{" "}
      <Button
        variant="link"
        isInline
        data-testid="editAgentId"
        aria-label={t("tozAgentIdEdit")}
        onClick={() => {
          setValue("agentId", suggested, { shouldDirty: true });
          setEditing(true);
        }}
      >
        {t("edit")}
      </Button>
    </FormGroup>
  );
};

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
      name: "",
      agentId: "",
      keySource: keySourceDefaults,
      owner: [],
      organization: "",
      permissions: [],
      roles: [],
      groups: [],
    },
  });
  const { handleSubmit, formState } = form;

  useFetch(
    async () => (client ? client.listAllToolPermissions() : []),
    setPermissions,
    [client],
  );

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
        agent_id: values.agentId || agentIdFromName(values.name),
        name: values.name,
        description: values.description,
        email: values.email || undefined,
        owner: values.owner[0],
        organization_id: values.organization || undefined,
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
              <AgentIdField />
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
              <AgentOrganizationSelect name="organization" />
              <AgentOwnerSelect helpText={t("tozAgentOwnerHelp")} />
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
