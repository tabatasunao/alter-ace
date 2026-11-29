import type { TimeStepper } from '../core/timestep';

/** A frame that throws this many times in a row is treated as fatal (reported once, as such). */
export const FATAL_FRAMES = 30;

/**
 * requestAnimationFrame driver: turns real time into simulation steps, then renders. The next frame
 * is always requested, so one exception does not stop the game. `onError` hears about the first
 * failing frame (`fatal` false), and once more if frames keep failing `FATAL_FRAMES` times in a row
 * (`fatal` true); other failures are not reported again.
 */
export class GameLoop {
  private last = 0;
  private failedFrames = 0;
  private reported = false;
  private reportedFatal = false;

  constructor(
    private readonly stepper: TimeStepper,
    private readonly update: (dt: number) => void,
    private readonly render: () => void,
    private readonly onError: (err: unknown, fatal: boolean) => void = () => {},
  ) {}

  start(): void {
    requestAnimationFrame((now) => {
      this.last = now;
      this.frame(now);
    });
  }

  private readonly frame = (now: number): void => {
    try {
      const elapsed = (now - this.last) / 1000;
      this.last = now;
      this.stepper.advance(elapsed, this.update);
      this.render();
      this.failedFrames = 0;
    } catch (err) {
      this.fail(err);
    } finally {
      requestAnimationFrame(this.frame);
    }
  };

  private fail(err: unknown): void {
    this.failedFrames++;
    if (!this.reported) {
      this.reported = true;
      this.onError(err, false);
    }
    if (this.failedFrames >= FATAL_FRAMES && !this.reportedFatal) {
      this.reportedFatal = true;
      this.onError(err, true);
    }
  }
}
