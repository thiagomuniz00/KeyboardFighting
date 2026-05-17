import type { InputAction } from "../combat/CombatConstants";

interface KeyState {
  down: boolean;
  pressedFrame: number;
  releasedFrame: number;
  pressedAtMs: number;
  downStartedAtMs: number;
}

type Bindings = Record<InputAction, readonly string[]>;

export class InputBuffer {
  private readonly bindings: Bindings;

  private frame = 0;
  private nowMs = 0;
  private readonly keyStates = new Map<string, KeyState>();

  constructor(bindings: Bindings) {
    this.bindings = bindings;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
  }

  sync(frame: number, nowMs: number): void {
    this.frame = frame;
    this.nowMs = nowMs;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
  }

  isActionDown(action: InputAction): boolean {
    return this.bindings[action].some((code) => this.stateForKey(code).down);
  }

  wasActionPressed(action: InputAction, withinFrames = 1): boolean {
    const thresholdFrame = this.frame - (withinFrames - 1);
    return this.bindings[action].some(
      (code) => this.stateForKey(code).pressedFrame >= thresholdFrame,
    );
  }

  lastPressAgeMs(action: InputAction): number | null {
    let newestPress = Number.NEGATIVE_INFINITY;

    for (const code of this.bindings[action]) {
      const state = this.stateForKey(code);
      if (state.pressedAtMs > newestPress) {
        newestPress = state.pressedAtMs;
      }
    }

    if (!Number.isFinite(newestPress)) {
      return null;
    }

    return this.nowMs - newestPress;
  }

  heldDurationMs(action: InputAction): number {
    let longestHeld = 0;

    for (const code of this.bindings[action]) {
      const state = this.stateForKey(code);
      if (state.down) {
        const held = this.nowMs - state.downStartedAtMs;
        if (held > longestHeld) {
          longestHeld = held;
        }
      }
    }

    return longestHeld;
  }

  getAxis(): { x: number; y: number } {
    const x =
      Number(this.isActionDown("right")) - Number(this.isActionDown("left"));
    const y =
      Number(this.isActionDown("down")) - Number(this.isActionDown("up"));

    return {
      x,
      y,
    };
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const state = this.stateForKey(event.code);

    if (state.down) {
      return;
    }

    state.down = true;
    state.pressedFrame = this.frame;
    state.pressedAtMs = this.nowMs;
    state.downStartedAtMs = this.nowMs;
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const state = this.stateForKey(event.code);

    if (!state.down) {
      return;
    }

    state.down = false;
    state.releasedFrame = this.frame;
  };

  private stateForKey(code: string): KeyState {
    const existingState = this.keyStates.get(code);
    if (existingState) {
      return existingState;
    }

    const newState: KeyState = {
      down: false,
      pressedFrame: Number.NEGATIVE_INFINITY,
      releasedFrame: Number.NEGATIVE_INFINITY,
      pressedAtMs: Number.NEGATIVE_INFINITY,
      downStartedAtMs: Number.NEGATIVE_INFINITY,
    };

    this.keyStates.set(code, newState);
    return newState;
  }
}
