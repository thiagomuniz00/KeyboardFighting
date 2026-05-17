import type {
  EnemyActionMode,
  EnemyAttackPhaseSnapshot,
} from "../combat/EnemyModel";

export interface TimingOverlaySnapshot {
  frame: number;
  nowMs: number;
  timeToImpactMs: number | null;
  attackPhases: EnemyAttackPhaseSnapshot;
  inputFeedback: {
    block01: number;
    parry01: number;
    roll01: number;
    critical01: number;
  };
  parryLeadMs: number | null;
  blockLeadMs: number | null;
  rollPhase: string;
  enemyIntent: string;
  enemyState: string;
  enemySignal: string;
  enemyActionMode: EnemyActionMode;
  playerState: string;
  gameSpeed: number;
}

interface TimingOverlayOptions {
  initialGameSpeed: number;
  onGameSpeedChange: (nextSpeed: number) => void;
  initialEnemyActionMode: EnemyActionMode;
  onEnemyActionModeChange: (nextMode: EnemyActionMode) => void;
}

export class TimingOverlay {
  private static readonly SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5];

  private readonly root: HTMLDivElement;
  private readonly phaseWindupColumn: HTMLDivElement;
  private readonly phaseWindupFill: HTMLDivElement;
  private readonly phaseHitColumn: HTMLDivElement;
  private readonly phaseHitFill: HTMLDivElement;
  private readonly phaseRecoveryColumn: HTMLDivElement;
  private readonly phaseRecoveryFill: HTMLDivElement;
  private readonly cueLabel: HTMLSpanElement;
  private readonly cueMeta: HTMLParagraphElement;
  private readonly controlsHint: HTMLParagraphElement;
  private readonly debugLine: HTMLParagraphElement;
  private readonly controlRows = new Map<string, HTMLDivElement>();
  private readonly speedButtons = new Map<number, HTMLButtonElement>();
  private readonly actionModeButtons = new Map<
    EnemyActionMode,
    HTMLButtonElement
  >();

  constructor(host: HTMLElement, options: TimingOverlayOptions) {
    this.controlsHint = document.createElement("p");
    this.controlsHint.className = "controls-hint";

    this.root = document.createElement("div");
    this.root.className = "timing-overlay";

    const cueCard = document.createElement("section");
    cueCard.className = "timing-card cue-card";

    const cueHeading = document.createElement("p");
    cueHeading.className = "timing-title";
    cueHeading.textContent = "Enemy Cue";

    const cueTop = document.createElement("div");
    cueTop.className = "cue-top";

    this.cueLabel = document.createElement("span");
    this.cueLabel.className = "cue-label";

    const phaseStrip = document.createElement("div");
    phaseStrip.className = "phase-strip";

    const windupPhase = this.makePhaseColumn("Windup", "phase-windup");
    this.phaseWindupColumn = windupPhase.column;
    this.phaseWindupFill = windupPhase.fill;

    const hitPhase = this.makePhaseColumn("Hit", "phase-hit");
    this.phaseHitColumn = hitPhase.column;
    this.phaseHitFill = hitPhase.fill;

    const recoveryPhase = this.makePhaseColumn("Recovery", "phase-recovery");
    this.phaseRecoveryColumn = recoveryPhase.column;
    this.phaseRecoveryFill = recoveryPhase.fill;

    phaseStrip.append(
      this.phaseWindupColumn,
      this.phaseHitColumn,
      this.phaseRecoveryColumn,
    );

    this.cueMeta = document.createElement("p");
    this.cueMeta.className = "cue-meta";

    cueTop.append(this.cueLabel);
    cueCard.append(cueHeading, cueTop, phaseStrip, this.cueMeta);

    const controlsCard = document.createElement("section");
    controlsCard.className = "timing-card controls-card";

    const controlsHeading = document.createElement("p");
    controlsHeading.className = "timing-title";
    controlsHeading.textContent = "Controls";

    const speedRow = document.createElement("div");
    speedRow.className = "speed-row";

    const speedLabel = document.createElement("span");
    speedLabel.className = "speed-label";
    speedLabel.textContent = "Speed";

    const speedButtons = document.createElement("div");
    speedButtons.className = "speed-buttons";

    for (const speed of TimingOverlay.SPEED_STEPS) {
      const button = document.createElement("button");
      button.className = "speed-button";
      button.type = "button";
      button.textContent = `${speed}x`;
      button.addEventListener("click", () => {
        options.onGameSpeedChange(speed);
      });

      this.speedButtons.set(speed, button);
      speedButtons.appendChild(button);
    }

    speedRow.append(speedLabel, speedButtons);

    const trainingRow = document.createElement("div");
    trainingRow.className = "training-row";

    const trainingLabel = document.createElement("span");
    trainingLabel.className = "training-label";
    trainingLabel.textContent = "Enemy";

    const actionModeButtons = document.createElement("div");
    actionModeButtons.className = "action-mode-buttons";

    for (const mode of ["auto", "normal-only", "heavy-only"] as const) {
      const button = document.createElement("button");
      button.className = "action-mode-button";
      button.type = "button";
      button.textContent = this.actionModeLabel(mode);
      button.addEventListener("click", () => {
        options.onEnemyActionModeChange(mode);
      });

      this.actionModeButtons.set(mode, button);
      actionModeButtons.appendChild(button);
    }

    trainingRow.append(trainingLabel, actionModeButtons);

    const controlsGrid = document.createElement("div");
    controlsGrid.className = "controls-grid";
    controlsGrid.append(
      this.makeControlRow("move", "Move", "Arrows", "Reposition"),
      this.makeControlRow("block", "Block", "W", "Hold"),
      this.makeControlRow("parry", "Parry", "A", "Tap in window"),
      this.makeControlRow("roll", "Roll", "S", "Invulnerable"),
      this.makeControlRow("critical", "Critical", "D", "Blue opening"),
      this.makeControlRow("recover", "Recover", "-", "Wait for stagger"),
    );

    controlsCard.append(
      controlsHeading,
      speedRow,
      trainingRow,
      controlsGrid,
      this.controlsHint,
    );

    this.debugLine = document.createElement("p");
    this.debugLine.className = "timing-debug-line";

    this.root.append(cueCard, controlsCard, this.debugLine);
    host.appendChild(this.root);

    this.applySpeedHighlight(options.initialGameSpeed);
    this.applyActionModeHighlight(options.initialEnemyActionMode);
  }

  update(snapshot: TimingOverlaySnapshot): void {
    const normalizedSignal = this.normalizeSignal(snapshot.enemySignal);

    this.root.dataset.signal = normalizedSignal;
    this.syncAttackPhases(snapshot);
    this.applyInputFeedback(snapshot);

    this.cueLabel.textContent = `${this.capitalize(snapshot.enemyIntent)} | ${snapshot.enemyState}`;
    this.cueMeta.textContent = this.buildCueMeta(snapshot);

    this.applySpeedHighlight(snapshot.gameSpeed);
    this.applyActionModeHighlight(snapshot.enemyActionMode);
    this.applyStanceHighlight(snapshot.playerState);
    this.controlsHint.textContent = this.currentStanceHint(
      snapshot.playerState,
    );

    this.debugLine.textContent = [
      `Frame ${snapshot.frame}`,
      `Time ${Math.round(snapshot.nowMs)}ms`,
      `Speed ${snapshot.gameSpeed.toFixed(2)}x`,
      `Parry ${this.formatMs(snapshot.parryLeadMs)}`,
      `Block ${this.formatMs(snapshot.blockLeadMs)}`,
      `Roll ${snapshot.rollPhase}`,
    ].join(" | ");
  }

  destroy(): void {
    this.root.remove();
  }

  private formatMs(value: number | null): string {
    if (value === null || Number.isNaN(value)) {
      return "n/a";
    }

    return `${Math.round(value)}ms`;
  }

  private syncAttackPhases(snapshot: TimingOverlaySnapshot): void {
    const phases = snapshot.attackPhases;

    this.phaseWindupColumn.style.flexGrow = String(phases.windupMs);
    this.phaseHitColumn.style.flexGrow = String(phases.hitWindowMs);
    this.phaseRecoveryColumn.style.flexGrow = String(phases.recoveryMs);

    this.phaseWindupFill.style.width = `${(this.clamp01(phases.windupProgress01) * 100).toFixed(1)}%`;
    this.phaseHitFill.style.width = `${(this.clamp01(phases.hitWindowProgress01) * 100).toFixed(1)}%`;
    this.phaseRecoveryFill.style.width = `${(this.clamp01(phases.recoveryProgress01) * 100).toFixed(1)}%`;

    this.phaseWindupColumn.classList.toggle(
      "is-active",
      snapshot.enemyState === "Windup",
    );
    this.phaseHitColumn.classList.toggle(
      "is-active",
      snapshot.enemyState === "HitWindow",
    );
    this.phaseRecoveryColumn.classList.toggle(
      "is-active",
      snapshot.enemyState === "Recovery",
    );
  }

  private makePhaseColumn(
    label: string,
    accentClass: string,
  ): {
    column: HTMLDivElement;
    fill: HTMLDivElement;
  } {
    const column = document.createElement("div");
    column.className = `phase-column ${accentClass}`;

    const track = document.createElement("div");
    track.className = "phase-track";

    const fill = document.createElement("div");
    fill.className = "phase-fill";

    const caption = document.createElement("span");
    caption.className = "phase-caption";
    caption.textContent = label;

    track.appendChild(fill);
    column.append(track, caption);

    return {
      column,
      fill,
    };
  }

  private makeControlRow(
    key: string,
    action: string,
    keybind: string,
    note: string,
  ): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "control-row";

    const actionLabel = document.createElement("span");
    actionLabel.className = "control-action";
    actionLabel.textContent = action;

    const keyValue = document.createElement("span");
    keyValue.className = "control-key";
    keyValue.textContent = keybind;

    const noteLabel = document.createElement("span");
    noteLabel.className = "control-note";
    noteLabel.textContent = note;

    row.append(actionLabel, keyValue, noteLabel);
    row.dataset.controlKey = key;
    this.controlRows.set(key, row);

    return row;
  }

  private applyInputFeedback(snapshot: TimingOverlaySnapshot): void {
    this.setControlInputLevel("block", snapshot.inputFeedback.block01);
    this.setControlInputLevel("parry", snapshot.inputFeedback.parry01);
    this.setControlInputLevel("roll", snapshot.inputFeedback.roll01);
    this.setControlInputLevel("critical", snapshot.inputFeedback.critical01);
  }

  private setControlInputLevel(controlKey: string, level01: number): void {
    const row = this.controlRows.get(controlKey);

    if (!row) {
      return;
    }

    const clampedLevel = this.clamp01(level01);
    row.style.setProperty("--input-level", clampedLevel.toFixed(2));
    row.classList.toggle("is-input-active", clampedLevel > 0.01);
  }

  private applySpeedHighlight(activeSpeed: number): void {
    const normalizedActive = this.closestSpeedStep(activeSpeed);

    for (const [speed, button] of this.speedButtons.entries()) {
      const isActive = speed === normalizedActive;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    }
  }

  private applyActionModeHighlight(activeMode: EnemyActionMode): void {
    for (const [mode, button] of this.actionModeButtons.entries()) {
      const isActive = mode === activeMode;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    }
  }

  private applyStanceHighlight(playerState: string): void {
    const activeKey = this.stanceToControlKey(playerState);

    for (const [key, row] of this.controlRows.entries()) {
      row.classList.toggle("is-active", key === activeKey);
    }
  }

  private stanceToControlKey(playerState: string): string {
    if (playerState === "Blocking") {
      return "block";
    }

    if (playerState === "Parrying") {
      return "parry";
    }

    if (playerState === "Rolling") {
      return "roll";
    }

    if (playerState === "Attacking") {
      return "critical";
    }

    if (playerState === "Staggered") {
      return "recover";
    }

    return "move";
  }

  private currentStanceHint(playerState: string): string {
    if (playerState === "Blocking") {
      return "Current stance: Blocking. Keep holding W for guard.";
    }

    if (playerState === "Parrying") {
      return "Current stance: Parrying. You timed the A response.";
    }

    if (playerState === "Rolling") {
      return "Current stance: Rolling. Let invulnerability finish.";
    }

    if (playerState === "Attacking") {
      return "Current stance: Attacking. Critical is being committed.";
    }

    if (playerState === "Staggered") {
      return "Current stance: Staggered. Recover before acting.";
    }

    return "Current stance: Neutral. Read cue and choose your response.";
  }

  private closestSpeedStep(value: number): number {
    let closest = TimingOverlay.SPEED_STEPS[0];
    let smallestDistance = Math.abs(value - closest);

    for (const step of TimingOverlay.SPEED_STEPS) {
      const distance = Math.abs(value - step);
      if (distance < smallestDistance) {
        closest = step;
        smallestDistance = distance;
      }
    }

    return closest;
  }

  private actionModeLabel(mode: EnemyActionMode): string {
    if (mode === "auto") {
      return "Auto";
    }

    if (mode === "normal-only") {
      return "Normal";
    }

    return "Heavy";
  }

  private clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
  }

  private buildCueMeta(snapshot: TimingOverlaySnapshot): string {
    if (snapshot.enemyState === "Windup") {
      return `Impact in ${this.formatMs(snapshot.timeToImpactMs)}`;
    }

    if (snapshot.enemyState === "HitWindow") {
      return "Impact window active.";
    }

    if (snapshot.enemyState === "Vulnerable") {
      return "Blue opening active for critical.";
    }

    return "Enemy is recovering.";
  }

  private normalizeSignal(signal: string): string {
    if (signal === "Red") {
      return "red";
    }

    if (signal === "White") {
      return "white";
    }

    if (signal === "Blue") {
      return "blue";
    }

    if (signal === "Yellow") {
      return "yellow";
    }

    return "none";
  }

  private capitalize(value: string): string {
    if (value.length === 0) {
      return value;
    }

    return value[0].toUpperCase() + value.slice(1);
  }
}
