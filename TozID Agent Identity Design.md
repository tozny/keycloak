# TozID Agent Identity: Design

**Status:** Draft
**Date:** 10 December 2026
**Revision:** The Agents and Tools APIs moved from a Keycloak extension to the TozID Identity Service (section 8). Identity Service signs in to Keycloak as a master admin, and checks callers by token issuer and role (sections 8.5, 8.6).
**Baseline:** Keycloak 26.8 (TozID)

---

## 1. Summary

TozID will give AI agents a first-class identity: their own subject in tokens, their own attributes, owner and lifecycle, managed by customers from an **Agents** menu.

Under the hood, each agent is backed by a dedicated Keycloak client that has only service accounts enabled. The agent's **principal is the client's service-account user**. The client is protocol plumbing that customers never have to create, see or configure. The **Agents API in the TozID Identity Service** creates and manages both through Keycloak's admin REST API, along with the agent's TozID keys, the same way Identity Service creates users today. The admin console's Agents menu and customers' own code both call it through the Tozny SDK.

Agents authenticate with their own keys (`private_key_jwt` by default), receive short-lived tokens bound to their key, request only the tool scopes they were granted, and act for users through token exchange delegation (`sub` = user, `act` = agent).

Tool permissions get the same treatment. Customers manage **tool servers** and **permissions** in a **Tools** area and never see Keycloak client scopes. The Tools API sits in Identity Service next to the Agents API.

---

## 2. Goals and non-goals

**Goals**

- An agent's identity is separate from the identity of the user it acts for, and both appear in delegated tokens.
- Customers create and manage agents without ever touching Keycloak clients.
- Customers can create and manage agents from their own code through an API, not only from the admin console.
- No static secrets: agents prove who they are with keys they hold or with platform-issued workload identity.
- Every agent has an accountable human owner, who is its sponsor (section 3.4).
- Tool access is least-privilege, narrowed per agent, and enforced on every call.
- Built on existing standards (OAuth 2.1, RFC 7523 / RFC 10070, RFC 8693, RFC 8707, RFC 9449, MCP authorization) so outside services can verify our tokens.

**Non-goals (for this phase)**

- Discovering agents that nobody registered.
- Per-call, argument-level policy inside Keycloak (handled by the gateway and policy engine, see section 6.4).
- Registering third-party agents we don't run (covered later by Client ID Metadata Documents).

---

## 3. Identity model

### 3.1 What represents an agent

| Concept | Keycloak object | Visible to customers? |
|---|---|---|
| **Agent (the principal)** | Service-account user of the agent's client | Yes, as an "Agent" |
| How the agent signs in | Confidential client, service accounts only | No |
| Agent's permissions | Roles and groups on the service-account user; tool scopes linked to the client | Yes, as "Roles" and "Tools" |
| Agent's keys | Client's JWKS URL or imported public key | Yes, as "Keys" |

Why the service-account user rather than a standalone user with `type=agent`:

- Non-interactive sign-in (`private_key_jwt`, federated workload identity) works without custom code.
- Keycloak's token exchange delegation identifies the actor by client, so delegated tokens work out of the box.
- Service accounts can't log in through browser or password flows, so agents are kept out of human features without extra guards.

### 3.2 Types, not instances

Create **one agent per agent type** (for example, `agent-planner`), not one per running instance or conversation. Each running instance gets its **own key under its own `kid`** in the agent's JWKS. One instance can be shut off by removing its key, without creating and deleting thousands of clients.

Which user an instance is working for comes from delegation (section 7), not from the agent identity.

### 3.3 The agent record

Stored as attributes on the service-account user, declared in the realm's user profile and editable by admins only.

| Attribute | Example | Notes |
|---|---|---|
| `principal_type` | `agent` | Marks the principal as an agent |
| `agent_id` | `agent-planner` | Stable ID; also used as the client ID |
| `agent_display_name` | `Planner Agent` | Shown on consent screens |
| `agent_owner` | user ID of the agent's owner, its sponsor (section 3.4) | Required |
| `agent_created_by` | `<realm>/<user ID>` of the admin or service that created it, for example `acme/<user ID>` or `master/<user ID>` | Written by Identity Service (section 8.7). The realm is needed because master admins aren't users of the agent's realm. |
| `agent_publisher` | `Acme Corp` | Who built it |
| `agent_model` / `agent_version` | `planner` / `2.3.0` | For audit and policy |
| `agent_risk_tier` | `low` / `medium` / `high` | Drives approval rules |
| `agent_status` | `provisioning` / `active` / `suspended` | Mirrors client enabled state; `provisioning` while Identity Service is still creating the agent (section 8.2) |

**Single source of truth:** Keycloak (the client plus these attributes) is the registry. Identity Service reads agent details from Keycloak and stores only TozID-side data (keys, JWKS, data shares), keyed by agent ID. Don't keep a second registry that can drift.

### 3.4 Owner (sponsor)

Every agent has exactly one owner, stored in `agent_owner`. The owner is the agent's **sponsor**: the person accountable for what it does. Some products keep these apart, with a technical owner who administers the agent and a sponsor who answers for it. TozID uses one person for both.

