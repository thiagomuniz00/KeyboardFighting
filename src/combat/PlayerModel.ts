import { COMBAT_CONSTANTS } from "./CombatConstants";
import type { PlayerState, RollPhase } from "./types";

export type ActionAttemptResult =
  | "started"
  | "locked"
  | "insufficient-stamina"
  | "insufficient-meter";

export class PlayerModel {
  state: PlayerState = "Neutral";
  rollPhase: RollPhase = "none";

  stamina: number = COMBAT_CONSTANTS.stamina.max;
  criticalMeter: number = 0;
  health: number = COMBAT_CONSTANTS.health.max;

  private rollStartupRemainingMs = 0;
  private rollInvulnerableRemainingMs = 0;
  private rollRecoveryRemainingMs = 0;

  private parryPoseRemainingMs = 0;
  private attackPoseRemainingMs = 0;
  private staggerRemainingMs = 0;

  private lastGuardPressMs = Number.NEGATIVE_INFINITY;
  private blockStartedMs = Number.NEGATIVE_INFINITY;

  tick(deltaMs: number, nowMs: number, blockHeld: boolean): void {
    this.updateTimers(deltaMs);

    if (this.staggerRemainingMs > 0) {
      this.state = "Staggered";
      this.regenerateStamina(deltaMs, false);
      return;
    }

    if (this.rollPhase !== "none") {
      this.state = "Rolling";
    } else if (this.attackPoseRemainingMs > 0) {
      this.state = "Attacking";
    } else if (this.parryPoseRemainingMs > 0) {
      this.state = "Parrying";
    } else if (blockHeld && this.stamina > 0) {
      if (this.state !== "Blocking") {
        this.blockStartedMs = nowMs;
      }
      this.state = "Blocking";
      this.consumeStamina(
        (COMBAT_CONSTANTS.stamina.blockDrainPerSecond * deltaMs) / 1000,
      );
    } else {
      this.state = "Neutral";
      this.blockStartedMs = Number.NEGATIVE_INFINITY;
    }

    this.regenerateStamina(deltaMs, this.state === "Blocking");
  }

  registerGuardPress(nowMs: number): void {
    this.lastGuardPressMs = nowMs;
  }

  attemptRoll(): ActionAttemptResult {
    if (this.staggerRemainingMs > 0 || this.rollPhase !== "none") {
      return "locked";
    }

    if (this.stamina < COMBAT_CONSTANTS.stamina.rollCost) {
      return "insufficient-stamina";
    }

    this.consumeStamina(COMBAT_CONSTANTS.stamina.rollCost);
    this.rollStartupRemainingMs = COMBAT_CONSTANTS.windows.rollStartupMs;
    this.rollInvulnerableRemainingMs = COMBAT_CONSTANTS.windows.rollIFramesMs;
    this.rollRecoveryRemainingMs = COMBAT_CONSTANTS.windows.rollRecoveryMs;
    this.state = "Rolling";

    return "started";
  }

  attemptCriticalStrike(): ActionAttemptResult {
    if (this.staggerRemainingMs > 0 || this.rollPhase !== "none") {
      return "locked";
    }

    if (this.criticalMeter < COMBAT_CONSTANTS.critical.cost) {
      return "insufficient-meter";
    }

    this.criticalMeter = Math.max(
      0,
      this.criticalMeter - COMBAT_CONSTANTS.critical.cost,
    );
    this.attackPoseRemainingMs = 220;
    this.state = "Attacking";

    return "started";
  }

  registerParrySuccess(perfect: boolean): void {
    const baseGain = COMBAT_CONSTANTS.critical.parryGain;
    const bonus = perfect ? COMBAT_CONSTANTS.critical.perfectParryBonus : 0;

    this.addCritical(baseGain + bonus);
    this.parryPoseRemainingMs = 100;
    this.state = "Parrying";
  }

  trySpendStamina(amount: number): boolean {
    if (this.stamina < amount) {
      return false;
    }

    this.consumeStamina(amount);
    return true;
  }

