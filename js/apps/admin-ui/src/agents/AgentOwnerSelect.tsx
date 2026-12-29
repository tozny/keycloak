// TozID: picker for an agent's owner. An agent's owner must be a member of the agent's
// organization (TozID Agent Identity design, section 3.5), so once the form has an
// organization, only its members are offered. Identity Service enforces the rule.
import { NetworkError } from "@keycloak/keycloak-admin-client";
import { useAlerts, useFetch } from "@keycloak/keycloak-ui-shared";
import { AlertVariant } from "@patternfly/react-core";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useAdminClient } from "../admin-client";
import { UserSelect } from "../components/users/UserSelect";

type OwnerForm = { owner: string[]; organization: string };

type AgentOwnerSelectProps = {
  helpText: string;
};

/** Used in a form with the fields `owner` and `organization`. */
export const AgentOwnerSelect = ({ helpText }: AgentOwnerSelectProps) => {
  const { t } = useTranslation();
  const { adminClient } = useAdminClient();
  const { addAlert } = useAlerts();
  const { control, formState, getValues, setValue } =
    useFormContext<OwnerForm>();
  const organization = useWatch({ control, name: "organization" });
  const savedOrganization = formState.defaultValues?.organization;

  // Clears an owner who isn't in the newly chosen organization. An agent's saved
  // organization isn't checked: opening the page must not change the form.
  useFetch(
    async () => {
      const userId = getValues("owner").at(0);
      if (!organization || organization === savedOrganization || !userId) {
        return undefined;
      }
      try {
        await adminClient.organizations.getMember({
          orgId: organization,
          userId,
        });
        return undefined;
      } catch (error) {
        // Anything else, such as an admin not allowed to look, is left to Identity Service.
        return error instanceof NetworkError && error.response.status === 404
          ? userId
          : undefined;
      }
    },
    (outsider) => {
      if (outsider && getValues("owner").at(0) === outsider) {
        setValue("owner", [], { shouldDirty: true, shouldValidate: true });
        addAlert(t("tozAgentOwnerCleared"), AlertVariant.info);
      }
    },
    [organization],
  );

  return (
    <UserSelect
      // Starts the search again for each organization.
      key={organization}
      name="owner"
      label="tozAgentOwner"
      helpText={helpText}
      defaultValue={[]}
      variant="typeahead"
      organizationId={organization || undefined}
      isRequired
    />
  );
};