- **Who can be owner:** an enabled person in the agent's realm. Not a service account, so never another agent. Not a master-realm admin either: an operator creating an agent names a person in the customer realm.
- **What the owner answers for:** the agent's purpose and permissions. The owner approves grants of high-risk permissions (section 9.7) and is the contact for anything the agent does.
- **In tokens:** `agent_owner` is in every agent token (section 5), so tool servers and audit logs can trace any action to an accountable person.
- **Change of owner:** only by transfer to another eligible person, recorded as an audit event (section 12).
- **Owner leaves:** Keycloak doesn't update `agent_owner` when that user is disabled or deleted. Identity Service's periodic job (section 8.2) finds agents whose owner is no longer eligible and flags them for an admin to reassign. Whether the agent is also suspended, at once or after a grace period, is an open item (section 14).

---

## 4. Authentication

### 4.1 Default: `private_key_jwt`

The agent holds a private signing key and proves possession on every token request by signing a short-lived assertion.

**How Keycloak gets the public key:** the agent's client uses **Signed JWT** client authentication with a **JWKS URL** hosted by Identity Service, for example:

```
https://tozid.example/agents/agent-planner/jwks.json
```

Keycloak fetches and caches the keys and fetches again when it sees an unknown `kid`, so rotation needs no Keycloak change.

**Assertion the agent signs:**

```json
// header
{ "alg": "ES256", "kid": "agent-planner-2026-12", "typ": "client-authentication+jwt" }

// claims
{
  "iss": "agent-planner",
  "sub": "agent-planner",
  "aud": "https://kc.example.com/realms/agents",
  "jti": "5f0c8e9a-4d1b-4c55-9a1e-2b7f3c9d8e10",
  "iat": 1796812800,
  "exp": 1796812860
}
```

Rules:

- `iss` and `sub` are both the agent's client ID.
- `aud` is **only** the realm's issuer URL. RFC 10070 (November 2026) forbids the token endpoint URL or any other value.
- `jti` is unique per assertion; Keycloak rejects reuse.
- `exp` is about 60 seconds after `iat`.
- Confirm the Keycloak version in use accepts the `typ: client-authentication+jwt` header.

**Token request:**

```
POST /realms/agents/protocol/openid-connect/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials
&client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer
&client_assertion=eyJhbGciOiJFUzI1NiIs...
&scope=calendar:read
&resource=https://mcp-calendar.example.com
```

The same `client_assertion` fields are used for token exchange (section 7).

**Key handling:**

- Generate the key in KMS, an HSM or the TozID SDK. The private key never leaves it; with AWS KMS, sign through the KMS Sign API.
- The key is never placed anywhere the model can read it.
- Keep the agent's **signing key separate from its TozID encryption key**.
- Never use Keycloak's "Generate new keys" for agents: the private key would pass through Keycloak.

### 4.2 Alternatives offered in the Create form

| Method | Keycloak client authenticator | Status in 26.8 | Use when |
|---|---|---|---|
| JWKS URL (default) | Signed JWT | Supported | Most agents |
| Uploaded public key | Signed JWT | Supported | No JWKS hosting available |
| SPIFFE ID | Federated JWT (SPIFFE identity provider) | Preview | Several agents per host, SPIRE in place |
| Kubernetes service account | Federated JWT | Check version | Agents on Kubernetes |
| Cloud workload token (for example AWS IAM outbound federation) | Federated JWT (OIDC identity provider) | Preview; untested with Keycloak | One agent per instance, no SPIRE |

### 4.3 Sender-constrained tokens

Agent clients require **DPoP-bound access tokens** (RFC 9449), bound to the agent's key. A token stolen from a log or through prompt injection can't be used without the key.

---

## 5. Token contents

**Agent acting for itself:**

```json
{
  "iss": "https://kc.example.com/realms/agents",
  "sub": "<service-account user ID>",
  "azp": "agent-planner",
  "client_id": "agent-planner",
  "aud": "https://mcp-calendar.example.com",
  "scope": "calendar:read",
  "principal_type": "agent",
  "agent_id": "agent-planner",
  "agent_owner": "<owner user ID>",
  "agent_version": "2.3.0",
  "cnf": { "jkt": "<thumbprint of the agent's DPoP key>" },
  "exp": 1796813100
}
```

- Agent claims come from a default client scope `agent-claims` with user-attribute mappers, linked to every agent client.
- Add a `client_id` mapper: Keycloak puts the client in `azp`, while RFC 9068 names the claim `client_id`.
- For claim names, consider the individual IETF draft on OpenID Connect agent identity claims before inventing our own.

---

## 6. Tools and scopes

### 6.1 Defining tool scopes

Each tool server (for example an MCP server) is registered as a Keycloak client with all login flows turned off. The client anchors the server in Keycloak and gives it credentials if it validates tokens through introspection.

Each tool permission is a **realm client scope** named `<server>:<action>`, for example `calendar:read`, `calendar:write`, `employees:read`. For each scope:

- Protocol: OpenID Connect; Type: None; Include in token scope: On.
- Display on consent screen: On, with plain-language text ("Create and change events in your calendar").
- An **Audience mapper** that puts the tool server's canonical URL (the value agents send as `resource`) in `aud`.
- A **role scope mapping** (for example `calendar-editor`), so the scope is only issued to principals holding that role.

