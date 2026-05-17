import { COMBAT_CONSTANTS } from "./CombatConstants";
import type { EnemyIntentType, EnemySignal, EnemyState } from "./types";

interface IntentProfile {
  windupMs: number;
  hitWindowMs: number;
  recoveryMs: number;
}

export type EnemyActionMode = "auto" | "normal-only" | "heavy-only";

export interface EnemyTickInfo {
  impactTriggered: boolean;
  timeToImpactMs: number | null;
  intentType: EnemyIntentType;
}

export interface EnemyAttackPhaseSnapshot {
  windupMs: number;
  hitWindowMs: number;
  recoveryMs: number;
  windupProgress01: number;
  hitWindowProgress01: number;
  recoveryProgress01: number;
}

export class EnemyModel {
  state: EnemyState = "Windup";
  signal: EnemySignal = "White";
  intentType: EnemyIntentType = "normal";

  private actionMode: EnemyActionMode = "auto";
  private cycleElapsedMs = 0;
  private vulnerableRemainingMs = 0;
  private attackCount = 1;

  update(deltaMs: number): EnemyTickInfo {
    if (this.vulnerableRemainingMs > 0) {
      this.vulnerableRemainingMs = Math.max(
        0,
        this.vulnerableRemainingMs - deltaMs,
      );
      this.state = "Vulnerable";
      this.signal = "Blue";

      if (this.vulnerableRemainingMs <= 0) {
        this.beginNextCycle();
      }

      return {
        impactTriggered: false,
        timeToImpactMs: null,
        intentType: this.intentType,
      };
    }

    const profile = this.profileForIntent(this.intentType);
    const previousElapsed = this.cycleElapsedMs;
    this.cycleElapsedMs += deltaMs;

    const impactTriggered =
      previousElapsed < profile.windupMs &&
      this.cycleElapsedMs >= profile.windupMs;

    const cycleDuration =
      profile.windupMs + profile.hitWindowMs + profile.recoveryMs;
    if (this.cycleElapsedMs >= cycleDuration) {
      this.beginNextCycle();
    }

    const timeToImpactMs = this.syncState();

    return {
      impactTriggered,
      timeToImpactMs,
      intentType: this.intentType,
    };
  }

  openVulnerable(durationMs: number): void {
    this.vulnerableRemainingMs = durationMs;
    this.state = "Vulnerable";
    this.signal = "Blue";
  }

  consumeCriticalHit(): void {
    if (!this.isVulnerable()) {
      return;
    }

    this.vulnerableRemainingMs = 0;
    this.beginNextCycle();
  }

  interruptToRecovery(): void {
    if (this.isVulnerable()) {
      return;
    }

    const profile = this.profileForIntent(this.intentType);
    this.cycleElapsedMs = profile.windupMs + profile.hitWindowMs;
    this.syncState();
  }

  isVulnerable(): boolean {
    return this.state === "Vulnerable";
  }

  getActionMode(): EnemyActionMode {
    return this.actionMode;
  }

  setActionMode(nextMode: EnemyActionMode): boolean {
    if (nextMode === this.actionMode) {
      return false;
    }

    this.actionMode = nextMode;
    this.resetToWindup(this.resolveIntentForMode());
    return true;
  }

  getCueProgress01(timeToImpactMs: number | null): number {
    if (this.state === "Windup") {
      const windupMs = this.profileForIntent(this.intentType).windupMs;
      const remainingMs = timeToImpactMs ?? windupMs;
      return this.clamp01(1 - remainingMs / windupMs);
    }

    if (this.state === "HitWindow") {
      return 1;
    }

    if (this.state === "Vulnerable") {
      return this.clamp01(
        this.vulnerableRemainingMs / COMBAT_CONSTANTS.enemy.vulnerableMs,
      );
    }

    return 0;
  }

  getAttackPhaseSnapshot(): EnemyAttackPhaseSnapshot {
    const profile = this.profileForIntent(this.intentType);

    const windupProgress = this.clamp01(this.cycleElapsedMs / profile.windupMs);
    const hitWindowProgress = this.clamp01(
      (this.cycleElapsedMs - profile.windupMs) / profile.hitWindowMs,
    );
    const recoveryProgress = this.clamp01(
      (this.cycleElapsedMs - profile.windupMs - profile.hitWindowMs) /
        profile.recoveryMs,
    );

    if (this.state === "Windup") {
      return {
        windupMs: profile.windupMs,
        hitWindowMs: profile.hitWindowMs,
        recoveryMs: profile.recoveryMs,
        windupProgress01: windupProgress,
        hitWindowProgress01: 0,
        recoveryProgress01: 0,
      };
    }

    if (this.state === "HitWindow") {
      return {
        windupMs: profile.windupMs,
        hitWindowMs: profile.hitWindowMs,
        recoveryMs: profile.recoveryMs,
        windupProgress01: 1,
        hitWindowProgress01: hitWindowProgress,
        recoveryProgress01: 0,
      };
    }

    if (this.state === "Recovery") {
      return {
        windupMs: profile.windupMs,
        hitWindowMs: profile.hitWindowMs,
        recoveryMs: profile.recoveryMs,
        windupProgress01: 1,
        hitWindowProgress01: 1,
        recoveryProgress01: recoveryProgress,
      };
    }

    return {
      windupMs: profile.windupMs,
      hitWindowMs: profile.hitWindowMs,
      recoveryMs: profile.recoveryMs,
      windupProgress01: 0,
      hitWindowProgress01: 0,
      recoveryProgress01: 0,
    };
  }

  private beginNextCycle(): void {
    this.attackCount += 1;
    this.resetToWindup(this.resolveIntentForMode());
  }

  private syncState(): number | null {
    if (this.isVulnerable()) {
      this.state = "Vulnerable";
      this.signal = "Blue";
      return null;
    }

    const profile = this.profileForIntent(this.intentType);

    if (this.cycleElapsedMs < profile.windupMs) {
      this.state = "Windup";
      this.signal = this.intentType === "heavy" ? "Red" : "White";
      return profile.windupMs - this.cycleElapsedMs;
    }

    if (this.cycleElapsedMs < profile.windupMs + profile.hitWindowMs) {
      this.state = "HitWindow";
      this.signal = "None";
      return 0;
    }

    this.state = "Recovery";
    this.signal = "None";
    return null;
  }

  private profileForIntent(intentType: EnemyIntentType): IntentProfile {
    if (intentType === "heavy") {
      return COMBAT_CONSTANTS.enemy.heavy;
    }

    return COMBAT_CONSTANTS.enemy.normal;
  }

  private resolveIntentForMode(): EnemyIntentType {
    if (this.actionMode === "normal-only") {
      return "normal";
    }

    if (this.actionMode === "heavy-only") {
      return "heavy";
    }

    return this.attackCount % COMBAT_CONSTANTS.enemy.heavyEvery === 0
      ? "heavy"
      : "normal";
  }

  private resetToWindup(intentType: EnemyIntentType): void {
    this.cycleElapsedMs = 0;
    this.vulnerableRemainingMs = 0;
    this.intentType = intentType;
    this.state = "Windup";
    this.signal = intentType === "heavy" ? "Red" : "White";
  }

  private clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
  }
}
