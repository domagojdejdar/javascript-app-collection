import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRevealTimer, type RevealTimer } from '@/utils/reveal-timer';

describe('reveal timer', () => {
  const tick = vi.fn();
  const done = vi.fn();
  let timer: RevealTimer;

  beforeEach(() => {
    vi.useFakeTimers();
    tick.mockClear();
    done.mockClear();
    timer = createRevealTimer(tick, done);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ticks 4,3,2,1 then finishes once after 5 seconds', () => {
    timer.start();
    vi.advanceTimersByTime(4999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(10000);
    expect(done).toHaveBeenCalledTimes(1);
    expect(tick.mock.calls.flat()).toEqual([4, 3, 2, 1]);
  });

  it('starts only one countdown when started twice', () => {
    timer.start();
    timer.start();
    vi.advanceTimersByTime(1000);
    expect(tick).toHaveBeenCalledTimes(1);
  });

  it('does nothing after stop', () => {
    timer.start();
    timer.stop();
    vi.advanceTimersByTime(10000);
    expect(tick).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
  });

  it('gives the full 5 seconds when started again after stop', () => {
    timer.start();
    vi.advanceTimersByTime(3000);
    timer.stop();
    timer.start();
    vi.advanceTimersByTime(4999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