### 6.2 Granting tools to an agent

- Link the scopes the agent may use to its client as **Optional**, never Default. The agent must request them explicitly.
- **Full scope allowed** is off on every agent client.
- For delegated work, the user must hold the scope's role; for an agent acting alone, its service-account user must.

### 6.3 Requesting tokens for MCP servers

MCP requires the `resource` parameter (RFC 8707) on authorization and token requests, and requires MCP servers to accept only tokens issued for them. Agents always send `resource`, and every tool server checks `aud`.

### 6.4 Who enforces what

| Layer | Decides | Example |
|---|---|---|
| Keycloak | Which tool servers and scopes an agent can get; consent; approval for risky scopes | Agent may get `calendar:write` for Alice after she approves |
| MCP server or gateway | Checks the token on every call; hides tools the agent can't use | Agent never sees `delete_calendar` in its tool list |
| Policy engine (Keycloak Authorization Services, OPA or Cedar) | Rules that depend on call arguments | Email only to internal addresses |
| TozID encryption | Whether data can be read at all | Only records shared to the agent's key decrypt |

Tool-to-scope mapping lives in each MCP server or in the TozID tool registry, not in Keycloak. Each tool has a required scope and a risk tier.

MCP's own "step-up" only adds scopes; it doesn't re-check that the human is present. For actions that need live human approval, use Keycloak CIBA.

---

## 7. Delegation: agent acting for a user

Uses Keycloak 26.8 **token exchange delegation** (preview; enable `token-exchange-delegation,parameterized-scopes`).

1. Alice approves the agent through the `delegation:client:<agent client ID>` scope. Consent is required on the agent client.
2. Alice's token gains a `may_act` claim naming the agent.
3. The agent exchanges Alice's token, authenticating with its own `client_assertion`, and receives a token with `sub` = Alice and `act` = the agent.
4. Scopes can only narrow at each hop.

**Known limitations in 26.8:**

- No refresh token is issued; the agent repeats the exchange when the token expires.
- Revoking Alice's original token does **not** revoke tokens already exchanged from it. Keep exchanged tokens short-lived and build a revocation cascade (open item).
- Consent is not stored; Alice approves again each login session.
- Nested `act` for multi-hop chains must be tested before relying on it.

The consent screen shows the client's name, so the agent's client name is always its display name ("Planner Agent wants to act for you").

---

## 8. The Agents abstraction

The Agents API lives in the TozID Identity Service, not inside Keycloak. Identity Service turns each request into calls to Keycloak's standard admin REST API, as it does for users today, and handles the agent's TozID side: keys, JWKS and data shares.

```
Admin console, Agents menu ──┐
                             ├── Tozny SDK ──> Identity Service (Agents and Tools APIs)
Customer code ───────────────┘                   ├──> Keycloak admin REST API: client, service-account user, scopes, roles
                                                 └──> TozID: keys, JWKS, data shares
```

Why Identity Service rather than a Keycloak extension:

- An agent has a TozID side as well as a Keycloak client, and Identity Service already coordinates both halves for users.
- Customers get one API, through the SDK, for users and agents.
- No custom Java on Keycloak's internal admin extension SPI (`AdminRealmResourceProvider`) to carry through each upgrade.

What it costs, and where each cost is handled:

| Cost | Handled in |
|---|---|
| Creating an agent takes several Keycloak calls, not one transaction | 8.2 |
| Keycloak can't tell whether a change came through the Agents API | 10.1, 10.2 |
| Keycloak's admin events name Identity Service's account, not the admin who asked | 8.7 |
| Identity Service needs a Keycloak account that can manage clients and users in every customer realm | 8.6 |

### 8.1 Agents API

Mounted in Identity Service under `/v1/identity/agents/realm/{realm}`. Keycloak paths are relative to `/admin/realms/{realm}`.

The Agents and Tools APIs and agents' JWKS documents (`/v1/identity/agents/{realm}/{agentId}/jwks.json`) share the `/v1/identity/agents/` prefix, so the API gateway routes them with one rule, with TSV1 optional: bearer tokens pass through, and a signature is still verified when one is sent. They aren't under `/v1/identity/admin/realm/{realm}`, next to the existing realm admin endpoints, because the gateway requires TSV1 there, and its router can't single out paths with the realm name in the middle.

