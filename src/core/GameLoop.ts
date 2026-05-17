export type UpdateCallback = (
  deltaMs: number,
  frame: number,
  elapsedMs: number,
) => void;

export type RenderCallback = (alpha: number) => void;

export class GameLoop {
  private readonly fixedStepMs: number;
  private readonly onUpdate: UpdateCallback;
  private readonly onRender?: RenderCallback;

  private accumulatorMs = 0;
  private elapsedMs = 0;
  private frame = 0;
  private running = false;
  private lastTimestampMs = 0;
  private rafId = 0;

  constructor(
    fixedStepMs: number,
    onUpdate: UpdateCallback,
    onRender?: RenderCallback,
  ) {
    this.fixedStepMs = fixedStepMs;
    this.onUpdate = onUpdate;
    this.onRender = onRender;
  }

  start(): void {
    if (this.running) {
      return;
    }

    this.running = true;
    this.lastTimestampMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    if (!this.running) {
      return;
    }

    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private readonly tick = (timestampMs: number): void => {
    if (!this.running) {
      return;
    }

    const rawDelta = timestampMs - this.lastTimestampMs;
    const clampedDelta = Math.min(rawDelta, 100);

    this.lastTimestampMs = timestampMs;
    this.accumulatorMs += clampedDelta;

    while (this.accumulatorMs >= this.fixedStepMs) {
      this.frame += 1;
      this.elapsedMs += this.fixedStepMs;
      this.onUpdate(this.fixedStepMs, this.frame, this.elapsedMs);
      this.accumulatorMs -= this.fixedStepMs;
    }

    if (this.onRender) {
      this.onRender(this.accumulatorMs / this.fixedStepMs);
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
