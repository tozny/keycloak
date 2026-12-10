// TozID: Agents and Tools API client for the current realm.
import { useMemo } from "react";
import { useAdminClient } from "../admin-client";
import { useRealm } from "../context/realm-context/RealmContext";
import type { TozAgentsClient } from "./api";

/**
 * Returns the Tozny SDK's AgentsClient for the realm being viewed, or undefined when the
 * realm has no Tozny API host configured. The client asks for a current access token of
 * the signed-in admin on every request, so it keeps working after the token refreshes.
 */
export function useTozAgentsClient(): TozAgentsClient | undefined {
  const { adminClient } = useAdminClient();
  const { realm, realmRepresentation } = useRealm();
  const apiHost = realmRepresentation.attributes?.["apiHost"];
  return useMemo(
    () =>
      apiHost
        ? (new Tozny.identity.AgentsClient(apiHost, realm, () =>
            adminClient.getAccessToken(),
          ) as TozAgentsClient)
        : undefined,
    [apiHost, realm, adminClient],
  );
}
