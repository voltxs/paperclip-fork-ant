export { default as manifest } from "./manifest.js";
export { default as plugin } from "./plugin.js";
export { currentIntensity, reinforceTrail, transitionProbabilities, rouletteSelect } from "./engine.js";
export type { SignalType } from "./constants.js";
export {
  PLUGIN_ID,
  PLUGIN_VERSION,
  SIGNAL_TYPES,
  DEFAULT_HALF_LIFE_SEC,
  ACO_ALPHA,
  ACO_BETA,
  JOB_KEYS,
  TOOL_NAMES,
} from "./constants.js";
