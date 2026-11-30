import type { CustomReminderType, PetProfile, RoutineTask } from '../types';

const ROUTINE_NOTIFIED_STORAGE_KEY = 'aqp_routine_notified_v1';

export type PushPermissionState = NotificationPermission | 'unsupported';

export function getNotificationPermissionState(): PushPermissionState {
  if (typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushPermission(): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined') {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return Notification.requestPermission();
}

export async function sendPushNotification(title: string, body: string, tag?: string): Promise<boolean> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: tag || 'aqp-alert',
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    try {
      new Notification(title, options);
      return true;
    } catch {
      return false;
    }
  }
}

export function inferReminderType(task: Pick<RoutineTask, 'category' | 'reminderType'>): CustomReminderType | undefined {
  if (task.reminderType) return task.reminderType;
  if (task.category === 'alimentacao') return 'racao';
  if (task.category === 'exercicio') return 'passeio';
  if (task.category === 'medicacao') return 'medicacao';
  return undefined;
}

export function formatReminderNotification(
  task: RoutineTask,
  petName: string
): { title: string; body: string; keyLabel: string } {
  const rType = inferReminderType(task);
  if (rType === 'racao') {
    return {
      keyLabel: 'Hora da Ração',
      title: `Hora da Ração — ${petName}`,
      body: `${task.title} (${task.time}). Mantenha a porção diária balanceada e água fresca.`,
    };
  }
  if (rType === 'passeio') {
    return {
      keyLabel: 'Passeio',
      title: `Hora do Passeio — ${petName}`,
      body: `${task.title} (${task.time}). Momento de exercício e enriquecimento ambiental.`,
    };
  }
  if (rType === 'medicacao') {
    return {
      keyLabel: 'Medicação',
      title: `Hora da Medicação — ${petName}`,
      body: `${task.title} (${task.time}). Confira a dosagem orientada pelo veterinário.`,
    };
  }
  return {
    keyLabel: 'Rotina',
    title: `Lembrete de Rotina — ${petName}`,
    body: `${task.title} (${task.time}).`,
  };
}

export interface DueRoutineReminder {
  task: RoutineTask;
  petName: string;
  dedupeKey: string;
  title: string;
  body: string;
}

function parseMinutesOfDay(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Checks which enabled routine reminders are due right now (within a 2-minute trigger window)
 * and haven't been notified yet for today's date + scheduled time.
 */
export function findDueRoutineReminders(
  routines: RoutineTask[],
  pets: PetProfile[],
  now: Date,
  alreadyNotifiedKeys: Set<string>
): DueRoutineReminder[] {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const petMap = new Map(pets.map((p) => [p.id, p]));
  const due: DueRoutineReminder[] = [];

  for (const task of routines) {
    if (!task.reminderEnabled) continue;
    const schedMinutes = parseMinutesOfDay(task.time);
    if (schedMinutes === null) continue;

    // Trigger when current time matches scheduled minute or up to 1 minute after (handles interval jitter)
    const diff = currentMinutes - schedMinutes;
    if (diff < 0 || diff > 1) continue;

    const dedupeKey = `${task.id}_${todayStr}_${task.time}`;
    if (alreadyNotifiedKeys.has(dedupeKey)) continue;

    const petName = petMap.get(task.petId)?.name || 'seu cão';
    const formatted = formatReminderNotification(task, petName);
    due.push({
      task,
      petName,
      dedupeKey,
      title: formatted.title,
      body: formatted.body,
    });
  }

  return due;
}

export function loadNotifiedRoutineKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(ROUTINE_NOTIFIED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    // Keep recent keys only so storage never grows unbounded
    return new Set(
      parsed.filter((k): k is string => typeof k === 'string' && k.includes(todayPrefix))
    );
  } catch {
    return new Set();
  }
}

export function saveNotifiedRoutineKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(ROUTINE_NOTIFIED_STORAGE_KEY, JSON.stringify(Array.from(keys).slice(-100)));
  } catch {
    // Ignore storage quota warnings
  }
}
