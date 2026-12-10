// TozID: Agents and Tools API client for the current realm.
import { useMemo } from "react";
import { useAdminClient } from "../admin-client";
import { useRealm } from "../context/realm-context/RealmContext";
import { TozAgentsClient } from "./api";

/**
 * Returns a client for the Agents and Tools APIs of the realm being viewed, or undefined
 * when the realm has no Tozny API host configured.
 */
export function useTozAgentsClient(): TozAgentsClient | undefined {
  const { adminClient } = useAdminClient();
  const { realm, realmRepresentation } = useRealm();
  const apiHost = realmRepresentation.attributes?.["apiHost"];
  return useMemo(
    () =>
      apiHost
        ? new TozAgentsClient(apiHost, realm, () =>
            adminClient.getAccessToken(),
          )
        : undefined,
    [apiHost, realm, adminClient],
  );
}
