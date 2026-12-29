// TozID: picker for the organization an agent belongs to (TozID Agent Identity design,
// section 3.5). Organizations are only read here; Identity Service changes the membership.
import type OrganizationRepresentation from "@keycloak/keycloak-admin-client/lib/defs/organizationRepresentation";
import {
  SelectControl,
  SelectVariant,
  useFetch,
} from "@keycloak/keycloak-ui-shared";
import { debounce, uniqBy } from "lodash-es";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAdminClient } from "../admin-client";
import { useRealm } from "../context/realm-context/RealmContext";
import useIsFeatureEnabled, { Feature } from "../utils/useIsFeatureEnabled";

type Organization = { id: string; name: string };

type AgentOrganizationSelectProps = {
  name: string;
  /** The agent's organization now, so it shows even when it isn't among those loaded. */
  current?: Organization;
};

export const AgentOrganizationSelect = ({
  name,
  current,
}: AgentOrganizationSelectProps) => {
  const { t } = useTranslation();
  const { adminClient } = useAdminClient();
  const { realmRepresentation } = useRealm();
  const isFeatureEnabled = useIsFeatureEnabled();
  const isShown =
    isFeatureEnabled(Feature.Organizations) &&
    !!realmRepresentation.organizationsEnabled;
  const [search, setSearch] = useState("");
  // Everything found so far is kept, so the chosen organization's name stays known.
  const [found, setFound] = useState<Organization[]>([]);
  const onFilter = useMemo(() => debounce(setSearch, 300), []);

  useFetch(
    async (): Promise<OrganizationRepresentation[]> => {
      if (!isShown) {
        return [];
      }
      try {
        return await adminClient.organizations.find({ search, max: 50 });
      } catch {
        // An admin may manage agents without being allowed to see organizations.
        return [];
      }
    },
    (organizations) =>
      setFound((previous) =>
        uniqBy(
          [
            ...previous,
            ...organizations
              .filter((organization) => organization.enabled)
              .map(({ id, name }) => ({ id: id!, name: name! })),
          ],
          "id",
        ),
      ),
    [search, isShown],
  );

  if (!isShown) {
    return null;
  }

  return (
    <SelectControl
      name={name}
      label={t("tozAgentOrganization")}
      labelIcon={t("tozAgentOrganizationHelp")}
      variant={SelectVariant.typeahead}
      controller={{ defaultValue: "" }}
      placeholderText={t("tozAgentOrganizationNone")}
      onFilter={onFilter}
      options={uniqBy([...(current ? [current] : []), ...found], "id").map(
        (organization) => ({ key: organization.id, value: organization.name }),
      )}
    />
  );
};
