export const PLUGIN_ID = "paperclip.pheropath";
export const PLUGIN_VERSION = "0.1.0";

// Computed: plugin_<slug>_<sha256(PLUGIN_ID)[0:10]>
// slug = "pheropath", hash = sha256("paperclip.pheropath").slice(0,10) = "c61b8357cb"
export const DB_NAMESPACE = "plugin_pheropath_c61b8357cb";

export const JOB_KEYS = {
  evaporate: "evaporate",
} as const;

export const TOOL_NAMES = {
  depositPheromone: "deposit_pheromone",
  readPheromones: "read_pheromones",
  getBlackboard: "get_blackboard",
} as const;

export const SIGNAL_TYPES = ["TODO", "DANGER", "SAFE"] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

// 4 hours — matches the circuit breaker / auto-release timeout from the architecture spec
export const DEFAULT_HALF_LIFE_SEC = 14400;

// ACO probability formula: p = tau^alpha * eta^beta
// alpha > 1 biases toward exploitation (follow strong trails)
// beta > 1 biases toward exploration (follow heuristics)
export const ACO_ALPHA = 1;
export const ACO_BETA = 2;

// Signals below this threshold are considered evaporated and pruned
export const MIN_INTENSITY_THRESHOLD = 0.01;

// Reinforcement after a successful pass@1: boost SAFE signals by this factor
export const SUCCESS_REINFORCEMENT_FACTOR = 1.2;
