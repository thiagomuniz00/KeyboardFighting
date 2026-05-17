import { Application, Container, Graphics } from "pixi.js";

import {
  COMBAT_CONSTANTS,
  CONTROL_BINDINGS,
  FIXED_TIMESTEP_MS,
} from "../combat/CombatConstants";
import { CombatResolver } from "../combat/CombatResolver";
import { EnemyModel, type EnemyActionMode } from "../combat/EnemyModel";
import { PlayerModel, type ActionAttemptResult } from "../combat/PlayerModel";
import type { CombatEvent, EnemySignal, EventTone } from "../combat/types";
import { GameLoop } from "../core/GameLoop";
import { TimingOverlay } from "../debug/TimingOverlay";
import { InputBuffer } from "../input/InputBuffer";
import { Hud } from "../ui/Hud";

export class GameScene {
  private static readonly MIN_GAME_SPEED = 0.5;
  private static readonly MAX_GAME_SPEED = 1.75;
  private static readonly ACTION_INPUT_PULSE_MS = 220;

  private readonly app: Application;

  private readonly loop: GameLoop;
  private readonly input = new InputBuffer(CONTROL_BINDINGS);
  private readonly player = new PlayerModel();
  private readonly enemy = new EnemyModel();
  private readonly resolver = new CombatResolver();

  private readonly hud: Hud;
  private readonly overlay: TimingOverlay;
  private readonly successBanner: HTMLDivElement;

  private readonly world = new Container();
  private readonly backdrop = new Graphics();
  private readonly floor = new Graphics();
  private readonly enemyRing = new Graphics();

  private frame = 0;
  private nowMs = 0;
  private signalPulseMs = 0;
  private timeToImpactMs: number | null = null;
  private lastParryLeadMs: number | null = null;
  private lastBlockLeadMs: number | null = null;
  private eventAgeMs = 0;
  private isGameOver = false;
  private gameSpeed = GameScene.MIN_GAME_SPEED;
  private actionInputPulse = {
    blockMs: 0,
    rollMs: 0,
    criticalMs: 0,
  };

  private lastEvent: CombatEvent = {
    kind: "input",
    message: "Read the enemy signal and react.",
    tone: "neutral",
    timestampMs: 0,
  };

  constructor(app: Application, host: HTMLElement) {
    this.app = app;
    this.app.stage.addChild(this.world);
    this.world.addChild(this.backdrop, this.floor, this.enemyRing);

    this.hud = new Hud(host);
    this.overlay = new TimingOverlay(host, {
      initialGameSpeed: this.gameSpeed,
      onGameSpeedChange: this.setGameSpeed,
      initialEnemyActionMode: this.enemy.getActionMode(),
      onEnemyActionModeChange: this.setEnemyActionMode,
    });

    this.successBanner = document.createElement("div");
    this.successBanner.className = "action-banner";
    host.appendChild(this.successBanner);

    this.drawArena();
    this.updateEnemyVisuals();

    window.addEventListener("resize", this.onResize);

    this.loop = new GameLoop(FIXED_TIMESTEP_MS, this.update, this.render);
  }

  start(): void {
    this.loop.start();
  }

  destroy(): void {
    this.loop.stop();
    this.input.dispose();
    this.hud.destroy();
    this.overlay.destroy();
    this.successBanner.remove();
    window.removeEventListener("resize", this.onResize);
  }

  private readonly update = (
    deltaMs: number,
    frame: number,
    _elapsedMs: number,
  ): void => {
    this.frame = frame;
    const simulationDeltaMs = deltaMs * this.gameSpeed;
    this.nowMs += simulationDeltaMs;
    this.eventAgeMs += deltaMs;

    this.input.sync(frame, this.nowMs);

    const blockHeld = this.input.isActionDown("block");
    const blockPressed = this.input.wasActionPressed("block");
    const rollPressed = this.input.wasActionPressed("roll");
    const criticalPressed = this.input.wasActionPressed("critical");

    this.updateActionInputPulse(deltaMs, {
      blockHeld,
      blockPressed,
      rollPressed,
      criticalPressed,
    });

    if (!this.isGameOver) {
      if (blockPressed) {
        this.player.registerGuardPress(this.nowMs);
      }

      this.handleActionInputs(this.nowMs, {
        rollPressed,
      });

      this.player.tick(simulationDeltaMs, this.nowMs, blockHeld);

      const enemyTick = this.enemy.update(simulationDeltaMs);
      this.timeToImpactMs = enemyTick.timeToImpactMs;

      if (enemyTick.impactTriggered) {
        this.lastParryLeadMs = this.player.timeSinceGuardPress(this.nowMs);
        this.lastBlockLeadMs = this.player.timeSinceBlockStarted(this.nowMs);
        this.pushEvent(
          this.resolver.resolveImpact(this.nowMs, this.enemy, this.player),
        );
      }

      if (criticalPressed) {
        this.pushEvent(
          this.resolver.tryCritical(this.nowMs, this.enemy, this.player),
        );
      }

      if (this.player.health <= 0) {
        this.isGameOver = true;
        this.pushEvent({
          kind: "input",
          message: "Player down. Refresh the page to restart.",
          tone: "bad",
          timestampMs: this.nowMs,
        });
      }
    }

    this.signalPulseMs += simulationDeltaMs;
    this.updateEnemyVisuals();
    this.syncUi();
  };

