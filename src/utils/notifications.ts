import { appPath } from './appPath';

export type NotificationSupportState = NotificationPermission | 'unsupported';

export function getNotificationPermission(): NotificationSupportState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationSupportState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export function triggerHapticFeedback(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([200, 100, 200]);
    } catch {
      // Ignore if blocked by browser policy
    }
  }
}

export function sendStockNotification(params: {
  title: string;
  body: string;
  tag?: string;
  requireInteraction?: boolean;
  renotify?: boolean;
}): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const iconUrl = appPath('pwa-192x192.png');

  const options: NotificationOptions & { renotify?: boolean } = {
    body: params.body,
    icon: iconUrl,
    tag: params.tag || `stock-alert-${Date.now()}`,
    requireInteraction: params.requireInteraction ?? false,
    renotify: params.renotify ?? false,
  };

  try {
    // ถ้ามี Service Worker Active อยู่ ใช้ showNotification เพื่อรองรับ Chrome Android PWA เต็มรูปแบบ
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((registration) => {
          registration.showNotification(params.title, {
            ...options,
            badge: iconUrl,
          });
        })
        .catch(() => {
          new Notification(params.title, options);
        });
    } else {
      new Notification(params.title, options);
    }
    return true;
  } catch {
    return false;
  }
}
