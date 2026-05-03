import { ACO_ALPHA, ACO_BETA } from "./constants.js";

/**
 * Computes current pheromone intensity using exponential decay.
 *
 * Pattern borrowed from pentest-swarm-ai's HalfLifeSec model.
 * intensity(t) = base * e^(-λ * age)  where λ = ln(2) / halfLifeSec
 */
export function currentIntensity(
  base: number,
  halfLifeSec: number,
  ageSeconds: number,
): number {
  if (halfLifeSec <= 0 || ageSeconds <= 0) return base;
  const lambda = Math.LN2 / halfLifeSec;
  return base * Math.exp(-lambda * ageSeconds);
}

/**
 * Pheromone reinforcement after a successful agent pass.
 *
 * τ ← (1 - ρ) * τ + Q / f(P)
 * where ρ is evaporation rate, Q is reinforcement constant, f(P) is fitness score.
 */
export function reinforceTrail(
  tau: number,
  rho: number,
  Q: number,
  fitness: number,
): number {
  if (fitness <= 0) return tau;
  return (1 - rho) * tau + Q / fitness;
}

/**
 * ACO transition probability for a set of agent candidates.
 *
 * p_ij = (tau^α * eta^β) / Σ(tau^α * eta^β)
 *
 * Returns a normalized probability distribution over candidates.
 * Sum of returned values is always 1.0.
 */
export function transitionProbabilities(
  candidates: Array<{ tau: number; eta: number }>,
  alpha = ACO_ALPHA,
  beta = ACO_BETA,
): number[] {
  if (candidates.length === 0) return [];
  const weights = candidates.map(
    (c) => Math.pow(Math.max(c.tau, 0), alpha) * Math.pow(Math.max(c.eta, 1e-9), beta),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  if (total === 0) return candidates.map(() => 1 / candidates.length);
  return weights.map((w) => w / total);
}

/**
 * Roulette-wheel selection: picks one candidate index proportional to its probability.
 */
export function rouletteSelect(probabilities: number[]): number {
  const r = Math.random();
  let cumulative = 0;
  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i]!;
    if (r <= cumulative) return i;
  }
  return probabilities.length - 1;
}
