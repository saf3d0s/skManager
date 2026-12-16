import { getSettings, refreshAll } from './service';

let timer: NodeJS.Timeout | null = null;
let intervalSec = 60;
let started = false;

function arm(): void {
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    void refreshAll();
  }, intervalSec * 1000);
}

export function startScheduler(): void {
  if (started) return;
  started = true;
  intervalSec = getSettings().pollIntervalSec;
  arm();
  void refreshAll();
}

export function applyPollInterval(sec: number): void {
  intervalSec = sec;
  if (started) arm();
}

export function stopScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  started = false;
}
