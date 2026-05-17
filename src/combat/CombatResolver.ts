import { COMBAT_CONSTANTS } from "./CombatConstants";
import { EnemyModel } from "./EnemyModel";
import { PlayerModel } from "./PlayerModel";
import type { CombatEvent, EnemyIntentType, EventTone } from "./types";

export class CombatResolver {
  resolveImpact(
    nowMs: number,
    enemy: EnemyModel,
    player: PlayerModel,
  ): CombatEvent {
    const intent = enemy.intentType;
    const guardLeadMs = player.timeSinceGuardPress(nowMs);

    if (player.isRollingInvulnerable()) {
      player.registerRollSuccess();
      enemy.interruptToRecovery();
      return this.makeEvent("impact", "Roll dodge succeeded.", "good", nowMs);
    }

    if (
      this.isParrySuccessful(guardLeadMs) &&
      player.trySpendStamina(COMBAT_CONSTANTS.stamina.parryCost)
    ) {
      const perfect = this.isPerfectParry(guardLeadMs);
      player.registerParrySuccess(perfect);

      if (perfect) {
        enemy.openVulnerable(COMBAT_CONSTANTS.enemy.vulnerableMs);
        return this.makeEvent(
          "impact",
          "Perfect parry opened a critical window.",
          "good",
          nowMs,
        );
      }

      enemy.interruptToRecovery();
      return this.makeEvent(
        "impact",
        "Parry interrupted the attack.",
        "good",
        nowMs,
      );
    }

    if (player.isBlocking()) {
      player.registerBlockSuccess(intent === "heavy");
      const blockedDamage =
        intent === "heavy"
          ? COMBAT_CONSTANTS.health.blockedHeavyDamage
          : COMBAT_CONSTANTS.health.blockedNormalDamage;
      player.takeDamage(blockedDamage, false);

      if (intent === "heavy") {
        player.triggerStagger(140);
      }

      return this.makeEvent(
        "impact",
        intent === "heavy"
          ? "Heavy attack blocked, guard rattled."
          : "Block absorbed the strike.",
        intent === "heavy" ? "bad" : "neutral",
        nowMs,
      );
    }

    if (this.isParryMissed(guardLeadMs)) {
      player.registerFailedParry();
    }

    const directDamage =
      intent === "heavy"
        ? COMBAT_CONSTANTS.health.heavyHitDamage
        : COMBAT_CONSTANTS.health.normalHitDamage;

    player.takeDamage(directDamage, true);

    return this.makeEvent("impact", this.hitMessage(intent), "bad", nowMs);
  }

  tryCritical(
    nowMs: number,
    enemy: EnemyModel,
    player: PlayerModel,
  ): CombatEvent {
    if (!enemy.isVulnerable()) {
      return this.makeEvent(
        "critical",
        "No blue opening for critical.",
        "neutral",
        nowMs,
      );
    }

    const attempt = player.attemptCriticalStrike();

    if (attempt === "insufficient-meter") {
      return this.makeEvent(
        "critical",
        "Critical meter is below 50.",
        "neutral",
        nowMs,
      );
    }

    if (attempt === "locked") {
      return this.makeEvent(
        "critical",
        "Cannot critical during roll or stagger.",
        "neutral",
        nowMs,
      );
    }

    enemy.consumeCriticalHit();
    return this.makeEvent(
      "critical",
      "Critical strike executed.",
      "good",
      nowMs,
    );
  }

  private isParrySuccessful(parryLeadMs: number | null): boolean {
    if (parryLeadMs === null) {
      return false;
    }

    return (
      parryLeadMs >= 0 && parryLeadMs <= COMBAT_CONSTANTS.windows.parryLeadMs
    );
  }

  private isPerfectParry(parryLeadMs: number | null): boolean {
    if (parryLeadMs === null) {
      return false;
    }

    return (
      parryLeadMs >= COMBAT_CONSTANTS.windows.perfectParryMinLeadMs &&
      parryLeadMs <= COMBAT_CONSTANTS.windows.perfectParryMaxLeadMs
    );
  }

  private isParryMissed(parryLeadMs: number | null): boolean {
    if (parryLeadMs === null) {
      return false;
    }

    return (
      parryLeadMs >= 0 &&
      parryLeadMs <= COMBAT_CONSTANTS.windows.parryPunishLeadMs
    );
  }

  private hitMessage(intent: EnemyIntentType): string {
    if (intent === "heavy") {
      return "Heavy strike connected.";
    }

    return "Attack connected.";
  }

  private makeEvent(
    kind: CombatEvent["kind"],
    message: string,
    tone: EventTone,
    timestampMs: number,
  ): CombatEvent {
    return {
      kind,
      message,
      tone,
      timestampMs,
    };
  }
}
