/**
 * Cron & Schedule computation + background tick engine.
 * Supports:
 *   - 'now' (run immediately)
 *   - 'once' (specific ISO datetime)
 *   - 'recurring' (presets or 5-field cron expression: min hour dom month dow)
 */

const PRESET_LABELS = {
  '*/1 * * * *': 'Every 1 minute',
  '*/5 * * * *': 'Every 5 minutes',
  '*/15 * * * *': 'Every 15 minutes',
  '0 * * * *': 'Every hour',
  '0 9 * * *': 'Daily at 09:00',
  '0 9 * * 1': 'Weekly (Mon 09:00)',
};

function matchesCronField(field, value) {
  if (field === '*') return true;
  const parts = field.split(',');
  for (const part of parts) {
    if (part.startsWith('*/')) {
      const step = Number(part.slice(2));
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true;
    } else if (part.includes('-')) {
      const [start, end] = part.split('-').map(Number);
      if (value >= start && value <= end) return true;
    } else if (Number(part) === value) {
      return true;
    }
  }
  return false;
}

export function isValidCron(expr) {
  if (!expr || typeof expr !== 'string') return false;
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  const pattern = /^(\*|\*\/\d+|\d+(-\d+)?(,\d+(-\d+)?)*)$/;
  return fields.every((f) => pattern.test(f));
}

export function describeCron(expr) {
  if (!expr) return 'Manual';
  const clean = expr.trim();
  return PRESET_LABELS[clean] || `Cron (${clean})`;
}

export function computeNextRunAt(cronExpression, fromDate = new Date()) {
  if (!isValidCron(cronExpression)) return null;
  const [minF, hourF, domF, monF, dowF] = cronExpression.trim().split(/\s+/);

  // Start at the next whole minute
  const cursor = new Date(fromDate.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  // Search up to 31 days ahead (max 44,640 minutes)
  for (let i = 0; i < 44_640; i++) {
    const min = cursor.getMinutes();
    const hour = cursor.getHours();
    const dom = cursor.getDate();
    const mon = cursor.getMonth() + 1;
    const dow = cursor.getDay();

    if (
      matchesCronField(minF, min) &&
      matchesCronField(hourF, hour) &&
      matchesCronField(domF, dom) &&
      matchesCronField(monF, mon) &&
      matchesCronField(dowF, dow)
    ) {
      return cursor.toISOString();
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  return null;
}

export class TaskScheduler {
  constructor(store, runner) {
    this.store = store;
    this.runner = runner;
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    // Check due scheduled tasks every 4 seconds
    this.timer = setInterval(() => this.tick(), 4_000);
    this.tick();
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick() {
    if (!this.store.settings.autoStartScheduled) return;
    const nowMs = Date.now();

    for (const task of this.store.state.tasks) {
      if (!task.scheduleEnabled || !task.nextRunAt) continue;
      if (task.status === 'running' || task.status === 'waiting_approval') continue;

      const dueMs = Date.parse(task.nextRunAt);
      if (Number.isNaN(dueMs) || dueMs > nowMs) continue;

      // Task is due! Trigger it and update nextRunAt if recurring
      if (task.scheduleType === 'recurring' && task.cronExpression) {
        const next = computeNextRunAt(task.cronExpression, new Date(nowMs));
        this.store.updateTask(task.id, (t) => {
          t.nextRunAt = next;
          t.logs = t.logs || [];
          t.logs.push({
            time: new Date().toISOString(),
            stage: 'schedule',
            message: `Recurring schedule triggered (${t.scheduleLabel}). Next run: ${next ? new Date(next).toLocaleTimeString() : 'n/a'}.`,
          });
        });
      } else {
        this.store.updateTask(task.id, (t) => {
          t.scheduleEnabled = false;
          t.nextRunAt = null;
          t.logs = t.logs || [];
          t.logs.push({
            time: new Date().toISOString(),
            stage: 'schedule',
            message: 'One-time scheduled execution triggered automatically.',
          });
        });
      }

      this.runner.enqueueTask(task.id, { force: true });
    }
  }
}