| Method | Path | Action | Keycloak admin calls |
|---|---|---|---|
| `GET` | `/agents` | List agents | `GET /users?q=principal_type:agent`. Attribute search includes service-account users; the unfiltered user list doesn't. |
| `POST` | `/agents` | Create an agent | See 8.2 |
| `GET` | `/agents/{agentId}` | Agent details, keys, tools, owner, last use | `GET /clients?clientId=<agentId>`, `GET /clients/{id}/service-account-user`; keys from TozID |
| `PATCH` | `/agents/{agentId}` | Update display fields, owner, roles | `PUT /clients/{id}`, `PUT /users/{userId}`, role-mapping endpoints |
| `GET` | `/agents/{agentId}/permissions` | Permissions the agent holds, grouped by tool server | `GET /clients/{id}/optional-client-scopes` |
| `PUT` | `/agents/{agentId}/permissions` | Set the agent's permissions | `PUT` and `DELETE /clients/{id}/optional-client-scopes/{scopeId}` |
| `PUT` | `/agents/{agentId}/keys` | Set JWKS URL, upload a public key, or set a SPIFFE ID | `PUT /clients/{id}` for the key settings; TozID serves the JWKS document |
| `POST` | `/agents/{agentId}/suspend` | Disable the client; no new tokens | `PUT /clients/{id}` (`enabled: false`), `PUT /users/{userId}` (`agent_status`) |
| `POST` | `/agents/{agentId}/resume` | Re-enable the client | As suspend, with `enabled: true` |
| `DELETE` | `/agents/{agentId}` | Delete the agent | `DELETE /clients/{id}`, which also removes the service-account user; then TozID keys and data shares |

When updating the agent record, send the full attribute set in `PUT /users/{userId}`: read the record, change it, write it back.

### 8.2 What Create does

Identity Service, in order:

1. Checks the caller (section 8.5).
2. Validates the request: owner is an eligible person (section 3.4), tools exist, key source reachable, risk tier allowed.
3. Creates the client with one `POST /clients`, **disabled**. Keycloak applies the scope lists, attributes and authenticator from the create request, so this one call sets up the whole client:
   - confidential, with **only service accounts enabled**: standard flow, direct access grants, implicit flow and front-channel logout off
   - client authenticator from the chosen key source (Signed JWT or federated JWT), with DPoP-bound tokens required
   - Full scope allowed off; the selected tool scopes linked as Optional, `agent-claims` as Default
   - Consent required on, so delegation needs the user's approval
   - client ID `agent-<slug>` and the marker `tozid.agent=true`
4. Fetches the service-account user (`GET /clients/{id}/service-account-user`) and writes the agent record (section 3.3) with `agent_status=provisioning` and `agent_created_by` (`PUT /users/{userId}`).
5. Adds the service-account user to the `agents` group and maps the selected roles.
6. Sets up the agent's TozID side: its JWKS document, when TozID hosts it, and its TozID encryption key.
7. Enables the client and sets `agent_status=active`.
8. Writes an audit record (section 8.7).

**If a step fails:**

- The client stays disabled until step 7, so a half-created agent can't get tokens.
- Identity Service rolls back by deleting the client, which also deletes its service-account user, and removing anything it created in TozID.
- Create for an agent ID that already exists returns `409 Conflict`, whatever its status; Keycloak rejects the duplicate client ID itself. To retry a failed create, call `DELETE /agents/{agentId}` first.
- A periodic job deletes agents left in `provisioning` for more than a few minutes, in case Identity Service stops between steps. The same job flags agents whose owner has left (section 3.4).

### 8.3 Create form: customer fields and what they set

| Field shown to customers | Sets in Keycloak |
|---|---|
| Name | Client name, `agent_display_name` |
| Agent ID | Client ID (`agent-<slug>`), `agent_id` |
| Description | Client description |
| Owner (the person accountable for the agent, its sponsor) | `agent_owner` |
| Publisher, model, version | `agent_publisher`, `agent_model`, `agent_version` |
| Risk tier | `agent_risk_tier` |
| How it signs in (JWKS URL / public key / SPIFFE ID / workload token) | Client authenticator and key settings |
| Permissions (chosen from the Tools area, section 9) | Optional client scopes on the client |
| Roles and groups | Role and group mappings on the service-account user |

### 8.4 Where the UI lives

An **Agents menu in TozID's admin console** (our fork of the Keycloak admin console), next to Users. The page calls the Agents API through the Tozny SDK, the same path as user creation, and never calls Keycloak's admin API directly.

| Option considered | Why not |
|---|---|
| Keycloak admin-console extension SPI (custom pages and tabs) | Internal SPI that Keycloak warns may change without notice; generic forms |
| A separate Agents page in the TozID portal | Customer admins already manage users in the admin console and expect agents next to them |

The fork already carries TozID changes (user creation, MFA, access control), and the Agents page is re-applied with them on each upgrade. Keep it a self-contained page whose only dependency is the SDK, so an upgrade touches little more than the menu entry and route. Keycloak's Clients page stays an operator tool.

### 8.5 Authorization

Identity Service checks every call before it touches Keycloak. Callers send a Keycloak access token as a bearer token, and Identity Service tells them apart by the realm that issued it.

| Caller | Credential | Allowed when |
|---|---|---|
| Realm admin, from the Agents menu | Access token issued by the agent's realm | The caller holds `manage-agents` in that realm, or `view-agents` for reads |
| Third-party service or customer code | The Keycloak access token it already has, issued by the agent's realm: its own (client credentials grant) or a signed-in user's that it passes on | As for a realm admin: the token's subject holds `manage-agents` |
| Operator (master admin), from the Agents menu or a script | Access token issued by the master realm | The caller holds Keycloak's `admin` role in the master realm |
| Tozny account that owns the realm | TSV1-signed request, as Identity Service's existing realm admin endpoints accept | Always. Only for the realm owner's own scripts; never give this credential to a third party. |

**The check:**

