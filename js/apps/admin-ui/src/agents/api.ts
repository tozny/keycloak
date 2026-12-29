// TozID: types for the Agents and Tools APIs of the TozID Identity Service
// (TozID Agent Identity design, sections 8 and 9).
//
// The Agents and Tools pages only call these APIs, never Keycloak's admin API for agent
// or tool changes. The calls go through the Tozny SDK's AgentsClient
// (Tozny.identity.AgentsClient, see useTozAgentsClient), which sends the admin console's
// Keycloak access token as a bearer token; Identity Service checks the token's realm and
// the caller's roles. The SDK is plain JavaScript, so the types it documents in JSDoc are
// declared here for the console.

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
  /** Email of the agent's service-account user. */
  email?: string;
  owner: string;
  owner_username?: string;
  owner_status?: "eligible" | "ineligible";
  /** Only in agent details, not in lists. */
  organization_id?: string;
  organization_name?: string;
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
  email?: string;
  owner: string;
  /** The owner must be a member. */
  organization_id?: string;
  publisher?: string;
  model?: string;
  version?: string;
  /** Identity Service uses "medium" when left out. */
  risk_tier?: RiskLevel;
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
    /** Empty removes the agent's email. */
    | "email"
    | "owner"
    /** Empty takes the agent out of its organization. */
    | "organization_id"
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

/**
 * The Tozny SDK's AgentsClient for one realm. Failed requests reject with the SDK's
 * AgentsApiError, an Error carrying the HTTP `status` and the API's error `code`.
 */
export interface TozAgentsClient {
  // Agents
  listAgents(first?: number, max?: number): Promise<Agent[]>;
  getAgent(agentId: string): Promise<Agent>;
  createAgent(agent: CreateAgentRequest): Promise<Agent>;
  updateAgent(agentId: string, update: UpdateAgentRequest): Promise<Agent>;
  deleteAgent(agentId: string): Promise<void>;
  suspendAgent(agentId: string): Promise<Agent>;
  resumeAgent(agentId: string): Promise<Agent>;
  setAgentKeys(
    agentId: string,
    keySource: AgentKeySource,
    signingAlg?: string,
  ): Promise<Agent>;
  getAgentPermissions(agentId: string): Promise<AgentPermissions>;
  setAgentPermissions(
    agentId: string,
    permissions: string[],
  ): Promise<AgentPermissions>;
  listAgentApprovals(
    agentId: string,
    status?: PermissionApproval["status"],
  ): Promise<PermissionApproval[]>;
  decideApproval(
    agentId: string,
    approvalId: number,
    decision: "approve" | "reject",
  ): Promise<PermissionApproval>;
  listAgentEvents(agentId: string, limit?: number): Promise<AuditEvent[]>;

  // Tool servers and permissions
  listToolServers(): Promise<ToolServer[]>;
  getToolServer(serverId: string): Promise<ToolServer>;
  createToolServer(
    server: CreateToolServerRequest,
  ): Promise<{ tool_server: ToolServer; import?: ImportResult }>;
  updateToolServer(
    serverId: string,
    update: { name?: string; description?: string },
  ): Promise<ToolServer>;
  deleteToolServer(serverId: string): Promise<void>;
  importToolPermissions(serverId: string): Promise<ImportResult>;
  listToolPermissions(serverId: string): Promise<ToolPermission[]>;
  createToolPermission(
    serverId: string,
    permission: CreateToolPermissionRequest,
  ): Promise<ToolPermission>;
  updateToolPermission(
    serverId: string,
    permissionId: string,
    update: UpdateToolPermissionRequest,
  ): Promise<ToolPermission>;
  deleteToolPermission(serverId: string, permissionId: string): Promise<void>;
  /** Every permission of every tool server, for pickers. */
  listAllToolPermissions(): Promise<ToolPermission[]>;
}
