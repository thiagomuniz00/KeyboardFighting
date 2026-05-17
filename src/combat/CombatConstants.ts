export const TARGET_FPS = 60;
export const FIXED_TIMESTEP_MS = 1000 / TARGET_FPS;

export const CONTROL_BINDINGS = {
  block: ["KeyW"],
  parry: ["KeyW"],
  roll: ["KeyS"],
  critical: ["KeyD"],
  left: ["ArrowLeft"],
  right: ["ArrowRight"],
  up: ["ArrowUp"],
  down: ["ArrowDown"],
} as const;

export type InputAction = keyof typeof CONTROL_BINDINGS;

export const COMBAT_CONSTANTS = {
  enemy: {
    normal: {
      windupMs: 1000,
      hitWindowMs: 80,
      recoveryMs: 720,
    },
    heavy: {
      windupMs: 1120,
      hitWindowMs: 100,
      recoveryMs: 800,
    },
    heavyEvery: 3,
    vulnerableMs: 1200,
  },
  windows: {
    blockLeadMs: 300,
    parryLeadMs: 100,
    perfectParryMinLeadMs: 30,
    perfectParryMaxLeadMs: 70,
    parryPunishLeadMs: 220,
    rollStartupMs: 80,
    rollIFramesMs: 160,
    rollRecoveryMs: 220,
  },
  stamina: {
    max: 100,
    regenNeutralPerSecond: 14,
    regenDefendingPerSecond: 6,
    blockDrainPerSecond: 10,
    parryCost: 18,
    rollCost: 28,
    failedParryPenalty: 14,
    blockImpactCostNormal: 6,
    blockImpactCostHeavy: 12,
  },
  critical: {
    max: 100,
    cost: 50,
    parryGain: 16,
    perfectParryBonus: 14,
    blockGain: 4,
    rollGain: 6,
    hitTakenGain: 10,
  },
  health: {
    max: 100,
    normalHitDamage: 18,
    heavyHitDamage: 30,
    blockedNormalDamage: 6,
    blockedHeavyDamage: 18,
  },
  movement: {
    maxOffset: 1,
    stepPerSecond: 1.6,
  },
  visuals: {
    eventMessageMs: 1200,
  },
} as const;
