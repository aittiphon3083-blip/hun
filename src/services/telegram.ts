import {
  DetectedTelegramChat,
  StockAlert,
  TelegramSettings,
  TelegramTarget,
} from '../types';
import { appPath } from '../utils/appPath';

export interface TelegramServerStatus {
  hasServerBotToken: boolean;
  watcherEnabled: boolean;
  watcherAlertsCount: number;
  watcherRingingCount: number;
  watcherTargetsCount: number;
  lastServerWatcherCheckAt: string;
  browserActive: boolean;
}

export async function getTelegramServerStatus(): Promise<TelegramServerStatus> {
  const res = await fetch(appPath('api/telegram/status'), { cache: 'no-store' });
  if (!res.ok) {
    return {
      hasServerBotToken: false,
      watcherEnabled: false,
      watcherAlertsCount: 0,
      watcherRingingCount: 0,
      watcherTargetsCount: 0,
      lastServerWatcherCheckAt: '',
      browserActive: true,
    };
  }
  return res.json();
}

export async function detectTelegramChats(params: {
  botToken?: string;
  useServerToken?: boolean;
}): Promise<DetectedTelegramChat[]> {
  const res = await fetch(appPath('api/telegram/detect-chat'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    chats?: DetectedTelegramChat[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'ดึงข้อมูล Chat ID ไม่สำเร็จ');
  }
  return data.chats || [];
}

export async function sendTestTelegramMessage(params: {
  botToken?: string;
  useServerToken?: boolean;
  chatId: string;
  label?: string;
}): Promise<void> {
  const res = await fetch(appPath('api/telegram/test'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'ส่งข้อความทดสอบไม่สำเร็จ');
  }
}

export async function sendStockAlertToTelegram(params: {
  targets: TelegramTarget[];
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  currentPrice: number;
  currency?: string;
  note?: string;
  isRepeat?: boolean;
}): Promise<{ sentCount: number; errors: string[] }> {
  const activeTargets = params.targets.filter((t) => t.enabled);
  if (activeTargets.length === 0) {
    return { sentCount: 0, errors: [] };
  }

  const res = await fetch(appPath('api/telegram/notify'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targets: activeTargets,
      symbol: params.symbol,
      condition: params.condition,
      targetPrice: params.targetPrice,
      currentPrice: params.currentPrice,
      currency: params.currency,
      note: params.note,
      isRepeat: params.isRepeat,
    }),
  });
  const data = (await res.json()) as {
    sentCount?: number;
    errors?: string[];
  };
  return {
    sentCount: data.sentCount ?? 0,
    errors: data.errors || [],
  };
}

export async function syncTelegramWatcher(params: {
  settings: TelegramSettings;
  alerts: StockAlert[];
  priceMode: 'live' | 'simulated';
}): Promise<void> {
  await fetch(appPath('api/telegram/sync-watcher'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enabled: params.settings.enabled,
      repeatWhileRinging: params.settings.repeatWhileRinging,
      priceMode: params.priceMode,
      alerts: params.alerts,
      targets: params.settings.targets,
    }),
  });
}

export interface ServerWatcherEvent {
  alertId: string;
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  triggeredPrice: number;
  note: string;
  triggeredAt: string;
}

export async function fetchWatcherEvents(): Promise<ServerWatcherEvent[]> {
  const res = await fetch(appPath('api/telegram/watcher-events'), {
    cache: 'no-store',
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { events?: ServerWatcherEvent[] };
  return data.events || [];
}