  registerBlockSuccess(againstHeavy: boolean): void {
    this.consumeStamina(
      againstHeavy
        ? COMBAT_CONSTANTS.stamina.blockImpactCostHeavy
        : COMBAT_CONSTANTS.stamina.blockImpactCostNormal,
    );
    this.addCritical(COMBAT_CONSTANTS.critical.blockGain);
  }

  registerRollSuccess(): void {
    this.addCritical(COMBAT_CONSTANTS.critical.rollGain);
  }

  registerFailedParry(): void {
    this.consumeStamina(COMBAT_CONSTANTS.stamina.failedParryPenalty);
    this.triggerStagger(180);
  }

  takeDamage(amount: number, grantMeter: boolean): void {
    this.health = Math.max(0, this.health - amount);

    if (grantMeter) {
      this.addCritical(COMBAT_CONSTANTS.critical.hitTakenGain);
    }

    this.triggerStagger(240);
  }

  triggerStagger(durationMs: number): void {
    this.staggerRemainingMs = Math.max(this.staggerRemainingMs, durationMs);
    this.state = "Staggered";
  }

  isBlocking(): boolean {
    return this.state === "Blocking";
  }

  isRollingInvulnerable(): boolean {
    return this.rollPhase === "invulnerable";
  }

  timeSinceGuardPress(nowMs: number): number | null {
    if (!Number.isFinite(this.lastGuardPressMs)) {
      return null;
    }

    return nowMs - this.lastGuardPressMs;
  }

  timeSinceBlockStarted(nowMs: number): number | null {
    if (!Number.isFinite(this.blockStartedMs)) {
      return null;
    }

    return nowMs - this.blockStartedMs;
  }

  private updateTimers(deltaMs: number): void {
    this.parryPoseRemainingMs = Math.max(
      0,
      this.parryPoseRemainingMs - deltaMs,
    );
    this.attackPoseRemainingMs = Math.max(
      0,
      this.attackPoseRemainingMs - deltaMs,
    );
    this.staggerRemainingMs = Math.max(0, this.staggerRemainingMs - deltaMs);

    if (this.rollStartupRemainingMs > 0) {
      this.rollStartupRemainingMs = Math.max(
        0,
        this.rollStartupRemainingMs - deltaMs,
      );
    } else if (this.rollInvulnerableRemainingMs > 0) {
      this.rollInvulnerableRemainingMs = Math.max(
        0,
        this.rollInvulnerableRemainingMs - deltaMs,
      );
    } else if (this.rollRecoveryRemainingMs > 0) {
      this.rollRecoveryRemainingMs = Math.max(
        0,
        this.rollRecoveryRemainingMs - deltaMs,
      );
    }

    if (this.rollStartupRemainingMs > 0) {
      this.rollPhase = "startup";
    } else if (this.rollInvulnerableRemainingMs > 0) {
      this.rollPhase = "invulnerable";
    } else if (this.rollRecoveryRemainingMs > 0) {
      this.rollPhase = "recovery";
    } else {
      this.rollPhase = "none";
    }
  }

  private regenerateStamina(deltaMs: number, defending: boolean): void {
    const regenRate = defending
      ? COMBAT_CONSTANTS.stamina.regenDefendingPerSecond
      : COMBAT_CONSTANTS.stamina.regenNeutralPerSecond;

    const regen = (regenRate * deltaMs) / 1000;
    this.stamina = this.clamp(
      this.stamina + regen,
      0,
      COMBAT_CONSTANTS.stamina.max,
    );
  }

  private consumeStamina(amount: number): void {
    this.stamina = this.clamp(
      this.stamina - amount,
      0,
      COMBAT_CONSTANTS.stamina.max,
    );
  }

  private addCritical(amount: number): void {
    this.criticalMeter = this.clamp(
      this.criticalMeter + amount,
      0,
      COMBAT_CONSTANTS.critical.max,
    );
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }
}