```
iss = token issuer
if iss == <keycloak>/realms/{realm in the request path}:
    verify the signature with that realm's keys; check exp and audience
    allow if the caller (sub) is enabled and holds manage-agents in that realm
          (view-agents for reads), or holds realm-management/realm-admin
elif iss == <keycloak>/realms/master:
    verify the signature with the master realm's keys; check exp and audience
    allow if the caller is enabled and holds the admin role in master
else:
    reject
```

- **The token's realm must match the realm in the request path.** Otherwise an admin with `manage-agents` in one realm could create agents in another. Only master tokens may act on another realm.
- **Check a role, not realm membership.** Every master user would pass a "user is in master" check. Identity Service looks up the caller's effective roles, including those from composite roles and groups, through Keycloak's admin API with its own login (section 8.6), not from role claims in the token. A removed role or a disabled user then takes effect at once.
- **Every accepted token carries Identity Service's audience.** Add an audience mapper to the admin console client in the master realm and in every customer realm, and to each third-party service's client, so tokens issued to other applications are refused.
- **Don't use the realm's `registrationToken`.** User creation relies on it, but Keycloak returns it, as a realm attribute, to any admin with `view-realm`. Anyone holding it could create agents with any permissions, and the audit log couldn't say who called.
- `view-agents` and `manage-agents` are client roles of a TozID client in each realm, so admins grant them with Keycloak's normal role mappings. `manage-agents` includes `view-agents`. The Tools API uses `view-tools` and `manage-tools` the same way; master admins pass both.
- Customer admins, who hold `realm-management/realm-admin`, pass as holding `manage-agents` and `manage-tools`. That is the role Identity Service's realm admin endpoints already check for an admin identity. Keycloak doesn't allow changes to `realm-management`'s roles through the admin API, so `realm-admin` can't be given these roles as composites; Identity Service checks for `realm-admin` itself, live, like the other roles. Customer admin roles get **no** access to Clients.
- The SDK needs new methods for the Agents and Tools APIs that send the bearer token. Its existing realm admin methods sign with TSV1 only.

**Third-party services.** A third party passes the Keycloak access token it already has. Identity Service doesn't care how the token was obtained, only that it passes the check above:

- **Issued by the agent's realm**, or by the master realm for an operator.
- **Its subject holds `manage-agents`**, and `manage-tools` for the Tools API. For the service's own token (client credentials grant) that is the client's service account; for a signed-in user's token that the service passes on, it is that user. `agent_created_by` records whichever it is.
- **It carries Identity Service's audience.** A token issued for the third party's own app usually names only that app. Add Identity Service's audience mapper to the third party's client; a token can name several audiences, so its existing use keeps working. Don't drop the audience check instead: without it, any app in the realm that receives an admin's token could create agents as that admin.

So a third party with an existing Keycloak client needs two settings on that client, the role and the audience mapper, and no new client. A third party without one gets a client with only service accounts enabled, authenticating with Signed JWT as agents do.

```
POST https://<identity service>/v1/identity/agents/realm/acme/agents
Authorization: Bearer <the third party's Keycloak access token>
```

A service can't own an agent: every request names a person as `owner` (section 3.4), and high-risk permissions still wait for that person's approval (section 9.7). Who configures third parties' clients is an open item (section 14), since customer admins have no access to Clients.

### 8.6 Identity Service's Keycloak account

Identity Service signs in to Keycloak with a master-realm admin's username and password, the same login it already uses to create users. A master admin can manage every realm, so agents and tools need no new Keycloak rights. Identity Service also uses this login to look up callers' roles (section 8.5).

- It can change anything in any realm, master included, which makes it one of TozID's most sensitive credentials.
- Use a master user dedicated to Identity Service, not the bootstrap admin or a person's login.
- If brute-force detection is on in the master realm, failed logins against that username can lock Identity Service out, and user and agent creation then fail in every realm.
- Password expiry or a new required action in the master realm can break its sign-in without warning.
- Later, for users and agents together: switch to a service-account client in the master realm with the same admin role, signing in with a signed JWT. Same rights, no password, no lockout.

### 8.7 Audit

- Keycloak's admin events record Identity Service's account as the actor for every agent change, not the admin who asked.
- Identity Service writes its own audit record for every Agents and Tools API call: the caller as `<realm>/<user ID>` (for example `master/<user ID>`), the target realm, action, agent or tool ID, and result. TozID shows these as "Agent created" and so on.
- The agent record keeps `agent_created_by` (section 3.3).
- Keep Keycloak admin events on. They still catch changes made outside Identity Service, such as by operators.

---

## 9. The Tools abstraction

Customers never see Keycloak client scopes. They manage **tool servers** and **permissions** in a **Tools** area next to Agents. Section 6 describes the Keycloak objects underneath; this section covers what customers see and how it maps.

### 9.1 What customers see

