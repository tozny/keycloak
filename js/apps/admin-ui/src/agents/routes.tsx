// TozID: routes of the Agents and Tools pages (TozID Agent Identity design, sections 8.4 and 9.7).
import { lazy } from "react";
import type { Path } from "react-router-dom";
import type { AppRouteObject } from "../routes";
import { generateEncodedPath } from "../utils/generateEncodedPath";

const AgentsSection = lazy(() => import("./AgentsSection"));
const CreateAgent = lazy(() => import("./CreateAgent"));
const AgentDetails = lazy(() => import("./AgentDetails"));
const ToolsSection = lazy(() => import("./ToolsSection"));
const CreateToolServer = lazy(() => import("./CreateToolServer"));
const ToolServerDetails = lazy(() => import("./ToolServerDetails"));

export type AgentTab = "details" | "keys" | "tools" | "activity";
export type ToolServerTab = "permissions" | "agents" | "settings";

// Access is enforced by Identity Service (view-agents, manage-agents, view-tools,
// manage-tools), whose roles the console's access checks don't know about.
const access = "anyone" as const;

export const AgentsRoute: AppRouteObject = {
  path: "/:realm/agents",
  element: <AgentsSection />,
  handle: { access, breadcrumb: (t) => t("tozAgents") },
};

export const CreateAgentRoute: AppRouteObject = {
  path: "/:realm/agents/new",
  element: <CreateAgent />,
  handle: { access, breadcrumb: (t) => t("tozAgentCreate") },
};

export const AgentDetailsRoute: AppRouteObject = {
  path: "/:realm/agents/:agentId/:tab",
  element: <AgentDetails />,
  handle: { access, breadcrumb: (t) => t("tozAgentDetails") },
};

export const ToolsRoute: AppRouteObject = {
  path: "/:realm/tools",
  element: <ToolsSection />,
  handle: { access, breadcrumb: (t) => t("tozTools") },
};

export const CreateToolServerRoute: AppRouteObject = {
  path: "/:realm/tools/new",
  element: <CreateToolServer />,
  handle: { access, breadcrumb: (t) => t("tozToolServerAdd") },
};

export const ToolServerDetailsRoute: AppRouteObject = {
  path: "/:realm/tools/:serverId/:tab",
  element: <ToolServerDetails />,
  handle: { access, breadcrumb: (t) => t("tozToolServerDetails") },
};

export const toAgents = (params: { realm: string }): Partial<Path> => ({
  pathname: generateEncodedPath(AgentsRoute.path, params),
});

export const toCreateAgent = (params: { realm: string }): Partial<Path> => ({
  pathname: generateEncodedPath(CreateAgentRoute.path, params),
});

export const toAgentDetails = (params: {
  realm: string;
  agentId: string;
  tab: AgentTab;
}): Partial<Path> => ({
  pathname: generateEncodedPath(AgentDetailsRoute.path, params),
});

export const toTools = (params: { realm: string }): Partial<Path> => ({
  pathname: generateEncodedPath(ToolsRoute.path, params),
});

export const toCreateToolServer = (params: {
  realm: string;
}): Partial<Path> => ({
  pathname: generateEncodedPath(CreateToolServerRoute.path, params),
});

export const toToolServerDetails = (params: {
  realm: string;
  serverId: string;
  tab: ToolServerTab;
}): Partial<Path> => ({
  pathname: generateEncodedPath(ToolServerDetailsRoute.path, params),
});

const routes: AppRouteObject[] = [
  AgentsRoute,
  CreateAgentRoute,
  AgentDetailsRoute,
  ToolsRoute,
  CreateToolServerRoute,
  ToolServerDetailsRoute,
];

export default routes;
