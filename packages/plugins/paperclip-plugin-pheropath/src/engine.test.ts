import { describe, it, expect } from "vitest";
import {
  currentIntensity,
  reinforceTrail,
  transitionProbabilities,
  rouletteSelect,
} from "./engine.js";

describe("currentIntensity", () => {
  it("returns base intensity at age 0", () => {
    expect(currentIntensity(1.0, 14400, 0)).toBe(1.0);
  });

  it("returns ~0.5 at one half-life", () => {
    const intensity = currentIntensity(1.0, 14400, 14400);
    expect(intensity).toBeCloseTo(0.5, 3);
  });

  it("returns ~0.25 at two half-lives", () => {
    const intensity = currentIntensity(1.0, 14400, 28800);
    expect(intensity).toBeCloseTo(0.25, 3);
  });

  it("handles zero halfLifeSec gracefully", () => {
    expect(currentIntensity(1.0, 0, 1000)).toBe(1.0);
  });

  it("handles negative age gracefully", () => {
    expect(currentIntensity(1.0, 14400, -1)).toBe(1.0);
  });
});

describe("reinforceTrail", () => {
  it("applies standard ACO reinforcement formula", () => {
    // τ ← (1 - 0.05) * 1.0 + 1.0 / 1.0 = 0.95 + 1.0 = 1.95
    expect(reinforceTrail(1.0, 0.05, 1.0, 1.0)).toBeCloseTo(1.95, 5);
  });

  it("returns tau unchanged when fitness is 0", () => {
    expect(reinforceTrail(0.8, 0.05, 1.0, 0)).toBe(0.8);
  });
});

describe("transitionProbabilities", () => {
  it("returns empty array for empty input", () => {
    expect(transitionProbabilities([])).toEqual([]);
  });

  it("probabilities sum to 1.0", () => {
    const probs = transitionProbabilities([
      { tau: 0.8, eta: 1.0 },
      { tau: 0.4, eta: 2.0 },
      { tau: 0.6, eta: 1.5 },
    ]);
    const sum = probs.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1.0, 10);
  });

  it("equal candidates get equal probability", () => {
    const probs = transitionProbabilities([
      { tau: 1.0, eta: 1.0 },
      { tau: 1.0, eta: 1.0 },
    ]);
    expect(probs[0]).toBeCloseTo(0.5, 10);
    expect(probs[1]).toBeCloseTo(0.5, 10);
  });

  it("higher tau gets higher probability (with alpha=1, beta=2)", () => {
    const probs = transitionProbabilities([
      { tau: 2.0, eta: 1.0 },
      { tau: 1.0, eta: 1.0 },
    ]);
    expect(probs[0]!).toBeGreaterThan(probs[1]!);
  });

  it("returns uniform distribution when all weights are zero", () => {
    const probs = transitionProbabilities([
      { tau: 0, eta: 0 },
      { tau: 0, eta: 0 },
    ]);
    expect(probs[0]).toBeCloseTo(0.5, 10);
  });
});

describe("rouletteSelect", () => {
  it("always returns a valid index", () => {
    const probs = [0.2, 0.5, 0.3];
    for (let i = 0; i < 100; i++) {
      const idx = rouletteSelect(probs);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(probs.length);
    }
  });

  it("returns 0 for single-element array", () => {
    expect(rouletteSelect([1.0])).toBe(0);
  });
});
