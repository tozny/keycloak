// TozID: client for the Agents and Tools APIs of the TozID Identity Service
// (TozID Agent Identity design, sections 8 and 9).
//
// The Agents and Tools pages only call these APIs, never Keycloak's admin API for agent
// or tool changes. Requests carry the admin console's Keycloak access token as a bearer
// token; Identity Service checks the token's realm and the caller's roles.
//
// These calls belong in the Tozny SDK, next to its realm admin methods. The SDK the
// console bundles signs with TSV1 only and has no bearer-token methods yet, so they live
// here until the SDK gains them. Keep this file free of console dependencies so it can be
// moved into the SDK unchanged.

export type RiskLevel = "low" | "medium" | "high";

export type AgentKeySourceType =
  | "tozid_hosted"
  | "jwks_url"
  | "public_key"
  | "spiffe"
  | "federated";

export type AgentKeySource = {
  type: AgentKeySourceType;
  jwks_url?: string;
  keys?: Record<string, unknown>[];
  public_key_pem?: string;
  kid?: string;
  spiffe_id?: string;
  identity_provider?: string;
  subject?: string;
};

export type Agent = {
  agent_id: string;
  name: string;
  description?: string;
  principal_id: string;
  owner: string;
  owner_username?: string;
  owner_status?: "eligible" | "ineligible";
  created_by?: string;
  publisher?: string;
  model?: string;
  version?: string;
  risk_tier: RiskLevel;
  status: "provisioning" | "active" | "suspended";
  created_at?: string;
  key_source?: AgentKeySource;
  signing_alg?: string;
  encryption_public_key?: string;
  roles?: string[];
  groups?: string[];
  permissions?: string[];
  last_used_at?: string;
};

export type CreateAgentRequest = {
  agent_id: string;
  name: string;
  description?: string;
  owner: string;
  publisher?: string;
  model?: string;
  version?: string;
  risk_tier: RiskLevel;
  key_source: AgentKeySource;
  signing_alg?: string;
  permissions?: string[];
  roles?: string[];
  groups?: string[];
  encryption_public_key?: string;
};

export type UpdateAgentRequest = Partial<
  Pick<
    CreateAgentRequest,
    | "name"
    | "description"
    | "owner"
    | "publisher"
    | "model"
    | "version"
    | "risk_tier"
    | "roles"
    | "groups"
    | "encryption_public_key"
  >
>;

export type AgentPermission = {
  permission_id: string;
  name: string;
  risk: RiskLevel;
  server_id: string;
};

export type PermissionApproval = {
  id: number;
  agent_id: string;
  permission_id: string;
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  decided_by?: string;
  created_at: string;
  decided_at?: string;
};

export type AgentPermissions = {
  tool_servers: {
    server_id: string;
    name: string;
    url: string;
    permissions: AgentPermission[];
  }[];
  pending_approval: PermissionApproval[];
};

export type AuditEvent = {
  id: number;
  caller: string;
  action: string;
  target_type: string;
  target_id: string;
  result: string;
  detail?: string;
  created_at: string;
};

export type ToolPermission = {
  permission_id: string;
  server_id: string;
  name: string;
  consent_text: string;
  risk: RiskLevel;
  roles: string[];
  needs_review: boolean;
  agents?: string[];
};

export type ToolServer = {
  server_id: string;
  name: string;
  description?: string;
  url: string;
  permission_count: number;
  agent_count: number;
  permissions?: ToolPermission[];
};

export type ImportResult = {
  metadata_url: string;
  created: ToolPermission[];
  skipped: { scope: string; reason: string }[];
};

export type CreateToolServerRequest = {
  server_id: string;
  name: string;
  description?: string;
  url: string;
  import?: boolean;
};

export type CreateToolPermissionRequest = {
  permission_id?: string;
  action?: string;
  name: string;
  consent_text: string;
  risk: RiskLevel;
  roles?: string[];
};

export type UpdateToolPermissionRequest = Partial<
  Pick<CreateToolPermissionRequest, "name" | "consent_text" | "risk" | "roles">
> & { needs_review?: boolean };

/** An error response of the Agents or Tools API. */
export class AgentsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AgentsApiError";
  }
}

export class TozAgentsClient {
  readonly #baseUrl: string;
  readonly #getToken: () => Promise<string | undefined>;

  /**
   * @param apiHost the Tozny API host that routes to Identity Service (the realm's apiHost attribute)
   * @param realm the realm whose agents and tools are managed
   * @param getToken returns a current Keycloak access token of the signed-in admin
   */
  constructor(
    apiHost: string,
    realm: string,
    getToken: () => Promise<string | undefined>,
  ) {
    this.#baseUrl = `${apiHost.replace(/\/+$/, "")}/v1/identity/admin/realm/${encodeURIComponent(realm)}`;
    this.#getToken = getToken;
  }