| Customers see | Created in Keycloak |
|---|---|
| **Tool server**, e.g. "Calendar (MCP)" at `https://mcp-calendar.example.com` | A client with all login flows off (`tool-<slug>`), marked `tozid.tool-server=true`, storing the server's canonical URL |
| **Permission**, e.g. "Write calendar" | A realm client scope (`calendar:write`) with consent text, an Audience mapper for the server's URL, and the marker `tozid.tool=true` |
| **Who can grant it**, e.g. Calendar editors | A role scope mapping on the client scope |
| **Risk level**: low, medium, high | Attribute `tozid.tool.risk` on the client scope, read by Keycloak policy and by the gateway |
| **Give a permission to an agent** | The client scope linked to the agent's client as Optional |
| **Individual tools**, e.g. `create_event` | Not stored in Keycloak. The tool server or the TozID tool registry declares which permission each tool needs (section 6.4). |

### 9.2 Tools API

In Identity Service next to the Agents API, under `/v1/identity/agents/realm/{realm}`, with the same authorization (section 8.5, roles `view-tools` and `manage-tools`) and audit (section 8.7). It calls Keycloak's admin REST API.

| Method | Path | Action |
|---|---|---|
| `GET` | `/tool-servers` | List tool servers |
| `POST` | `/tool-servers` | Add a tool server |
| `GET` | `/tool-servers/{serverId}` | Server details, permissions and which agents hold them |
| `PATCH` | `/tool-servers/{serverId}` | Update name and description |
| `DELETE` | `/tool-servers/{serverId}` | Delete the server and all its permissions, after a warning |
| `POST` | `/tool-servers/{serverId}/import` | Pre-fill permissions from the server's metadata (section 9.6) |
| `GET` | `/tool-servers/{serverId}/permissions` | List permissions |
| `POST` | `/tool-servers/{serverId}/permissions` | Create a permission |
| `PATCH` | `/tool-servers/{serverId}/permissions/{permissionId}` | Update display name, consent text, risk level, who can grant it |
| `DELETE` | `/tool-servers/{serverId}/permissions/{permissionId}` | Delete a permission, removing it from every agent |

Assigning permissions to agents goes through the Agents API (`/agents/{agentId}/permissions`, section 8.1). Every create, update and delete is written to Identity Service's audit log (section 8.7). An operation that takes several Keycloak calls undoes the earlier ones if a later one fails.

### 9.3 What Add tool server does

1. Validates the name and the server's canonical URL: the exact value agents send as `resource` and the server checks in `aud`.
2. Creates a client (`POST /clients`) with every login flow off, client ID `tool-<slug>`, marked `tozid.tool-server=true`, with the URL stored as an attribute.
3. Optionally imports permissions (section 9.6).

### 9.4 What Create permission does

Identity Service:

1. Validates the scope ID: `<server>:<action>`, lowercase, unique, and permanent once created.
2. Creates the realm client scope with one `POST /client-scopes`, which carries:
   - protocol OpenID Connect, **type None** (never added to the realm's default scopes), include in token scope on, display on consent screen on, with the consent text
   - an Audience mapper that puts the server's canonical URL in `aud`
   - `tozid.tool=true`, `tozid.tool.server=<serverId>`, `tozid.tool.risk=<level>` and the display name
3. Adds the role scope mapping for "who can grant it" (`POST /client-scopes/{id}/scope-mappings/...`). If this fails, it deletes the scope.

### 9.5 Create permission form

| Field shown to customers | Sets in Keycloak |
|---|---|
| Name ("Write calendar") | Display name attribute and client scope description |
| Text users see when approving ("Create and change events in your calendar") | Consent screen text |
| Scope ID (`calendar:write`; suggested from server and name; permanent) | Client scope name |
| Risk level | `tozid.tool.risk` |
| Who can grant it | Role scope mapping |
| Applies to (later): any resource or a specific one | Parameterized scope (preview in 26.8) |

The scope ID is shown small, for developers. Customers work with the name and the consent text.

### 9.6 Importing from an MCP server

Add tool server can pre-fill permissions from the server's Protected Resource Metadata (RFC 9728), including its `scopes_supported` list, and from its tool list where reachable.

Treat the import as a draft. The MCP spec describes `scopes_supported` as the minimal set needed for basic use, with more scopes requested later through step-up, and servers don't have to list every scope they may issue. Imported permissions are marked **Needs review** until an admin confirms them.

### 9.7 Screens

1. **Tool servers:** list with name, URL, number of permissions, and number of agents using them.
2. **Server detail:**
   - **Permissions** tab: name, consent text, risk level, who can grant it, scope ID.
   - **Agents** tab: which agents hold which of this server's permissions.
3. **Agent detail, Tools tab:** permissions grouped by server, each with its risk level. Granting a high-risk permission requires the agent owner's approval.

### 9.8 Rules

- **Type None, always.** A tool scope that became a realm default scope would be added to every new client.
- **Scope IDs are permanent.** Tokens, tool servers and policies depend on them. Display names and consent text can change.
- **Deleting a permission** removes it from every agent. The UI lists the affected agents and asks for confirmation first.
- **High risk** means the user approves the action live (CIBA), and the gateway enforces the same level.

---

## 10. Guardrails

1. **Hide agent clients from customer admins.** Use Fine-Grained Admin Permissions V2 so customer admins can't view or edit clients marked `tozid.agent=true`.
2. **Keep agent client settings in shape.** A client policy with the condition `client-attributes` (`tozid.agent=true`) and the executors `secure-client-authenticator` (Signed JWT or federated JWT only), `full-scope-disabled` and `consent-required`. It applies to every update of an agent client, whoever sends it, Identity Service included. `secure-client-authenticator` also checks the agent's authentication method on token requests.

   Keycloak can't tell whether a change came through the Agents API, so who may change agent clients rests on guardrail 1: customer admins can't edit them at all, while operators and Identity Service can. A policy that rejects callers without a dedicated role doesn't work with Identity Service's master login: Keycloak looks the role up in the agent's realm, a master-realm user can't hold it, and the policy would block Identity Service's own updates (section 8.6).

   Keycloak's experimental client types (including a default service-account type) may cover part of this later; don't depend on them yet.
3. **Keep agents out of human flows.** Service-account users can't sign in through browser or password flows. Also disable admin impersonation of agent principals and keep legacy impersonation-style token exchange off.
4. **One registry.** Keycloak is the source of truth (section 3.3). Identity Service keeps only TozID-side data.
5. **Short-lived, key-bound tokens.** Short access token lifetimes and DPoP on every agent client.
6. **Hide raw client scopes.** Customer admins don't get Keycloak's client-admin roles, which also govern client scopes (verify on our version). Tool scopes change only through the Tools API in Identity Service; operators keep direct access.
7. **Guard Identity Service's Keycloak account.** It is a master-realm admin that can change any realm (section 8.6).

---

## 11. Where "client" still shows through

| Place | What appears | Handling |
|---|---|---|
| Tokens | `azp` / `client_id` = client ID | Client ID is the agent ID (`agent-planner`) |
| Tokens | `scope` claim with scope IDs such as `calendar:write` | Scope IDs shown on each permission's detail page for developers |
| Consent screen | Client name | Client name is the agent's display name |
| Consent screen | One line per requested permission | Consent text written for end users in the Create permission form |
| Account console, Applications | Clients the user approved | Label as an agent; this is where users revoke delegation |
| Keycloak events and errors | "client" | Translate to "agent" in the TozID UI |
| Keycloak admin events | Identity Service's account as the actor | Identity Service's audit log names the admin (section 8.7) |

---

## 12. Lifecycle

| Action | Effect |
|---|---|
| **Create** | Identity Service sets up the client, service account, attributes, scopes and keys; the client stays disabled until every step succeeds (section 8.2) |
| **Rotate keys** | Add the new key to the JWKS under a new `kid`, sign with it, remove the old key after a short overlap |
| **Revoke a compromised key** | Remove it from the JWKS **and** clear Keycloak's keys cache or suspend the agent; Keycloak may keep a removed key cached |
| **Suspend** | Disable the client; no new tokens; existing access tokens expire quickly |
| **Transfer ownership** | Update `agent_owner` to another eligible person (section 3.4); audit event |
| **Owner leaves** | Periodic job flags the agent for an admin to reassign; whether it is also suspended is an open item (section 3.4) |
| **Delete** | Delete the client (removes the service-account user), its keys and its TozID data shares |
| **Delete a permission** | Removed from every agent after confirmation; tokens already issued with it expire quickly |
| **Delete a tool server** | Deletes its client and all of its permissions, after the same confirmation |

---

## 13. Example: one agent and one permission as realm import JSON

For reference and tests. In production, agents, tool servers and permissions are created through the Agents and Tools APIs in Identity Service.

```json
{
  "clientScopes": [
    {
      "name": "calendar:write",
      "description": "Write calendar",
      "protocol": "openid-connect",
      "attributes": {
        "include.in.token.scope": "true",
        "display.on.consent.screen": "true",
        "consent.screen.text": "Create and change events in your calendar",
        "tozid.tool": "true",
        "tozid.tool.server": "tool-calendar",
        "tozid.tool.risk": "medium"
      },
      "protocolMappers": [
        {
          "name": "audience-calendar",
          "protocol": "openid-connect",
          "protocolMapper": "oidc-audience-mapper",
          "config": {
            "included.custom.audience": "https://mcp-calendar.example.com",
            "access.token.claim": "true"
          }
        }
      ]
    }
  ],
  "scopeMappings": [
    { "clientScope": "calendar:write", "roles": ["calendar-editor"] }
  ],
  "clients": [
    {
      "clientId": "tool-calendar",
      "name": "Calendar (MCP)",
      "protocol": "openid-connect",
      "publicClient": false,
      "serviceAccountsEnabled": false,
      "standardFlowEnabled": false,
      "implicitFlowEnabled": false,
      "directAccessGrantsEnabled": false,
      "attributes": {
        "tozid.tool-server": "true",
        "tozid.tool-server.url": "https://mcp-calendar.example.com"
      }
    },
    {
      "clientId": "agent-planner",
      "name": "Planner Agent",
      "description": "Plans and books meetings",
      "protocol": "openid-connect",
      "publicClient": false,
      "serviceAccountsEnabled": true,
      "standardFlowEnabled": false,
      "implicitFlowEnabled": false,
      "directAccessGrantsEnabled": false,
      "frontchannelLogout": false,
      "consentRequired": true,
      "fullScopeAllowed": false,
      "clientAuthenticatorType": "client-jwt",
      "attributes": {
        "use.jwks.url": "true",
        "jwks.url": "https://tozid.example/agents/agent-planner/jwks.json",
        "token.endpoint.auth.signing.alg": "ES256",
        "dpop.bound.access.tokens": "true",
        "tozid.agent": "true"
      },
      "defaultClientScopes": ["agent-claims"],
      "optionalClientScopes": ["calendar:write"]
    }
  ],
  "users": [
    {
      "username": "service-account-agent-planner",
      "serviceAccountClientId": "agent-planner",
      "attributes": {
        "principal_type": ["agent"],
        "agent_id": ["agent-planner"],
        "agent_display_name": ["Planner Agent"],
        "agent_owner": ["<owner user ID>"],
        "agent_created_by": ["<admin user ID>"],
        "agent_publisher": ["Acme Corp"],
        "agent_version": ["2.3.0"],
        "agent_risk_tier": ["medium"],
        "agent_status": ["active"]
      },
      "groups": ["/agents"]
    }
  ]
}
```

The example assumes the `agent-claims` client scope, the `calendar-editor` role and the `/agents` group already exist. The service-account attributes must be declared in the realm's user profile, or Keycloak may drop them.

---

## 14. Risks and open items

| Item | Notes |
|---|---|
| Preview features | Token exchange delegation, parameterized scopes, Client ID Metadata Documents and SPIFFE federated authentication are preview in 26.8. Decide whether a pilot can run on preview; production should wait or carry tests that pin behaviour. |
| Revocation does not cascade | Exchanged tokens outlive a revoked user token. Needs short lifetimes plus our own revocation mechanism. |
| Admin console fork | The Agents menu is re-applied on each Keycloak upgrade with TozID's other console changes. Keep it a self-contained page that only calls the SDK. |
| Identity Service's Keycloak account | A master admin's username and password, as for users today. It can change any realm, and a lockout or password rule in the master realm stops user and agent creation everywhere. Move to a master service-account client with a signed JWT later, for users and agents together (section 8.6). |
| Partial creates | Create takes several Keycloak calls. The client stays disabled until the end, failures roll back, and a periodic job removes stuck agents (section 8.2). Test the failure paths. |
| Client policy guardrail | Only keeps agent client settings in shape; who may change agent clients rests on Fine-Grained Admin Permissions V2 (section 10). Test both on 26.8. |
| Third parties' clients | Decide who adds the role and audience mapper to a third party's client, or creates a client for one that has none: operators, customer admins (who have no access to Clients), or a TozID page next to Agents (section 8.5). |
| SDK changes | New SDK methods for the Agents and Tools APIs that send a Keycloak bearer token. |
| Owner leaves | Decide whether an agent whose owner is disabled or deleted is suspended at once, after a grace period, or only flagged (section 3.4). |
| Role location | Decide which TozID client in each realm holds `view-agents`, `manage-agents`, `view-tools` and `manage-tools`. |
| Unregistered agents | Discovery is out of scope; agents nobody registered stay invisible. |
| Policy decisions in Keycloak | Keycloak's AuthZEN endpoint is experimental; use an external policy engine for now. |
| Third-party agents | Plan Client ID Metadata Documents as the default, with locked-down Dynamic Client Registration only as a fallback. |
| TozID key sharing | Confirm TozID can share encrypted records to an agent's own key, scoped and time-boxed. |
| First agent mode | Confirm the first release targets delegated agents (acting for a user). |
| Incomplete MCP imports | A server's `scopes_supported` may list only a minimal set; imported permissions need review. |
| Client scope visibility | Confirm which Keycloak admin roles expose client scopes, so customers never see them. |

---

## 15. References

- Keycloak 26.8.0 release notes: https://www.keycloak.org/2026/10/keycloak-2680-released
- Keycloak 26.8 token exchange delegation (Skycloak): https://skycloak.io/blog/keycloak-26-8-token-exchange-delegation-ai-agents/
- Keycloak federated client authentication: https://www.keycloak.org/2026/01/federated-client-authentication
- Keycloak JWT Authorization Grant and identity chaining: https://www.keycloak.org/2026/01/jwt-authorization-grant
- RFC 10070, JWT client authentication audience updates: https://www.rfc-editor.org/rfc/rfc10070.html
- RFC 9068, JWT access token profile: https://www.rfc-editor.org/rfc/rfc9068
- RFC 9449, DPoP: https://www.rfc-editor.org/rfc/rfc9449
- RFC 8707, Resource Indicators: https://www.rfc-editor.org/rfc/rfc8707
- RFC 9728, OAuth 2.0 Protected Resource Metadata: https://www.rfc-editor.org/rfc/rfc9728
- MCP authorization specification: https://modelcontextprotocol.io/specification/latest/basic/authorization
- MCP client registration: https://modelcontextprotocol.io/specification/latest/basic/authorization/client-registration
- OpenID Foundation, Identity Management for Agentic AI: https://openid.net/new-whitepaper-tackles-ai-agent-identity-challenges/
- IETF WIMSE AI Identity Management System (AIMS) draft: https://datatracker.ietf.org/doc/html/draft-ietf-wimse-aims
- OpenID Connect agent identity claims (individual draft): https://datatracker.ietf.org/doc/html/draft-sharif-openid-agent-identity
