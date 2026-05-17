export type EnemySignal = "None" | "White" | "Red" | "Blue" | "Yellow";
export type EnemyIntentType = "normal" | "heavy";

export type EnemyState = "Windup" | "HitWindow" | "Recovery" | "Vulnerable";

export type PlayerState =
  | "Neutral"
  | "Blocking"
  | "Parrying"
  | "Rolling"
  | "Attacking"
  | "Staggered";

export type RollPhase = "none" | "startup" | "invulnerable" | "recovery";

export type EventTone = "good" | "bad" | "neutral";

export interface CombatEvent {
  kind: "impact" | "input" | "critical";
  message: string;
  tone: EventTone;
  timestampMs: number;
}
