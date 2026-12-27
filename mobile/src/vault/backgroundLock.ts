export const lockDelays = [0, 2_000, 30_000, 60_000, 300_000] as const;
export type LockDelay = (typeof lockDelays)[number];

export function readLockDelay(value: unknown): LockDelay {
  return lockDelays.find(delay => delay === value) ?? 2_000;
}

export function backgroundLock(lock: () => void, now = () => performance.now()) {
  let leftAt: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let systemDialogs = 0;
  let awaitingDialogReturn = false;

  function clear() {
    clearTimeout(timer);
    leftAt = undefined;
  }

  return {
    clear,
    change(state: string, delay: LockDelay) {
      if (systemDialogs || awaitingDialogReturn) {
        if (state === "active") awaitingDialogReturn = false;
        return;
      }
      if (state === "background" && leftAt === undefined) {
        leftAt = now();
        if (delay === 0) { clear(); lock(); }
        else timer = setTimeout(() => { clear(); lock(); }, delay);
      } else if (state === "active" && leftAt !== undefined) {
        const overdue = now() - leftAt >= delay;
        clear();
        if (overdue) lock();
      }
    },
    async dialog<T>(show: () => Promise<T>, state: () => string) {
      systemDialogs++;
      try {
        return await show();
      } finally {
        systemDialogs--;
        awaitingDialogReturn = state() !== "active";
      }
    },
  };
}
