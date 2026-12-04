import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Database,
  Download,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AddAlertForm } from './components/AddAlertForm';
import { AlertCard } from './components/AlertCard';
import { HistorySection } from './components/HistorySection';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SqlServerSettingsPage } from './components/SqlServerSettingsPage';
import { TelegramSettingsPage } from './components/TelegramSettingsPage';
import { ToastBanner } from './components/ToastBanner';
import {
  DEFAULT_SEED_PRICES,
  fetchLiveStockQuotes,
  fetchStockPrice,
  PriceFeedMode,
} from './services/priceFeed';
import {
  clearSqlServerHistory,
  deleteSqlServerAlert,
  dismissAllRingingInSqlServer,
  fetchSqlServerState,
  insertSqlServerHistory,
  saveSqlServerSettings,
  SqlServerLoadedState,
  SqlServerStatus,
  upsertSqlServerAlert,
} from './services/sqlserver';
import {
  fetchWatcherEvents,
  sendStockAlertToTelegram,
  syncTelegramWatcher,
} from './services/telegram';
import {
  AlertCondition,
  AlertHistoryItem,
  StockAlert,
  StockQuote,
  TelegramSettings,
  ToastMessage,
} from './types';
import { playAlertChime, unlockAudioEngine } from './utils/audio';
import { downloadStandaloneHtml } from './utils/exportSingleHtml';
import {
  getNotificationPermission,
  NotificationSupportState,
  requestNotificationPermission,
  sendStockNotification,
  triggerHapticFeedback,
} from './utils/notifications';

const STORAGE_KEYS = {
  alerts: 'setpulse_alerts_v1',
  history: 'setpulse_history_v1',
  quotes: 'setpulse_quotes_v1',
  sound: 'setpulse_sound_v1',
  telegram: 'setpulse_telegram_v1',
};

const DEFAULT_TELEGRAM_SETTINGS: TelegramSettings = {
  enabled: true,
  repeatWhileRinging: false,
  targets: [],
};

const INITIAL_ALERTS: StockAlert[] = [
  {
    id: 'seed-ptt',
    symbol: 'PTT',
    condition: '>=',
    targetPrice: 39.5,
    note: 'แนวต้านระยะสั้น',
    status: 'active',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'seed-delta',
    symbol: 'DELTA',
    condition: '<=',
    targetPrice: 175.0,
    note: 'แนวรับสำคัญ',
    status: 'active',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'seed-tdex',
    symbol: 'TDEX',
    condition: '>=',
    targetPrice: 10.2,
    note: 'จุดขายทำกำไรบางส่วน',
    status: 'active',
    createdAt: new Date().toISOString(),
  },
];

