import type { EventTone } from "../combat/types";

export interface HudSnapshot {
  health: number;
  healthMax: number;
  stamina: number;
  staminaMax: number;
  critical: number;
  criticalMax: number;
  lastEvent: string;
  lastEventTone: EventTone;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly healthLabel: HTMLSpanElement;
  private readonly healthFill: HTMLDivElement;
  private readonly staminaLabel: HTMLSpanElement;
  private readonly staminaFill: HTMLDivElement;
  private readonly criticalLabel: HTMLSpanElement;
  private readonly criticalFill: HTMLDivElement;
  private readonly eventLine: HTMLParagraphElement;

  constructor(host: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "hud";

    const title = document.createElement("h2");
    title.className = "hud-title";
    title.textContent = "Keyboard Fighting Prototype";

    const stats = document.createElement("div");
    stats.className = "hud-stats";

    const healthRow = this.createBarRow("Health", "health");
    this.healthLabel = healthRow.label;
    this.healthFill = healthRow.fill;

    const staminaRow = this.createBarRow("Stamina", "stamina");
    this.staminaLabel = staminaRow.label;
    this.staminaFill = staminaRow.fill;

    const criticalRow = this.createBarRow("Critical", "critical");
    this.criticalLabel = criticalRow.label;
    this.criticalFill = criticalRow.fill;

    stats.append(healthRow.row, staminaRow.row, criticalRow.row);

    this.eventLine = document.createElement("p");
    this.eventLine.className = "hud-event";

    this.root.append(title, stats, this.eventLine);
    host.appendChild(this.root);
  }

  update(snapshot: HudSnapshot): void {
    this.updateBar(
      this.healthLabel,
      this.healthFill,
      snapshot.health,
      snapshot.healthMax,
      "HP",
    );
    this.updateBar(
      this.staminaLabel,
      this.staminaFill,
      snapshot.stamina,
      snapshot.staminaMax,
      "ST",
    );
    this.updateBar(
      this.criticalLabel,
      this.criticalFill,
      snapshot.critical,
      snapshot.criticalMax,
      "CR",
    );

    this.eventLine.textContent = snapshot.lastEvent;
    this.eventLine.dataset.tone = snapshot.lastEventTone;
  }

  destroy(): void {
    this.root.remove();
  }

  private createBarRow(
    labelText: string,
    accentClass: string,
  ): {
    row: HTMLDivElement;
    label: HTMLSpanElement;
    fill: HTMLDivElement;
  } {
    const row = document.createElement("div");
    row.className = "hud-row";

    const label = document.createElement("span");
    label.className = "hud-row-label";
    label.textContent = labelText;

    const track = document.createElement("div");
    track.className = "hud-track";

    const fill = document.createElement("div");
    fill.className = `hud-fill ${accentClass}`;
    track.appendChild(fill);

    row.append(label, track);

    return {
      row,
      label,
      fill,
    };
  }

  private updateBar(
    label: HTMLSpanElement,
    fill: HTMLDivElement,
    value: number,
    max: number,
    prefix: string,
  ): void {
    const safeValue = Math.max(0, Math.min(max, value));
    const ratio = max === 0 ? 0 : safeValue / max;

    label.textContent = `${prefix} ${Math.round(safeValue)}/${max}`;
    fill.style.width = `${(ratio * 100).toFixed(1)}%`;
  }
}