  private updateActionInputPulse(
    deltaMs: number,
    inputSnapshot: {
      blockHeld: boolean;
      blockPressed: boolean;
      rollPressed: boolean;
      criticalPressed: boolean;
    },
  ): void {
    const decay = (valueMs: number): number => Math.max(0, valueMs - deltaMs);

    this.actionInputPulse.blockMs =
      inputSnapshot.blockHeld || inputSnapshot.blockPressed
        ? GameScene.ACTION_INPUT_PULSE_MS
        : decay(this.actionInputPulse.blockMs);

    this.actionInputPulse.rollMs = inputSnapshot.rollPressed
      ? GameScene.ACTION_INPUT_PULSE_MS
      : decay(this.actionInputPulse.rollMs);

    this.actionInputPulse.criticalMs = inputSnapshot.criticalPressed
      ? GameScene.ACTION_INPUT_PULSE_MS
      : decay(this.actionInputPulse.criticalMs);
  }

  private readonly render = (_alpha: number): void => {
    this.app.render();
  };

  private readonly onResize = (): void => {
    this.drawArena();
    this.updateEnemyVisuals();
  };

  private handleActionInputs(
    nowMs: number,
    pressed: {
      rollPressed: boolean;
    },
  ): void {
    if (pressed.rollPressed) {
      const result = this.player.attemptRoll();
      this.pushAttemptFeedback("Roll", result, nowMs);
    }
  }

  private pushAttemptFeedback(
    actionName: string,
    result: ActionAttemptResult,
    nowMs: number,
  ): void {
    if (result === "started") {
      this.pushEvent(
        this.makeInputEvent(`${actionName} input accepted.`, "good", nowMs),
      );
      return;
    }

    if (result === "locked") {
      this.pushEvent(
        this.makeInputEvent(
          `${actionName} unavailable in the current state.`,
          "neutral",
          nowMs,
        ),
      );
      return;
    }

    if (result === "insufficient-stamina") {
      this.pushEvent(
        this.makeInputEvent(
          `Not enough stamina for ${actionName.toLowerCase()}.`,
          "neutral",
          nowMs,
        ),
      );
      return;
    }

    this.pushEvent(
      this.makeInputEvent("Critical meter is below 50.", "neutral", nowMs),
    );
  }

  private pushEvent(event: CombatEvent): void {
    this.lastEvent = event;
    this.eventAgeMs = 0;
    this.showSuccessBannerIfApplicable(event);
  }

  private makeInputEvent(
    message: string,
    tone: EventTone,
    timestampMs: number,
  ): CombatEvent {
    return {
      kind: "input",
      message,
      tone,
      timestampMs,
    };
  }

  private readonly setGameSpeed = (nextSpeed: number): void => {
    const clampedSpeed = Math.max(
      GameScene.MIN_GAME_SPEED,
      Math.min(GameScene.MAX_GAME_SPEED, nextSpeed),
    );

    if (Math.abs(clampedSpeed - this.gameSpeed) < 0.001) {
      return;
    }

    this.gameSpeed = clampedSpeed;
    this.pushEvent(
      this.makeInputEvent(
        `Game speed set to ${clampedSpeed.toFixed(2)}x.`,
        "neutral",
        this.nowMs,
      ),
    );
  };

  private readonly setEnemyActionMode = (nextMode: EnemyActionMode): void => {
    const didChange = this.enemy.setActionMode(nextMode);

    if (!didChange) {
      return;
    }

    const label =
      nextMode === "auto"
        ? "Auto"
        : nextMode === "normal-only"
          ? "Normal Only"
          : "Heavy Only";

    this.pushEvent(
      this.makeInputEvent(
        `Enemy training mode: ${label}.`,
        "neutral",
        this.nowMs,
      ),
    );
  };

  private showSuccessBannerIfApplicable(event: CombatEvent): void {
    const label = this.successBannerLabelForEvent(event);

    if (!label) {
      return;
    }

    this.successBanner.textContent = label;
    this.successBanner.dataset.tone = event.tone;
    this.successBanner.classList.remove("is-visible");

    // Force a layout pass so the animation restarts on repeated successful actions.
    void this.successBanner.offsetWidth;

    this.successBanner.classList.add("is-visible");
  }

  private successBannerLabelForEvent(event: CombatEvent): string | null {
    const message = event.message;

    if (message.includes("Perfect parry")) {
      return "PERFECT PARRY";
    }

    if (message.includes("Parry interrupted")) {
      return "PARRY";
    }

    if (message.includes("Roll dodge")) {
      return "DODGE";
    }

    if (message.includes("Block absorbed")) {
      return "BLOCK";
    }

    if (message.includes("Critical strike executed")) {
      return "CRITICAL";
    }

    return null;
  }