  async #request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = await this.#getToken();
    const response = await fetch(this.#baseUrl + path, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (response.status === 204) {
      return undefined as T;
    }
    const text = await response.text();
    let data: any = undefined;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = undefined;
    }
    if (!response.ok) {
      throw new AgentsApiError(
        data?.message || text || response.statusText,
        response.status,
      );
    }
    return data as T;
  }

  // Agents

  async listAgents(first = 0, max = 100): Promise<Agent[]> {
    const result = await this.#request<{ agents: Agent[] }>(
      "GET",
      `/agents?first=${first}&max=${max}`,
    );
    return result.agents;
  }

  getAgent(agentId: string) {
    return this.#request<Agent>(
      "GET",
      `/agents/${encodeURIComponent(agentId)}`,
    );
  }

  createAgent(agent: CreateAgentRequest) {
    return this.#request<Agent>("POST", "/agents", agent);
  }

  updateAgent(agentId: string, update: UpdateAgentRequest) {
    return this.#request<Agent>(
      "PATCH",
      `/agents/${encodeURIComponent(agentId)}`,
      update,
    );
  }

  deleteAgent(agentId: string) {
    return this.#request<void>(
      "DELETE",
      `/agents/${encodeURIComponent(agentId)}`,
    );
  }

  suspendAgent(agentId: string) {
    return this.#request<Agent>(
      "POST",
      `/agents/${encodeURIComponent(agentId)}/suspend`,
    );
  }

  resumeAgent(agentId: string) {
    return this.#request<Agent>(
      "POST",
      `/agents/${encodeURIComponent(agentId)}/resume`,
    );
  }

  setAgentKeys(
    agentId: string,
    keySource: AgentKeySource,
    signingAlg?: string,
  ) {
    return this.#request<Agent>(
      "PUT",
      `/agents/${encodeURIComponent(agentId)}/keys`,
      { key_source: keySource, signing_alg: signingAlg },
    );
  }

  getAgentPermissions(agentId: string) {
    return this.#request<AgentPermissions>(
      "GET",
      `/agents/${encodeURIComponent(agentId)}/permissions`,
    );
  }

  setAgentPermissions(agentId: string, permissions: string[]) {
    return this.#request<AgentPermissions>(
      "PUT",
      `/agents/${encodeURIComponent(agentId)}/permissions`,
      { permissions },
    );
  }

  decideApproval(
    agentId: string,
    approvalId: number,
    decision: "approve" | "reject",
  ) {
    return this.#request<PermissionApproval>(
      "POST",
      `/agents/${encodeURIComponent(agentId)}/approvals/${approvalId}`,
      { decision },
    );
  }

  async listAgentEvents(agentId: string, limit = 100): Promise<AuditEvent[]> {
    const result = await this.#request<{ events: AuditEvent[] }>(
      "GET",
      `/agents/${encodeURIComponent(agentId)}/events?limit=${limit}`,
    );
    return result.events;
  }

  // Tool servers and permissions

  async listToolServers(): Promise<ToolServer[]> {
    const result = await this.#request<{ tool_servers: ToolServer[] }>(
      "GET",
      "/tool-servers",
    );
    return result.tool_servers;
  }

  getToolServer(serverId: string) {
    return this.#request<ToolServer>(
      "GET",
      `/tool-servers/${encodeURIComponent(serverId)}`,
    );
  }

  createToolServer(server: CreateToolServerRequest) {
    return this.#request<{ tool_server: ToolServer; import?: ImportResult }>(
      "POST",
      "/tool-servers",
      server,
    );
  }

  updateToolServer(
    serverId: string,
    update: { name?: string; description?: string },
  ) {
    return this.#request<ToolServer>(
      "PATCH",
      `/tool-servers/${encodeURIComponent(serverId)}`,
      update,
    );
  }

  deleteToolServer(serverId: string) {
    return this.#request<void>(
      "DELETE",
      `/tool-servers/${encodeURIComponent(serverId)}`,
    );
  }

  importToolPermissions(serverId: string) {
    return this.#request<ImportResult>(
      "POST",
      `/tool-servers/${encodeURIComponent(serverId)}/import`,
    );
  }

  createToolPermission(
    serverId: string,
    permission: CreateToolPermissionRequest,
  ) {
    return this.#request<ToolPermission>(
      "POST",
      `/tool-servers/${encodeURIComponent(serverId)}/permissions`,
      permission,
    );
  }

  updateToolPermission(
    serverId: string,
    permissionId: string,
    update: UpdateToolPermissionRequest,
  ) {
    return this.#request<ToolPermission>(
      "PATCH",
      `/tool-servers/${encodeURIComponent(serverId)}/permissions/${encodeURIComponent(permissionId)}`,
      update,
    );
  }

  deleteToolPermission(serverId: string, permissionId: string) {
    return this.#request<void>(
      "DELETE",
      `/tool-servers/${encodeURIComponent(serverId)}/permissions/${encodeURIComponent(permissionId)}`,
    );
  }

  /** Every permission of every tool server, for pickers. */
  async listAllToolPermissions(): Promise<ToolPermission[]> {
    const servers = await this.listToolServers();
    const details = await Promise.all(
      servers.map((server) => this.getToolServer(server.server_id)),
    );
    return details.flatMap((server) => server.permissions ?? []);
  }
}
