import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";
import { PLUGIN_ID, PLUGIN_VERSION, JOB_KEYS, TOOL_NAMES, SIGNAL_TYPES } from "./constants.js";

const manifest: PaperclipPluginManifestV1 = {
  id: PLUGIN_ID,
  apiVersion: 1,
  version: PLUGIN_VERSION,
  displayName: "PheroPath",
  description:
    "Stigmergic coordination engine for Paperclip. Implements Ant Colony Optimization via pheromone signals (TODO/DANGER/SAFE) that agents deposit on issues and files. Enables decentralized, emergent task routing without a central orchestrator.",
  author: "Paperclip Fork Ant",
  categories: ["automation"],
  capabilities: [
    "database.namespace.read",
    "database.namespace.write",
    "database.namespace.migrate",
    "jobs.schedule",
    "agent.tools.register",
    "events.subscribe",
    "issues.read",
    "agents.read",
    "activity.log.write",
    "metrics.write",
    "plugin.state.read",
    "plugin.state.write",
    "ui.detailTab.register",
    "ui.dashboardWidget.register",
  ],
  entrypoints: {
    worker: "./dist/worker.js",
    ui: "./dist/ui",
  },
  database: {
    namespaceSlug: "pheropath",
    migrationsDir: "./migrations",
    coreReadTables: ["issues", "agents"],
  },
  jobs: [
    {
      jobKey: JOB_KEYS.evaporate,
      displayName: "Pheromone Evaporation",
      description:
        "Decays all active pheromone signals according to their half-life. Signals that drop below the minimum threshold are pruned. Runs every minute.",
      schedule: "* * * * *",
    },
  ],
  tools: [
    {
      name: TOOL_NAMES.depositPheromone,
      displayName: "Deposit Pheromone Signal",
      description:
        "Deposit a stigmergic signal on a task. Signal types: TODO (work needed), DANGER (risk detected), SAFE (validated and ready). Other agents scan the blackboard and react based on signal intensity.",
      parametersSchema: {
        type: "object",
        properties: {
          issueId: { type: "string", description: "UUID of the target issue/task" },
          signalType: {
            type: "string",
            enum: [...SIGNAL_TYPES],
            description: "TODO = work needed, DANGER = risk, SAFE = validated",
          },
          filePath: { type: "string", description: "Optional file path associated with the signal" },
          halfLifeSec: {
            type: "number",
            description: "Signal half-life in seconds (default: 14400 = 4 hours)",
            default: 14400,
          },
          data: { type: "object", description: "Optional structured metadata" },
        },
        required: ["issueId", "signalType"],
      },
    },
    {
      name: TOOL_NAMES.readPheromones,
      displayName: "Read Pheromone Signals",
      description:
        "Read all active pheromone signals for a specific issue, sorted by intensity. Use this before starting work to understand what other agents have flagged.",
      parametersSchema: {
        type: "object",
        properties: {
          issueId: { type: "string", description: "UUID of the issue to inspect" },
        },
        required: ["issueId"],
      },
    },
    {
      name: TOOL_NAMES.getBlackboard,
      displayName: "Get Blackboard State",
      description:
        "Get the full blackboard: all active pheromone signals across all issues for this company, sorted by intensity. Use this to find the highest-priority work to claim.",
      parametersSchema: {
        type: "object",
        properties: {
          signalType: {
            type: "string",
            enum: [...SIGNAL_TYPES],
            description: "Filter by signal type",
          },
          minIntensity: {
            type: "number",
            description: "Minimum intensity threshold 0-1 (default: 0.1)",
            default: 0.1,
          },
          limit: {
            type: "number",
            description: "Maximum results to return (default: 20)",
            default: 20,
          },
        },
      },
    },
  ],
  ui: {
    slots: [
      {
        type: "detailTab" as const,
        id: "phero-signals-tab",
        displayName: "PheroPath Signals",
        exportName: "PheroSignalsTab",
        entityTypes: ["issue"],
      },
      {
        type: "dashboardWidget" as const,
        id: "phero-blackboard-widget",
        displayName: "PheroPath Blackboard",
        exportName: "PheroBlackboardWidget",
      },
    ],
  },
};

export default manifest;
