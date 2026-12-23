/**
 * Countdown that hides a revealed match
 */

/** How long a revealed match stays visible */
export const REVEAL_SECONDS = 5;

export interface RevealTimer {
  /** Start the countdown. Does nothing if it is already running. */
  start(): void;
  /** Cancel the countdown without finishing it. */
  stop(): void;
}

export function createRevealTimer(
  onTick: (secondsLeft: number) => void,
  onDone: () => void
): RevealTimer {
  let interval: ReturnType<typeof setInterval> | null = null;

  const stop = () => {
    if (interval !== null) {
      clearInterval(interval);
      interval = null;
    }
  };

  const start = () => {
    if (interval !== null) return;

    let secondsLeft = REVEAL_SECONDS;
    interval = setInterval(() => {
      secondsLeft--;

      if (secondsLeft > 0) {
        onTick(secondsLeft);
      } else {
        stop();
        onDone();
      }
    }, 1000);
  };

  return { start, stop };
}