function buildInitialQuotes(alerts: StockAlert[]): Record<string, StockQuote> {
  const initial: Record<string, StockQuote> = {};
  const symbols = new Set([
    ...Object.keys(DEFAULT_SEED_PRICES),
    ...alerts.map((a) => a.symbol),
  ]);
  const now = new Date().toISOString();
  symbols.forEach((sym) => {
    const base = DEFAULT_SEED_PRICES[sym] ?? 50.0;
    initial[sym] = {
      symbol: sym,
      price: base,
      previousPrice: base,
      change: 0,
      changePercent: 0,
      updatedAt: now,
    };
  });
  return initial;
}

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [alerts, setAlerts] = useState<StockAlert[]>(() =>
    loadFromStorage<StockAlert[]>(STORAGE_KEYS.alerts, INITIAL_ALERTS)
  );
  const [history, setHistory] = useState<AlertHistoryItem[]>(() =>
    loadFromStorage<AlertHistoryItem[]>(STORAGE_KEYS.history, [])
  );
  const [quotes, setQuotes] = useState<Record<string, StockQuote>>(() => {
    const saved = loadFromStorage<Record<string, StockQuote> | null>(
      STORAGE_KEYS.quotes,
      null
    );
    if (saved && Object.keys(saved).length > 0) return saved;
    return buildInitialQuotes(
      loadFromStorage<StockAlert[]>(STORAGE_KEYS.alerts, INITIAL_ALERTS)
    );
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadFromStorage<boolean>(STORAGE_KEYS.sound, true)
  );
  const [telegramSettings, setTelegramSettings] = useState<TelegramSettings>(() =>
    loadFromStorage<TelegramSettings>(
      STORAGE_KEYS.telegram,
      DEFAULT_TELEGRAM_SETTINGS
    )
  );
  const [activePage, setActivePage] = useState<'dashboard' | 'telegram' | 'sqlserver'>('dashboard');
  const [sqlStatus, setSqlStatus] = useState<SqlServerStatus>({
    configured: false,
    connected: false,
    source: 'none',
    host: '',
    port: 1433,
    database: '',
    user: '',
    hasPassword: false,
    encrypt: true,
    trustServerCertificate: true,
    tablesReady: false,
    lastConnectedAt: '',
    lastSyncAt: '',
    lastError: '',
  });

  const [permission, setPermission] = useState<NotificationSupportState>(() =>
    getNotificationPermission()
  );
  const [isFeedRunning, setIsFeedRunning] = useState(true);
  const [priceMode, setPriceMode] = useState<PriceFeedMode>('live');
  const [showDevHostNotice, setShowDevHostNotice] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.location.hostname.startsWith('ais-dev-');
  });
  const [feedError, setFeedError] = useState<string | null>(null);
  const [isTicking, setIsTicking] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<
    'all' | 'active' | 'ringing' | 'triggered' | 'paused'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Refs เพื่อป้องกันปัญหา Stale Closure ในตัวจับเวลา 3 วินาที และ Alarm Loop
  const alertsRef = useRef(alerts);
  const quotesRef = useRef(quotes);
  const soundEnabledRef = useRef(soundEnabled);
  const priceModeRef = useRef(priceMode);
  const telegramSettingsRef = useRef(telegramSettings);
  const sqlConnectedRef = useRef(false);
  const alarmTickCountRef = useRef(0);

  useEffect(() => {
    sqlConnectedRef.current = sqlStatus.connected;
  }, [sqlStatus.connected]);

  useEffect(() => {
    priceModeRef.current = priceMode;
  }, [priceMode]);

  const applySqlState = useCallback((loaded: SqlServerLoadedState) => {
    alertsRef.current = loaded.alerts;
    setAlerts(loaded.alerts);
    setHistory(loaded.history);

    setQuotes((prev) => {
      const next = { ...prev };
      const now = new Date().toISOString();
      loaded.alerts.forEach((a) => {
        if (!next[a.symbol]) {
          const base = DEFAULT_SEED_PRICES[a.symbol] ?? a.targetPrice;
          next[a.symbol] = {
            symbol: a.symbol,
            price: base,
            previousPrice: base,
            change: 0,
            changePercent: 0,
            updatedAt: now,
          };
        }
      });
      return next;
    });

    if (loaded.telegramSettings) {
      telegramSettingsRef.current = loaded.telegramSettings;
      setTelegramSettings(loaded.telegramSettings);
    }
    if (loaded.priceMode) {
      priceModeRef.current = loaded.priceMode;
      setPriceMode(loaded.priceMode);
    }
  }, []);

  const pullFromSqlServer = useCallback(async () => {
    const { status, state } = await fetchSqlServerState();
    setSqlStatus((prev) => ({
      ...status,
      schemaScript: status.schemaScript ?? prev.schemaScript,
    }));
    sqlConnectedRef.current = status.connected;
    if (status.connected && state) {
      applySqlState(state);
    }
  }, [applySqlState]);

  useEffect(() => {
    void pullFromSqlServer().catch(() => {});

    const onVis = () => {
      if (document.visibilityState === 'visible' && sqlConnectedRef.current) {
        void pullFromSqlServer().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const timer = window.setInterval(() => {
      if (sqlConnectedRef.current) {
        void pullFromSqlServer().catch(() => {});
      }
    }, 15000);

    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(timer);
    };
  }, [pullFromSqlServer]);

  useEffect(() => {
    telegramSettingsRef.current = telegramSettings;
    try {
      localStorage.setItem(
        STORAGE_KEYS.telegram,
        JSON.stringify(telegramSettings)
      );
    } catch {
      // Ignore quota errors
    }
  }, [telegramSettings]);

  // ซิงค์รายการแจ้งเตือนและช่องทาง Telegram ให้เซิร์ฟเวอร์เฝ้าดูเบื้องหลังเมื่อปิดหน้าจอมือถือ
  useEffect(() => {
    void syncTelegramWatcher({
      settings: telegramSettings,
      alerts,
      priceMode,
    }).catch(() => {});
  }, [telegramSettings, alerts, priceMode]);

  // ดึงเหตุการณ์ที่เซิร์ฟเวอร์แจ้งเตือนไปขณะหน้าจอถูกพับ/ปิดหน้าเว็บไว้
  useEffect(() => {
    const syncServerEvents = async () => {
      try {
        const events = await fetchWatcherEvents();
        if (events.length === 0) return;

        const shouldRingOnReopen = telegramSettingsRef.current.repeatWhileRinging;

        setAlerts((prev) =>
          prev.map((a) => {
            const hit = events.find((e) => e.alertId === a.id);
            if (!hit) return a;
            return {
              ...a,
              status: shouldRingOnReopen ? 'ringing' : 'triggered',
              triggeredAt: hit.triggeredAt,
              triggeredPrice: hit.triggeredPrice,
            };
          })
        );

        setHistory((prev) => {
          const existingIds = new Set(prev.map((h) => `${h.alertId}-${h.triggeredAt}`));
          const additions: AlertHistoryItem[] = events
            .filter((e) => !existingIds.has(`${e.alertId}-${e.triggeredAt}`))
            .map((e) => ({
              id: `srv-${e.alertId}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              alertId: e.alertId,
              symbol: e.symbol,
              condition: e.condition,
              targetPrice: e.targetPrice,
              triggeredPrice: e.triggeredPrice,
              note: e.note ? `${e.note} (ส่งผ่าน Telegram เบื้องหลัง)` : 'ส่งผ่าน Telegram เบื้องหลัง',
              triggeredAt: e.triggeredAt,
            }));
          if (additions.length === 0) return prev;
          return [...additions, ...prev];
        });
      } catch {
        // Ignore transient sync errors
      }
    };

    void syncServerEvents();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncServerEvents();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    const timer = window.setInterval(() => {
      void syncServerEvents();
    }, 15000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    alertsRef.current = alerts;
    try {
      localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alerts));
    } catch {
      // Ignore quota errors
    }
  }, [alerts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // Ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    quotesRef.current = quotes;
    try {
      localStorage.setItem(STORAGE_KEYS.quotes, JSON.stringify(quotes));
    } catch {
      // Ignore quota errors
    }
  }, [quotes]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    try {
      localStorage.setItem(STORAGE_KEYS.sound, JSON.stringify(soundEnabled));
    } catch {
      // Ignore quota errors
    }
  }, [soundEnabled]);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 6000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  /**
   * กลไกการทำงานของการแจ้งเตือน (Alert Engine)
   * ตรวจสอบราคาล่าสุดเทียบกับรายการที่ Active อยู่ทั้งหมดของหุ้นตัวนั้น
   */
  const evaluatePriceAgainstAlerts = useCallback(
    (symbol: string, latestPrice: number) => {
      const currentAlerts = alertsRef.current;
      const triggeredNow: { alert: StockAlert; historyItem: AlertHistoryItem }[] = [];
      const nowIso = new Date().toISOString();

      const nextAlerts = currentAlerts.map((alert) => {
        if (alert.symbol !== symbol || alert.status !== 'active') {
          return alert;
        }

        const isHit =
          (alert.condition === '>=' && latestPrice >= alert.targetPrice) ||
          (alert.condition === '<=' && latestPrice <= alert.targetPrice);

        if (!isHit) {
          return alert;
        }

        const historyItem: AlertHistoryItem = {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          alertId: alert.id,
          symbol: alert.symbol,
          condition: alert.condition,
          targetPrice: alert.targetPrice,
          triggeredPrice: latestPrice,
          note: alert.note,
          triggeredAt: nowIso,
        };

        triggeredNow.push({ alert, historyItem });

        return {
          ...alert,
          status: 'ringing' as const,
          triggeredAt: nowIso,
          triggeredPrice: latestPrice,
        };
      });

      if (triggeredNow.length === 0) return;

      // 1. เปลี่ยนสถานะเป็น ringing ทันทีเพื่อเริ่มการแจ้งเตือนซ้ำจนกว่าผู้ใช้จะกดปิด
      alertsRef.current = nextAlerts;
      setAlerts(nextAlerts);

      // 5. บันทึกลง Alert History Log (บันทึกครั้งเดียวเมื่อเริ่มชนเป้า)
      setHistory((prev) => [
        ...triggeredNow.map((t) => t.historyItem),
        ...prev,
      ]);

      if (sqlConnectedRef.current) {
        triggeredNow.forEach(({ alert, historyItem }) => {
          const updatedAlert = nextAlerts.find((a) => a.id === alert.id);
          if (updatedAlert) {
            void upsertSqlServerAlert(updatedAlert).catch(() => {});
          }
          void insertSqlServerHistory(historyItem).catch(() => {});
        });
      }

      // 2, 3, 4. แจ้งเตือน Browser Notification + เล่นเสียง Web Audio + Toast + สั่น
      triggeredNow.forEach(({ alert }) => {
        const isUp = alert.condition === '>=';
        const title = `${alert.symbol} แตะเป้าหมาย ${latestPrice.toFixed(2)} บาท`;
        const noteText = alert.note ? ` · ${alert.note}` : '';
        const body = `เงื่อนไข ${alert.condition} ${alert.targetPrice.toFixed(2)} บาท${noteText} (แจ้งเตือนซ้ำจนกว่าจะปิด)`;

        if (soundEnabledRef.current) {
          playAlertChime(isUp ? 'up' : 'down');
        }

        triggerHapticFeedback();

        sendStockNotification({
          title,
          body,
          tag: `alert-${alert.id}`,
          requireInteraction: true,
          renotify: true,
        });

        pushToast({
          symbol: alert.symbol,
          title,
          description: body,
          variant: isUp ? 'up' : 'down',
        });

        // 6. ส่งข้อความแจ้งเตือนเข้า Telegram ทันทีหากเปิดใช้งานและมีช่องทางที่บันทึกไว้
        const tg = telegramSettingsRef.current;
        if (tg.enabled && tg.targets.some((t) => t.enabled)) {
          const currency = quotesRef.current[alert.symbol]?.currency || 'THB';
          void sendStockAlertToTelegram({
            targets: tg.targets,
            symbol: alert.symbol,
            condition: alert.condition,
            targetPrice: alert.targetPrice,
            currentPrice: latestPrice,
            currency,
            note: alert.note,
          }).catch(() => {});
        }
      });
    },
    [pushToast]
  );

  /**
   * วนอัปเดตราคาหุ้นทุกตัวที่กำลังติดตาม (รองรับทั้งราคาจริงจากตลาดและโหมดจำลอง)
   */
  const runPriceCycle = useCallback(async () => {
    const symbolsToTrack = Array.from(
      new Set(alertsRef.current.map((a) => a.symbol))
    );
    if (symbolsToTrack.length === 0) return;

    setIsTicking(true);
    try {
      if (priceModeRef.current === 'live') {
        const { quotes: liveQuotes, errors } = await fetchLiveStockQuotes(
          symbolsToTrack
        );
        const fetchedEntries = Object.entries(liveQuotes);

        if (fetchedEntries.length > 0) {
          setQuotes((prev) => {
            const merged = { ...prev };
            for (const [sym, quote] of fetchedEntries) {
              merged[sym] = quote;
            }
            return merged;
          });

          for (const [sym, quote] of fetchedEntries) {
            evaluatePriceAgainstAlerts(sym, quote.price);
          }

          setLastUpdated(
            new Date().toLocaleTimeString('th-TH', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          );
        }

        const missingSymbols = Object.keys(errors);
        setFeedError(
          missingSymbols.length > 0
            ? `ไม่พบราคาตลาดสำหรับ: ${missingSymbols.join(', ')}`
            : null
        );
      } else {
        const updatedEntries = await Promise.all(
          symbolsToTrack.map(async (sym) => {
            const prevQuote = quotesRef.current[sym];
            const nextQuote = await fetchStockPrice(sym, prevQuote, 'simulated');
            return [sym, nextQuote] as const;
          })
        );

        setQuotes((prev) => {
          const merged = { ...prev };
          for (const [sym, quote] of updatedEntries) {
            merged[sym] = quote;
          }
          return merged;
        });

        for (const [sym, quote] of updatedEntries) {
          evaluatePriceAgainstAlerts(sym, quote.price);
        }

        setFeedError(null);
        setLastUpdated(
          new Date().toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      }
    } catch {
      setFeedError('ไม่สามารถเชื่อมต่อราคาตลาดชั่วคราว');
    } finally {
      setIsTicking(false);
    }
  }, [evaluatePriceAgainstAlerts]);

  useEffect(() => {
    void runPriceCycle();
  }, [priceMode, runPriceCycle]);

  useEffect(() => {
    if (!isFeedRunning) return;
    const timer = window.setInterval(() => {
      void runPriceCycle();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isFeedRunning, runPriceCycle]);

  const ringingAlerts = useMemo(
    () => alerts.filter((a) => a.status === 'ringing'),
    [alerts]
  );

  // ลูปแจ้งเตือนซ้ำทุก 2.5 วินาทีจนกว่าผู้ใช้จะกดปิดรายการที่กำลังแจ้งเตือน
  useEffect(() => {
    if (ringingAlerts.length === 0) {
      alarmTickCountRef.current = 0;
      document.title = 'SetPulse Stock Alert — ระบบแจ้งเตือนราคาหุ้นเรียลไทม์';
      return;
    }

    const symbolsText = Array.from(
      new Set(ringingAlerts.map((a) => a.symbol))
    ).join(', ');
    document.title = `[แจ้งเตือน!] ${symbolsText} — SetPulse Stock Alert`;

    const alarmTimer = window.setInterval(() => {
      alarmTickCountRef.current += 1;
      const primary = ringingAlerts[0];
      if (soundEnabledRef.current && primary) {
        playAlertChime(primary.condition === '>=' ? 'up' : 'down');
      }
      triggerHapticFeedback();

      // ส่ง Push Notification ย้ำซ้ำทุก ~15 วินาที (6 รอบ)
      if (alarmTickCountRef.current % 6 === 0 && primary) {
        const latest =
          quotesRef.current[primary.symbol]?.price ??
          primary.triggeredPrice ??
          primary.targetPrice;
        sendStockNotification({
          title: `แจ้งเตือนซ้ำ: ${primary.symbol} (${latest.toFixed(2)} บาท)`,
          body: `ถึงเป้าหมาย ${primary.condition} ${primary.targetPrice.toFixed(2)} บาท · กดเปิดแอปเพื่อปิดเสียงเตือน`,
          tag: `alert-${primary.id}`,
          requireInteraction: true,
          renotify: true,
        });
      }

      // ส่งข้อความย้ำซ้ำเข้า Telegram ทุก ~30 วินาที (12 รอบ) หากผู้ใช้เปิดโหมดส่งซ้ำทาง Telegram
      const tg = telegramSettingsRef.current;
      if (
        alarmTickCountRef.current % 12 === 0 &&
        primary &&
        tg.enabled &&
        tg.repeatWhileRinging &&
        tg.targets.some((t) => t.enabled)
      ) {
        const latest =
          quotesRef.current[primary.symbol]?.price ??
          primary.triggeredPrice ??
          primary.targetPrice;
        const currency = quotesRef.current[primary.symbol]?.currency || 'THB';
        void sendStockAlertToTelegram({
          targets: tg.targets,
          symbol: primary.symbol,
          condition: primary.condition,
          targetPrice: primary.targetPrice,
          currentPrice: latest,
          currency,
          note: primary.note,
          isRepeat: true,
        }).catch(() => {});
      }
    }, 2500);

    return () => window.clearInterval(alarmTimer);
  }, [ringingAlerts]);

  const handleEnableNotifications = async () => {
    unlockAudioEngine();
    const result = await requestNotificationPermission();
    setPermission(result);

    if (result === 'granted') {
      playAlertChime('test');
      pushToast({
        symbol: 'SYSTEM',
        title: 'เปิดสิทธิ์การแจ้งเตือนสำเร็จ',
        description: 'เบราว์เซอร์พร้อมส่งแจ้งเตือนเมื่อราคาหุ้นถึงเป้าหมาย',
        variant: 'info',
      });
    } else if (result === 'denied') {
      pushToast({
        symbol: 'SYSTEM',
        title: 'สิทธิ์การแจ้งเตือนถูกปฏิเสธ',
        description:
          'กรุณาเปิดอนุญาตการแจ้งเตือนในการตั้งค่าเว็บไซต์ของ Google Chrome',
        variant: 'warning',
      });
    } else if (result === 'unsupported') {
      pushToast({
        symbol: 'SYSTEM',
        title: 'เบราว์เซอร์ไม่รองรับ Notification API',
        description: 'ระบบจะยังแจ้งเตือนด้วยเสียง แบนเนอร์บนจอ และการสั่นแทน',
        variant: 'warning',
      });
    }
  };

  const handleTestAlert = () => {
    unlockAudioEngine();
    if (soundEnabled) {
      playAlertChime('test');
    }
    triggerHapticFeedback();

    const sentPush = sendStockNotification({
      title: 'ทดสอบ SetPulse Stock Alert',
      body: 'ระบบเสียงเตือนและ Browser Notification พร้อมทำงานบนอุปกรณ์ของคุณ',
      tag: 'test-alert',
    });

    pushToast({
      symbol: 'TEST',
      title: 'ทดสอบเสียงและแจ้งเตือนสำเร็จ',
      description: sentPush
        ? 'ส่ง Browser Push Notification และเล่นเสียงแจ้งเตือนเรียบร้อย'
        : 'เล่นเสียงและแสดงแบนเนอร์สำเร็จ (กดปุ่มเปิดสิทธิ์ด้านบนเพื่อรับ Push Notification)',
      variant: 'info',
    });
  };

  const handleAddAlert = ({
    symbol,
    condition,
    targetPrice,
    note,
  }: {
    symbol: string;
    condition: AlertCondition;
    targetPrice: number;
    note: string;
  }) => {
    unlockAudioEngine();
    const existingQuote = quotesRef.current[symbol];
    if (!existingQuote) {
      const seedPrice = DEFAULT_SEED_PRICES[symbol] ?? targetPrice;
      const newQuote: StockQuote = {
        symbol,
        price: seedPrice,
        previousPrice: seedPrice,
        change: 0,
        changePercent: 0,
        updatedAt: new Date().toISOString(),
      };
      setQuotes((prev) => ({ ...prev, [symbol]: newQuote }));
    }

    const newAlert: StockAlert = {
      id: `alert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      symbol,
      condition,
      targetPrice,
      note,
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    const nextAlerts = [newAlert, ...alertsRef.current];
    alertsRef.current = nextAlerts;
    setAlerts(nextAlerts);
    if (sqlConnectedRef.current) {
      void upsertSqlServerAlert(newAlert).catch(() => {});
    }

    // ตรวจสอบทันทีเผื่อราคาล่าสุดเข้าเงื่อนไขอยู่แล้ว และดึงราคาจริงทันทีหากอยู่ในโหมด Live
    const latest = quotesRef.current[symbol]?.price;
    if (latest !== undefined && quotesRef.current[symbol]?.isLive) {
      evaluatePriceAgainstAlerts(symbol, latest);
    }
    if (priceModeRef.current === 'live') {
      void runPriceCycle();
    }

    pushToast({
      symbol,
      title: `บันทึกรายการแจ้งเตือน ${symbol}`,
      description: `แจ้งเตือนเมื่อราคา ${condition} ${targetPrice.toFixed(2)}`,
      variant: 'info',
    });
  };

  const handleQuoteDiscovered = useCallback((quote: StockQuote) => {
    setQuotes((prev) => ({
      ...prev,
      [quote.symbol]: quote,
    }));
  }, []);

  const handleToggleAlert = (id: string) => {
    unlockAudioEngine();
    setAlerts((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextStatus = item.status === 'active' ? 'paused' : 'active';
        const updated = {
          ...item,
          status: nextStatus,
        } as StockAlert;
        if (sqlConnectedRef.current) {
          void upsertSqlServerAlert(updated).catch(() => {});
        }
        return updated;
      })
    );
  };

  const handleDeleteAlert = (id: string) => {
    setAlerts((prev) => prev.filter((item) => item.id !== id));
    if (sqlConnectedRef.current) {
      void deleteSqlServerAlert(id).catch(() => {});
    }
  };

  const handleDismissRinging = (id: string) => {
    setAlerts((prev) =>
      prev.map((item) => {
        if (item.id === id && item.status === 'ringing') {
          const updated: StockAlert = { ...item, status: 'triggered' };
          if (sqlConnectedRef.current) {
            void upsertSqlServerAlert(updated).catch(() => {});
          }
          return updated;
        }
        return item;
      })
    );
  };

  const handleDismissAllRinging = () => {
    setAlerts((prev) =>
      prev.map((item) =>
        item.status === 'ringing' ? { ...item, status: 'triggered' } : item
      )
    );
    if (sqlConnectedRef.current) {
      void dismissAllRingingInSqlServer().catch(() => {});
    }
  };

  const handleManualPriceTest = (symbol: string, manualPrice: number) => {
    unlockAudioEngine();
    const prevQuote = quotesRef.current[symbol];
    const prevPrice = prevQuote?.price ?? manualPrice;
    const change = Number((manualPrice - prevPrice).toFixed(2));
    const changePercent =
      prevPrice > 0 ? Number(((change / prevPrice) * 100).toFixed(2)) : 0;

    const updatedQuote: StockQuote = {
      symbol,
      price: manualPrice,
      previousPrice: prevPrice,
      change,
      changePercent,
      updatedAt: new Date().toISOString(),
      isManualOverride: true,
    };

    quotesRef.current = { ...quotesRef.current, [symbol]: updatedQuote };
    setQuotes((prev) => ({ ...prev, [symbol]: updatedQuote }));
    setLastUpdated(
      new Date().toLocaleTimeString('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );

    evaluatePriceAgainstAlerts(symbol, manualPrice);
  };

  const handleClearHistory = () => {
    setHistory([]);
    if (sqlConnectedRef.current) {
      void clearSqlServerHistory().catch(() => {});
    }
  };

  const handleUpdateTelegramSettings = useCallback((next: TelegramSettings) => {
    setTelegramSettings(next);
    if (sqlConnectedRef.current) {
      void saveSqlServerSettings({ telegramSettings: next }).catch(() => {});
    }
  }, []);

  const stats = useMemo(() => {
    const active = alerts.filter((a) => a.status === 'active').length;
    const ringing = alerts.filter((a) => a.status === 'ringing').length;
    const triggered = alerts.filter((a) => a.status === 'triggered').length;
    const uniqueSymbols = new Set(alerts.map((a) => a.symbol)).size;
    return { active, ringing, triggered, uniqueSymbols };
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return alerts
      .filter((item) => {
        if (filterStatus !== 'all' && item.status !== filterStatus) return false;
        if (q && !item.symbol.includes(q) && !item.note.toUpperCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'ringing' && b.status !== 'ringing') return -1;
        if (b.status === 'ringing' && a.status !== 'ringing') return 1;
        return 0;
      });
  }, [alerts, filterStatus, searchQuery]);

  const permissionDisplay =
    permission === 'granted'
      ? {
          shortLabel: 'อนุญาตแล้ว',
          fullLabel: 'อนุญาตแจ้งเตือนแล้ว',
          dotClass: 'bg-emerald-400',
          btnClass:
            'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20',
          icon: <BellRing className="h-4 w-4 text-emerald-400 shrink-0" />,
        }
      : permission === 'denied'
      ? {
          shortLabel: 'ถูกบล็อก',
          fullLabel: 'การแจ้งเตือนถูกบล็อก',
          dotClass: 'bg-rose-400',
          btnClass:
            'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/20',
          icon: <BellOff className="h-4 w-4 text-rose-400 shrink-0" />,
        }
      : {
          shortLabel: 'เปิดแจ้งเตือน',
          fullLabel: 'เปิดสิทธิ์การแจ้งเตือน',
          dotClass: 'bg-amber-400',
          btnClass:
            'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25',
          icon: <Bell className="h-4 w-4 text-amber-400 shrink-0" />,
        };

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 pb-14">
      {/* Sticky Top Bar (compact <= 56px on mobile, 3-zone layout on desktop) */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B0F17]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <a
            href="#top"
            className="flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <TrendingUp className="h-5 w-5 text-emerald-400 shrink-0" />
            <span>SetPulse Alert</span>
          </a>

          <nav
            aria-label="นำทางหลัก"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
          >
            <button
              type="button"
              onClick={() => setActivePage('dashboard')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'dashboard'
                  ? 'text-white font-semibold'
                  : 'hover:text-white'
              }`}
            >
              ติดตามราคาหุ้น
            </button>
            <button
              type="button"
              onClick={() => setActivePage('telegram')}
              className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'telegram'
                  ? 'text-sky-300 font-semibold'
                  : 'hover:text-white'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                ตั้งค่า Telegram (
                {telegramSettings.targets.filter((t) => t.enabled).length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage('sqlserver')}
              className={`inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'sqlserver'
                  ? 'text-emerald-300 font-semibold'
                  : 'hover:text-white'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              <span>
                SQL Server {sqlStatus.connected ? '· เชื่อมต่อแล้ว' : ''}
              </span>
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleEnableNotifications}
              className={`inline-flex min-h-[40px] sm:min-h-[44px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${permissionDisplay.btnClass}`}
            >
              {permissionDisplay.icon}
              <span className="sm:hidden">{permissionDisplay.shortLabel}</span>
              <span className="hidden sm:inline">{permissionDisplay.fullLabel}</span>
            </button>

            <button
              type="button"
              onClick={handleTestAlert}
              className="inline-flex min-h-[40px] sm:min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <Volume2 className="h-4 w-4 shrink-0" />
              <span className="sm:hidden">ทดสอบเตือน</span>
              <span className="hidden sm:inline">ทดสอบเสียงและแจ้งเตือน</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 sm:pt-7 space-y-6">
        {/* Page Switcher Bar (Mobile & Desktop accessible) */}
        <div
          className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 rounded-2xl border border-slate-800 bg-[#111827] p-1.5"
          role="tablist"
          aria-label="สลับหน้าจอหลัก"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activePage === 'dashboard'}
            onClick={() => setActivePage('dashboard')}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2 sm:px-4 py-2 text-[11px] sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activePage === 'dashboard'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TrendingUp className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>ราคาหุ้น</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePage === 'telegram'}
            onClick={() => setActivePage('telegram')}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2 sm:px-4 py-2 text-[11px] sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activePage === 'telegram'
                ? 'bg-sky-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Send className="h-4 w-4 shrink-0" />
            <span>
              Telegram ({telegramSettings.targets.filter((t) => t.enabled).length})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activePage === 'sqlserver'}
            onClick={() => setActivePage('sqlserver')}
            className={`inline-flex min-h-[42px] items-center justify-center gap-1.5 sm:gap-2 rounded-xl px-2 sm:px-4 py-2 text-[11px] sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              activePage === 'sqlserver'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Database className="h-4 w-4 shrink-0" />
            <span>
              SQL Server{sqlStatus.connected ? ' ✓' : ''}
            </span>
          </button>
        </div>

        {/* Temporary AI Studio Dev Preview Warning (hidden on deployed URLs) */}
        {showDevHostNotice && (
          <section className="rounded-2xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 text-xs sm:text-sm text-amber-100/95">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-1 leading-relaxed">
                  <p className="font-semibold text-amber-300">
                    คุณกำลังเปิดผ่านลิงก์โหมดแก้ไขชั่วคราว (จะหยุดทำงานเมื่อปิดหน้านี้)
                  </p>
                  <p className="text-xs text-amber-200/85">
                    ลิงก์ <span className="font-mono">ais-dev-...</span> ใช้สำหรับทดสอบขณะเปิดหน้าแก้ไขเท่านั้น หากต้องการส่งลิงก์ให้ใช้งานได้ตลอด 24 ชม. แม้ปิดหน้านี้ ให้กดปุ่ม{' '}
                    <strong className="text-white">Deploy</strong> ที่มุมขวาบนของหน้า AI Studio (และตั้งค่า <span className="font-mono">MSSQL_*</span> / <span className="font-mono">TELEGRAM_*</span> ใน <strong className="text-white">Secrets</strong>) หรือนำโค้ดไปรันบนเซิร์ฟเวอร์ของคุณเองด้วย <span className="font-mono">npm run build &amp;&amp; npm start</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDevHostNotice(false)}
                aria-label="ซ่อนข้อความแจ้งเตือนนี้"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-amber-300/80 hover:bg-amber-900/40 hover:text-amber-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Ringing Alarm Control Banner (Visible while any alert is repeating) */}
        {ringingAlerts.length > 0 && (
          <section
            role="alert"
            aria-live="assertive"
            className="rounded-2xl border border-amber-500/70 bg-[#231710] p-4 sm:p-5 shadow-xl"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-amber-300">
                  <BellRing className="h-5 w-5 shrink-0 text-amber-400" />
                  <span>
                    กำลังแจ้งเตือนราคาหุ้นซ้ำ ({ringingAlerts.length} รายการ)
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-amber-100/90">
                  {ringingAlerts
                    .map((a) => {
                      const price =
                        quotes[a.symbol]?.price ??
                        a.triggeredPrice ??
                        a.targetPrice;
                      return `${a.symbol} แตะ ${price.toFixed(2)} (เป้า ${a.condition} ${a.targetPrice.toFixed(2)})`;
                    })
                    .join(' · ')}
                </p>
              </div>

              <button
                type="button"
                onClick={handleDismissAllRinging}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 active:scale-[0.99] whitespace-nowrap shrink-0"
              >
                <VolumeX className="h-4 w-4 shrink-0" />
                <span>ปิดการแจ้งเตือนทั้งหมด</span>
              </button>
            </div>
          </section>
        )}

        {activePage === 'telegram' ? (
          <TelegramSettingsPage
            settings={telegramSettings}
            onUpdateSettings={handleUpdateTelegramSettings}
            onBackToDashboard={() => setActivePage('dashboard')}
            onNotifyToast={(title, description, variant) =>
              pushToast({ symbol: 'TELEGRAM', title, description, variant })
            }
          />
        ) : activePage === 'sqlserver' ? (
          <SqlServerSettingsPage
            sqlStatus={sqlStatus}
            onStatusChange={setSqlStatus}
            onApplySqlState={applySqlState}
            onPullFromSqlServer={pullFromSqlServer}
            currentAlerts={alerts}
            currentHistory={history}
            currentTelegramSettings={telegramSettings}
            currentPriceMode={priceMode}
            onBackToDashboard={() => setActivePage('dashboard')}
            onNotifyToast={(title, description, variant) =>
              pushToast({ symbol: 'SQL SERVER', title, description, variant })
            }
          />
        ) : (
          <>
            {/* Hero / Workspace Toolbar & Summary Strip */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                ระบบแจ้งเตือนราคาหุ้นเรียลไทม์
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                ดึงราคาจริงจากตลาดหุ้นไทย (SET) และตลาดโลกอัตโนมัติทุก 3 วินาที พร้อมเสียงแจ้งเตือนซ้ำจนกว่าจะปิด
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PWAInstallButton />
              <button
                type="button"
                onClick={downloadStandaloneHtml}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                title="ดาวน์โหลดเป็นไฟล์ .html เดี่ยวสำหรับเปิดใช้งานออฟไลน์"
              >
                <Download className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>ดาวน์โหลดไฟล์ .html</span>
              </button>
            </div>
          </div>

          {/* 4-column Summary Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-slate-800/90 bg-[#111827] px-4 py-3.5">
              <div className="text-xs text-slate-400">กำลังเฝ้าระวัง</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-400">
                {stats.active}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#111827] px-4 py-3.5">
              <div className="text-xs text-slate-400">
                {stats.ringing > 0 ? 'กำลังแจ้งเตือนซ้ำ' : 'ถึงเป้าหมายแล้ว'}
              </div>
              <div
                className={`mt-1 font-mono tabular-nums text-2xl font-bold ${
                  stats.ringing > 0 ? 'text-amber-400' : 'text-rose-400'
                }`}
              >
                {stats.ringing > 0 ? stats.ringing : stats.triggered}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#111827] px-4 py-3.5">
              <div className="text-xs text-slate-400">หุ้นที่ติดตาม</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-white">
                {stats.uniqueSymbols}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-[#111827] px-4 py-3.5">
              <div className="text-xs text-slate-400">สถานะแจ้งเตือน</div>
              <div className="mt-1.5 flex items-center gap-2 text-sm font-semibold text-slate-100">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${permissionDisplay.dotClass}`}
                />
                <span className="truncate">{permissionDisplay.shortLabel}</span>
              </div>
            </div>
          </div>

          {/* Live Feed, Mode Switch & Audio Controls Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/90 bg-[#111827] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-slate-200">
                {priceMode === 'live'
                  ? 'ฟีดราคาจริงจากตลาด (ทุก 3 วินาที)'
                  : 'ฟีดจำลองราคาทดสอบ (ทุก 3 วินาที)'}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span
                className={
                  isFeedRunning ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'
                }
              >
                {isFeedRunning ? 'กำลังทำงาน' : 'หยุดชั่วคราว'}
              </span>
              {lastUpdated && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-400">
                    อัปเดตล่าสุด {lastUpdated}
                  </span>
                </>
              )}
              {feedError && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-rose-400">{feedError}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-[#0B0F17] p-1"
                role="group"
                aria-label="แหล่งข้อมูลราคา"
              >
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioEngine();
                    setPriceMode('live');
                    if (sqlConnectedRef.current) {
                      void saveSqlServerSettings({ priceMode: 'live' }).catch(() => {});
                    }
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    priceMode === 'live'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ราคาจริง (Live)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioEngine();
                    setPriceMode('simulated');
                    if (sqlConnectedRef.current) {
                      void saveSqlServerSettings({ priceMode: 'simulated' }).catch(() => {});
                    }
                  }}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    priceMode === 'simulated'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  จำลองราคา
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  unlockAudioEngine();
                  setIsFeedRunning((v) => !v);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                {isFeedRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5 text-amber-400" />
                    <span>หยุดฟีดชั่วคราว</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                    <span>เริ่มฟีด 3 วิ</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  unlockAudioEngine();
                  void runPriceCycle();
                }}
                disabled={isTicking}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-sky-400 ${
                    isTicking ? 'animate-spin' : ''
                  }`}
                />
                <span>อัปเดตทันที</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  unlockAudioEngine();
                  setSoundEnabled((v) => !v);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span>เสียง: เปิด</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                    <span>เสียง: ปิด</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Main 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Add Alert Form */}
          <div className="lg:col-span-4 lg:sticky lg:top-20">
            <AddAlertForm
              quotes={quotes}
              onQuoteDiscovered={handleQuoteDiscovered}
              onAddAlert={handleAddAlert}
            />
          </div>

          {/* Right Column: Active Alerts List & History */}
          <div className="lg:col-span-8 space-y-6">
            <section id="alerts-section" className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-white">
                    รายการแจ้งเตือนที่ตั้งไว้
                  </h2>
                  <span className="font-mono tabular-nums text-xs text-slate-400">
                    · {filteredAlerts.length} รายการ
                  </span>
                </div>

                {/* Filter & Search */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ค้นหาหุ้น..."
                      aria-label="ค้นหาชื่อหุ้น"
                      className="w-full sm:w-40 min-h-[40px] rounded-xl border border-slate-800 bg-[#111827] pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div
                    className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#111827] p-1 overflow-x-auto"
                    role="tablist"
                    aria-label="กรองตามสถานะ"
                  >
                    {(
                      [
                        { id: 'all', label: 'ทั้งหมด' },
                        { id: 'active', label: 'เฝ้าระวัง' },
                        { id: 'ringing', label: 'กำลังเตือน' },
                        { id: 'triggered', label: 'ปิดแล้ว' },
                        { id: 'paused', label: 'หยุดไว้' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={filterStatus === tab.id}
                        onClick={() => setFilterStatus(tab.id)}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          filterStatus === tab.id
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {filteredAlerts.length === 0 ? (
                <div className="rounded-2xl border border-slate-800/90 bg-[#111827] px-6 py-12 text-center">
                  <p className="text-sm font-medium text-slate-300">
                    {alerts.length === 0
                      ? 'ยังไม่มีรายการแจ้งเตือนราคาหุ้น'
                      : 'ไม่พบรายการแจ้งเตือนที่ตรงกับเงื่อนไขการกรอง'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {alerts.length === 0
                      ? 'เพิ่มชื่อหุ้นและราคาเป้าหมายจากแบบฟอร์มเพื่อเริ่มเฝ้าระวังราคา'
                      : 'ลองเปลี่ยนตัวกรองสถานะหรือล้างคำค้นหา'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAlerts.map((alert) => (
                    <AlertCard
                      key={alert.id}
                      alert={alert}
                      quote={quotes[alert.symbol]}
                      onToggle={handleToggleAlert}
                      onDismissRinging={handleDismissRinging}
                      onDelete={handleDeleteAlert}
                      onManualPriceTest={handleManualPriceTest}
                    />
                  ))}
                </div>
              )}
            </section>

            <HistorySection
              history={history}
              onClearHistory={handleClearHistory}
            />
          </div>
        </div>

        {/* Mobile Chrome Advisory Box */}
        <aside className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="text-xs sm:text-sm leading-relaxed text-amber-100/90 space-y-1">
              <p className="font-semibold text-amber-300">
                คำแนะนำการใช้งานบน Google Chrome สมาร์ทโฟน และระบบแจ้งเตือน Telegram
              </p>
              <p className="text-amber-200/85">
                บนมือถือระบบจะหยุดเสียงและเบราว์เซอร์เมื่อล็อกหน้าจอ แต่หากคุณเพิ่ม{' '}
                <strong className="text-amber-100">Telegram</strong> ในหน้า{' '}
                <button
                  type="button"
                  onClick={() => setActivePage('telegram')}
                  className="underline font-semibold text-sky-300 hover:text-sky-200"
                >
                  ตั้งค่า Telegram
                </button>{' '}
                ระบบหลังบ้านจะคอยตรวจสอบราคาหุ้นจริงและส่งข้อความเข้าแอป Telegram ให้คุณโดยอัตโนมัติแม้ขณะล็อกหน้าจอ
              </p>
            </div>
          </div>
        </aside>
          </>
        )}
      </main>

      <ToastBanner toasts={toasts} onDismiss={dismissToast} />
      {ringingAlerts.length > 0 && (
        <div className="fixed bottom-3 left-3 right-3 z-40 sm:hidden">
          <button
            type="button"
            onClick={handleDismissAllRinging}
            className="flex w-full h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white shadow-2xl active:scale-[0.98]"
          >
            <VolumeX className="h-4 w-4 shrink-0" />
            <span>ปิดเสียงแจ้งเตือนซ้ำ ({ringingAlerts.length} รายการ)</span>
          </button>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