  private syncUi(): void {
    const showRecentEvent =
      this.eventAgeMs <= COMBAT_CONSTANTS.visuals.eventMessageMs;
    const eventText = showRecentEvent
      ? this.lastEvent.message
      : "Read signal -> react -> resolve.";

    const eventTone: EventTone = showRecentEvent
      ? this.lastEvent.tone
      : "neutral";

    this.hud.update({
      health: this.player.health,
      healthMax: COMBAT_CONSTANTS.health.max,
      stamina: this.player.stamina,
      staminaMax: COMBAT_CONSTANTS.stamina.max,
      critical: this.player.criticalMeter,
      criticalMax: COMBAT_CONSTANTS.critical.max,
      lastEvent: eventText,
      lastEventTone: eventTone,
    });

    this.overlay.update({
      frame: this.frame,
      nowMs: this.nowMs,
      timeToImpactMs: this.timeToImpactMs,
      defenseWindows: this.computeDefenseWindowSnapshot(),
      inputFeedback: {
        guard01:
          this.actionInputPulse.blockMs / GameScene.ACTION_INPUT_PULSE_MS,
        roll01: this.actionInputPulse.rollMs / GameScene.ACTION_INPUT_PULSE_MS,
        critical01:
          this.actionInputPulse.criticalMs / GameScene.ACTION_INPUT_PULSE_MS,
      },
      parryLeadMs: this.lastParryLeadMs,
      blockLeadMs: this.lastBlockLeadMs,
      rollPhase: this.player.rollPhase,
      enemyIntent: this.enemy.intentType,
      enemyState: this.enemy.state,
      enemySignal: this.enemy.signal,
      enemyActionMode: this.enemy.getActionMode(),
      playerState: this.player.state,
      gameSpeed: this.gameSpeed,
    });
  }

  private computeDefenseWindowSnapshot(): {
    blockOpen01: number;
    parryOpen01: number;
    blockLeadMs: number;
    parryLeadMs: number;
  } {
    const blockLeadMs = COMBAT_CONSTANTS.windows.blockLeadMs;
    const parryLeadMs = COMBAT_CONSTANTS.windows.parryLeadMs;

    if (this.enemy.state === "Windup" && this.timeToImpactMs !== null) {
      return {
        blockOpen01: this.clamp01(
          (blockLeadMs - this.timeToImpactMs) / blockLeadMs,
        ),
        parryOpen01: this.clamp01(
          (parryLeadMs - this.timeToImpactMs) / parryLeadMs,
        ),
        blockLeadMs,
        parryLeadMs,
      };
    }

    if (this.enemy.state === "HitWindow") {
      return {
        blockOpen01: 1,
        parryOpen01: 1,
        blockLeadMs,
        parryLeadMs,
      };
    }

    return {
      blockOpen01: 0,
      parryOpen01: 0,
      blockLeadMs,
      parryLeadMs,
    };
  }

  private drawArena(): void {
    const width = this.app.screen.width;
    const height = this.app.screen.height;

    const floorY = height * 0.58;

    this.backdrop.clear();
    this.backdrop.rect(0, 0, width, height).fill(0x090f18);
    this.backdrop.rect(0, height * 0.12, width, height * 0.24).fill(0x132437);
    this.backdrop.rect(0, floorY, width, height - floorY).fill(0x121b29);

    this.floor.clear();
    this.floor.moveTo(0, floorY).lineTo(width, floorY).stroke({
      width: 3,
      color: 0x4a768b,
    });

    const markerGap = width / 8;
    for (let i = 1; i < 8; i += 1) {
      const x = markerGap * i;
      this.floor
        .moveTo(x, floorY)
        .lineTo(x, floorY + 22)
        .stroke({
          width: 1,
          color: 0x325268,
        });
    }
  }

  private updateEnemyVisuals(): void {
    const width = this.app.screen.width;
    const height = this.app.screen.height;

    const enemyX = width * 0.5;
    const enemyY = height * 0.34;

    const pulse = 1 + Math.sin(this.signalPulseMs / 160) * 0.08;
    const ringRadius = 100 * pulse;
    const ringColor = this.signalColor(this.enemy.signal);

    this.enemyRing.clear();
    this.enemyRing.circle(enemyX, enemyY, ringRadius).stroke({
      width: 10,
      color: ringColor,
    });
  }

  private clamp01(value: number): number {
    return Math.max(0, Math.min(1, value));
  }

  private signalColor(signal: EnemySignal): number {
    if (signal === "Red") {
      return 0xdb4d3d;
    }

    if (signal === "White") {
      return 0xf0f5ff;
    }

    if (signal === "Blue") {
      return 0x46a7ff;
    }

    if (signal === "Yellow") {
      return 0xf0bd3c;
    }

    return 0x41586b;
  }
}
