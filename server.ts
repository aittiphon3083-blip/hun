import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type DbAlertHistoryItem,
  type DbStockAlert,
  type DbTelegramSettings,
  mssqlStore,
  SQL_SERVER_SCHEMA_SCRIPT,
  type SqlServerStoredConfig,
  validateSqlServerHost,
} from './src/server/mssqlStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SYMBOL_REGEX = /^[A-Z0-9.\-^=]{1,20}$/;
const BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,60}$/;
const CHAT_ID_REGEX = /^-?\d{5,20}$|^@[A-Za-z0-9_]{5,32}$/;
const MAX_SYMBOLS_PER_REQUEST = 25;
const CACHE_TTL_MS = 2000;
const SERVER_TELEGRAM_BOT_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const SERVER_TELEGRAM_CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim();
const DATA_DIR = path.resolve(__dirname, '.data');
const STATE_FILE_PATH = path.join(DATA_DIR, 'monitor-state.json');
const KEY_FILE_PATH = path.join(DATA_DIR, '.key');
const MAX_SERVER_REPEAT_SENDS = 20;
const SERVER_REPEAT_INTERVAL_MS = 30000;

interface CachedQuote {
  data: LiveQuoteResponse;
  expiresAt: number;
}

interface LiveQuoteResponse {
  symbol: string;
  resolvedSymbol: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  currency: string;
  exchangeName: string;
  marketState: string;
  updatedAt: string;
}

// หุ้นและ ETF ยอดนิยมในตลาดหลักทรัพย์ไทย (SET) ที่ผู้ใช้มักพิมพ์โดยไม่ใส่ .BK
const THAI_SET_SYMBOLS = new Set([
  'PTT', 'DELTA', 'TDEX', 'BSET100', 'AOT', 'KBANK', 'ADVANC', 'BDMS',
  'CPALL', 'SCB', 'GULF', 'PTTEP', 'TRUE', 'SCC', 'TOP', 'IVL', 'KTB',
  'BBL', 'TISCO', 'MINT', 'CPN', 'BEM', 'OR', 'CRC', 'HMPRO', 'BH',
  'KCE', 'HANA', 'EA', 'BANPU', 'TU', 'OSP', 'CBG', 'MTC', 'SAWAD',
  'TIDLOR', 'JMT', 'COM7', 'BGRIM', 'GPSC', 'RATCH', 'EGCO', 'WHA',
  'LH', 'AP', 'SPALI', 'SIRI', 'BTS', 'TTB', 'BAM', 'STA', 'STGT',
  'CPF', 'GUNKUL', 'BCP', 'IRPC', 'CK', 'BCH', 'CHG', 'MEGA', 'PLANB',
  'VGI', 'MAJOR', 'DOHOME', 'GLOBAL', 'SCGP', 'AWC', 'TLI', 'BLA',
]);

const quoteCache = new Map<string, CachedQuote>();
const resolvedTickerCache = new Map<string, string>();

async function fetchYahooChart(ticker: string): Promise<LiveQuoteResponse | null> {
  const hosts = [
    'https://query1.finance.yahoo.com',
    'https://query2.finance.yahoo.com',
  ];

  for (const host of hosts) {
    const url = `${host}/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1m&range=1d`;
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SetPulseAlert/1.0)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        continue;
      }

      const json = (await response.json()) as {
        chart?: {
          result?: Array<{
            meta?: {
              symbol?: string;
              regularMarketPrice?: number;
              chartPreviousClose?: number;
              previousClose?: number;
              currency?: string;
              exchangeName?: string;
              marketState?: string;
              regularMarketTime?: number;
            };
          }>;
        };
      };

      const meta = json?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== 'number') {
        continue;
      }

      const price = Number(meta.regularMarketPrice.toFixed(2));
      const prevCloseRaw =
        typeof meta.chartPreviousClose === 'number'
          ? meta.chartPreviousClose
          : typeof meta.previousClose === 'number'
          ? meta.previousClose
          : price;
      const previousClose = Number(prevCloseRaw.toFixed(2));
      const change = Number((price - previousClose).toFixed(2));
      const changePercent =
        previousClose > 0
          ? Number(((change / previousClose) * 100).toFixed(2))
          : 0;

      return {
        symbol: ticker,
        resolvedSymbol: meta.symbol || ticker,
        price,
        previousClose,
        change,
        changePercent,
        currency: meta.currency || 'THB',
        exchangeName: meta.exchangeName || '',
        marketState: meta.marketState || 'REGULAR',
        updatedAt: meta.regularMarketTime
          ? new Date(meta.regularMarketTime * 1000).toISOString()
          : new Date().toISOString(),
      };
    } catch {
      // ลอง host ถัดไป
    }
  }

  return null;
}

async function resolveAndFetchQuote(rawSymbol: string): Promise<LiveQuoteResponse | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!SYMBOL_REGEX.test(symbol)) {
    return null;
  }

  const cached = quoteCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const candidates: string[] = [];
  const knownResolved = resolvedTickerCache.get(symbol);
  if (knownResolved) {
    candidates.push(knownResolved);
  } else if (symbol.includes('.') || symbol.includes('-') || symbol.startsWith('^')) {
    candidates.push(symbol);
  } else if (THAI_SET_SYMBOLS.has(symbol)) {
    candidates.push(`${symbol}.BK`, symbol);
  } else {
    candidates.push(symbol, `${symbol}.BK`);
  }

  for (const candidate of candidates) {
    const result = await fetchYahooChart(candidate);
    if (result) {
      resolvedTickerCache.set(symbol, candidate);
      const normalized: LiveQuoteResponse = {
        ...result,
        symbol,
      };
      quoteCache.set(symbol, {
        data: normalized,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
      return normalized;
    }
  }

  return null;
}

interface WatcherAlert {
  id: string;
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  note: string;
  status: 'active' | 'ringing' | 'triggered' | 'paused';
  lastRepeatSentAt?: number;
  repeatCount?: number;
}

interface WatcherTelegramTarget {
  id: string;
  label: string;
  chatId: string;
  botToken: string;
  useServerToken?: boolean;
  enabled: boolean;
}

interface PersistedTelegramTarget {
  id: string;
  label: string;
  chatId: string;
  encryptedBotToken?: string;
  useServerToken?: boolean;
  enabled: boolean;
}

interface ServerTriggeredEvent {
  alertId: string;
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  triggeredPrice: number;
  note: string;
  triggeredAt: string;
}

let watcherAlerts: WatcherAlert[] = [];
let watcherTargets: WatcherTelegramTarget[] = [];
let watcherEnabled = false;
let watcherRepeatTelegram = false;
let watcherPriceMode: 'live' | 'simulated' = 'live';
let lastBrowserHeartbeat = 0;
let lastServerWatcherCheckAt = '';
let pendingTriggeredEvents: ServerTriggeredEvent[] = [];

function getEncryptionKey(): Buffer {
  const envSecret = (process.env.MONITOR_STATE_SECRET || '').trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(KEY_FILE_PATH)) {
    const rawHex = fs.readFileSync(KEY_FILE_PATH, 'utf8').trim();
    if (rawHex.length === 64) {
      return Buffer.from(rawHex, 'hex');
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE_PATH, key.toString('hex'), { mode: 0o600 });
  return key;
}

function encryptSecret(plain: string): string {
  if (!plain) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecret(payload?: string): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const enc = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

interface PersistedSqlServerConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  encryptedPassword: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
}

function savePersistedWatcherState(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const persistedTargets: PersistedTelegramTarget[] = watcherTargets.map((t) => ({
      id: t.id,
      label: t.label,
      chatId: t.chatId,
      encryptedBotToken: t.botToken ? encryptSecret(t.botToken) : undefined,
      useServerToken: t.useServerToken,
      enabled: t.enabled,
    }));
    const rawSqlCfg = mssqlStore.getRawConfigForPersistence();
    const persistedSqlConfig: PersistedSqlServerConfig | null = rawSqlCfg
      ? {
          host: rawSqlCfg.host,
          port: rawSqlCfg.port,
          database: rawSqlCfg.database,
          user: rawSqlCfg.user,
          encryptedPassword: encryptSecret(rawSqlCfg.password),
          encrypt: rawSqlCfg.encrypt,
          trustServerCertificate: rawSqlCfg.trustServerCertificate,
        }
      : null;

    const payload = {
      watcherEnabled,
      watcherRepeatTelegram,
      watcherPriceMode,
      watcherAlerts,
      watcherTargets: persistedTargets,
      pendingTriggeredEvents,
      sqlServerConfig: persistedSqlConfig,
    };
    fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(payload), { mode: 0o600 });
  } catch {
    // Ignore write failures in read-only runtimes
  }
}

function loadPersistedWatcherState(): void {
  let loadedSqlConfig: SqlServerStoredConfig | null = null;
  try {
    if (fs.existsSync(STATE_FILE_PATH)) {
      const raw = fs.readFileSync(STATE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as {
        watcherEnabled?: boolean;
        watcherRepeatTelegram?: boolean;
        watcherPriceMode?: 'live' | 'simulated';
        watcherAlerts?: WatcherAlert[];
        watcherTargets?: PersistedTelegramTarget[];
        pendingTriggeredEvents?: ServerTriggeredEvent[];
        sqlServerConfig?: PersistedSqlServerConfig | null;
      };
      watcherEnabled = Boolean(parsed.watcherEnabled);
      watcherRepeatTelegram = Boolean(parsed.watcherRepeatTelegram);
      watcherPriceMode = parsed.watcherPriceMode === 'simulated' ? 'simulated' : 'live';
      if (Array.isArray(parsed.watcherAlerts)) {
        watcherAlerts = parsed.watcherAlerts;
      }
      if (Array.isArray(parsed.watcherTargets)) {
        watcherTargets = parsed.watcherTargets.map((t) => ({
          id: t.id,
          label: t.label,
          chatId: t.chatId,
          botToken: decryptSecret(t.encryptedBotToken),
          useServerToken: t.useServerToken,
          enabled: t.enabled,
        }));
      }
      if (Array.isArray(parsed.pendingTriggeredEvents)) {
        pendingTriggeredEvents = parsed.pendingTriggeredEvents;
      }
      if (parsed.sqlServerConfig && parsed.sqlServerConfig.host) {
        const pwd = decryptSecret(parsed.sqlServerConfig.encryptedPassword);
        if (pwd) {
          loadedSqlConfig = {
            host: parsed.sqlServerConfig.host,
            port: Number(parsed.sqlServerConfig.port) || 1433,
            database: parsed.sqlServerConfig.database,
            user: parsed.sqlServerConfig.user,
            password: pwd,
            encrypt: Boolean(parsed.sqlServerConfig.encrypt),
            trustServerCertificate: Boolean(parsed.sqlServerConfig.trustServerCertificate),
          };
        }
      }
    }
  } catch {
    // Ignore corrupted state
  }

  mssqlStore.initializeFromBoot(loadedSqlConfig);

  // หากตั้งค่า Env TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID ไว้ ให้พร้อมใช้งานทันทีแม้ยังไม่เคยเปิดเว็บ
  if (
    watcherTargets.length === 0 &&
    BOT_TOKEN_REGEX.test(SERVER_TELEGRAM_BOT_TOKEN) &&
    CHAT_ID_REGEX.test(SERVER_TELEGRAM_CHAT_ID)
  ) {
    watcherTargets = [
      {
        id: 'env-default',
        label: 'Telegram หลักของระบบ',
        chatId: SERVER_TELEGRAM_CHAT_ID,
        botToken: '',
        useServerToken: true,
        enabled: true,
      },
    ];
    watcherEnabled = true;
  }
}

function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveBotToken(rawToken?: string, useServerToken?: boolean): string {
  if (useServerToken && SERVER_TELEGRAM_BOT_TOKEN) {
    return SERVER_TELEGRAM_BOT_TOKEN;
  }
  const trimmed = (rawToken || '').trim();
  if (trimmed) return trimmed;
  return SERVER_TELEGRAM_BOT_TOKEN;
}

async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  htmlText: string
): Promise<{ ok: boolean; error?: string }> {
  if (!BOT_TOKEN_REGEX.test(botToken)) {
    return { ok: false, error: 'รูปแบบ Bot Token ไม่ถูกต้อง' };
  }
  if (!CHAT_ID_REGEX.test(chatId)) {
    return { ok: false, error: 'รูปแบบ Chat ID ไม่ถูกต้อง' };
  }

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(6000),
    });

    const payload = (await response.json()) as {
      ok?: boolean;
      description?: string;
    };
    if (!response.ok || !payload.ok) {
      return {
        ok: false,
        error: payload.description || `Telegram HTTP ${response.status}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'เชื่อมต่อ Telegram ไม่สำเร็จ',
    };
  }
}

function formatAlertTelegramHtml(params: {
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  currentPrice: number;
  currency?: string;
  note?: string;
  isRepeat?: boolean;
}): string {
  const directionEmoji = params.condition === '>=' ? '📈' : '📉';
  const prefix = params.isRepeat ? '🔔 <b>แจ้งเตือนซ้ำ:</b> ' : `${directionEmoji} <b>แจ้งเตือนราคาหุ้น:</b> `;
  const currency = escapeTelegramHtml(params.currency || 'THB');
  const symbol = escapeTelegramHtml(params.symbol);
  const condText = params.condition === '>=' ? 'สูงกว่าหรือเท่ากับ (&gt;=)' : 'ต่ำกว่าหรือเท่ากับ (&lt;=)';
  const noteLine = params.note ? `\n📝 หมายเหตุ: ${escapeTelegramHtml(params.note)}` : '';
  const timeText = new Date().toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return `${prefix}<b>${symbol}</b>\n💰 ราคาล่าสุด: <b>${params.currentPrice.toFixed(2)} ${currency}</b>\n🎯 เป้าหมาย: ${condText} ${params.targetPrice.toFixed(2)} ${currency}${noteLine}\n🕒 เวลา: ${timeText}`;
}

async function refreshWatcherFromSqlIfConfigured(): Promise<void> {
  if (!mssqlStore.getPublicStatus().configured) return;
  try {
    const dbState = await mssqlStore.loadState();
    if (!dbState) return;
    const prevById = new Map(watcherAlerts.map((a) => [a.id, a]));
    watcherAlerts = dbState.alerts.map((a) => {
      const prev = prevById.get(a.id);
      return {
        id: a.id,
        symbol: a.symbol,
        condition: a.condition,
        targetPrice: a.targetPrice,
        note: a.note,
        status: a.status,
        lastRepeatSentAt: prev?.lastRepeatSentAt,
        repeatCount: prev?.repeatCount,
      };
    });
    if (dbState.telegramSettings) {
      watcherEnabled = dbState.telegramSettings.enabled;
      watcherRepeatTelegram = dbState.telegramSettings.repeatWhileRinging;
      if (dbState.telegramSettings.targets.length > 0) {
        watcherTargets = dbState.telegramSettings.targets.map((t) => ({
          id: t.id,
          label: t.label,
          chatId: t.chatId,
          botToken: t.botToken,
          useServerToken: t.useServerToken,
          enabled: t.enabled,
        }));
      }
    }
    if (dbState.priceMode) {
      watcherPriceMode = dbState.priceMode;
    }
  } catch {
    // Use existing in-memory watcher state on transient DB hiccup
  }
}

async function runBackgroundWatcherTick(
  forceCheck = false
): Promise<{ checkedSymbols: number; triggeredNow: number }> {
  lastServerWatcherCheckAt = new Date().toISOString();
  // หากเบราว์เซอร์เพิ่งเรียก /api/quotes ภายใน 12 วินาทีล่าสุด ให้เบราว์เซอร์เป็นผู้แจ้งเพื่อไม่ให้ส่งซ้ำซ้อน
  if (!forceCheck && lastBrowserHeartbeat > 0 && Date.now() - lastBrowserHeartbeat < 12000) {
    return { checkedSymbols: 0, triggeredNow: 0 };
  }

  await refreshWatcherFromSqlIfConfigured();

  if (!watcherEnabled || watcherPriceMode !== 'live') {
    return { checkedSymbols: 0, triggeredNow: 0 };
  }

  const monitorAlerts = watcherAlerts.filter(
    (a) => a.status === 'active' || (watcherRepeatTelegram && a.status === 'ringing')
  );
  const activeTargets = watcherTargets.filter((t) => t.enabled);
  if (monitorAlerts.length === 0 || activeTargets.length === 0) {
    return { checkedSymbols: 0, triggeredNow: 0 };
  }

  const symbols = Array.from(new Set(monitorAlerts.map((a) => a.symbol))).slice(
    0,
    MAX_SYMBOLS_PER_REQUEST
  );
  const quotesBySymbol = new Map<string, LiveQuoteResponse>();

  await Promise.all(
    symbols.map(async (sym) => {
      const q = await resolveAndFetchQuote(sym);
      if (q) quotesBySymbol.set(sym, q);
    })
  );

  let triggeredNow = 0;
  let stateChanged = false;
  const nowMs = Date.now();
  const useSqlServer = mssqlStore.getPublicStatus().connected;

  for (const alert of monitorAlerts) {
    const q = quotesBySymbol.get(alert.symbol);
    if (!q) continue;

    if (alert.status === 'active') {
      const isHit =
        (alert.condition === '>=' && q.price >= alert.targetPrice) ||
        (alert.condition === '<=' && q.price <= alert.targetPrice);
      if (!isHit) continue;

      triggeredNow += 1;
      stateChanged = true;
      alert.status = watcherRepeatTelegram ? 'ringing' : 'triggered';
      alert.lastRepeatSentAt = nowMs;
      alert.repeatCount = 1;

      const triggeredAt = new Date().toISOString();
      pendingTriggeredEvents.push({
        alertId: alert.id,
        symbol: alert.symbol,
        condition: alert.condition,
        targetPrice: alert.targetPrice,
        triggeredPrice: q.price,
        note: alert.note,
        triggeredAt,
      });
      if (pendingTriggeredEvents.length > 50) {
        pendingTriggeredEvents.shift();
      }

      if (useSqlServer) {
        void mssqlStore
          .upsertAlert({
            id: alert.id,
            symbol: alert.symbol,
            condition: alert.condition,
            targetPrice: alert.targetPrice,
            note: alert.note,
            status: alert.status,
            createdAt: triggeredAt,
            triggeredAt,
            triggeredPrice: q.price,
          })
          .catch(() => {});
        void mssqlStore
          .insertHistoryItem({
            id: `srv-${alert.id}-${Date.now()}`,
            alertId: alert.id,
            symbol: alert.symbol,
            condition: alert.condition,
            targetPrice: alert.targetPrice,
            triggeredPrice: q.price,
            note: alert.note ? `${alert.note} (ส่งผ่าน Telegram เบื้องหลัง)` : 'ส่งผ่าน Telegram เบื้องหลัง',
            triggeredAt,
          })
          .catch(() => {});
      }

      const message = formatAlertTelegramHtml({
        symbol: alert.symbol,
        condition: alert.condition,
        targetPrice: alert.targetPrice,
        currentPrice: q.price,
        currency: q.currency,
        note: alert.note,
      });

      await Promise.allSettled(
        activeTargets.map((target) => {
          const token = resolveBotToken(target.botToken, target.useServerToken);
          return sendTelegramMessage(token, target.chatId, message);
        })
      );
    } else if (alert.status === 'ringing' && watcherRepeatTelegram) {
      const count = alert.repeatCount ?? 0;
      const lastSent = alert.lastRepeatSentAt ?? 0;
      if (count >= MAX_SERVER_REPEAT_SENDS) {
        alert.status = 'triggered';
        stateChanged = true;
        if (useSqlServer) {
          void mssqlStore
            .upsertAlert({
              id: alert.id,
              symbol: alert.symbol,
              condition: alert.condition,
              targetPrice: alert.targetPrice,
              note: alert.note,
              status: 'triggered',
              createdAt: new Date().toISOString(),
              triggeredAt: new Date().toISOString(),
              triggeredPrice: q.price,
            })
            .catch(() => {});
        }
        continue;
      }
      if (nowMs - lastSent >= SERVER_REPEAT_INTERVAL_MS) {
        alert.lastRepeatSentAt = nowMs;
        alert.repeatCount = count + 1;
        stateChanged = true;

        const message = formatAlertTelegramHtml({
          symbol: alert.symbol,
          condition: alert.condition,
          targetPrice: alert.targetPrice,
          currentPrice: q.price,
          currency: q.currency,
          note: alert.note,
          isRepeat: true,
        });

        await Promise.allSettled(
          activeTargets.map((target) => {
            const token = resolveBotToken(target.botToken, target.useServerToken);
            return sendTelegramMessage(token, target.chatId, message);
          })
        );
      }
    }
  }

  if (stateChanged) {
    savePersistedWatcherState();
  }

  return { checkedSymbols: symbols.length, triggeredNow };
}

async function startServer() {
  loadPersistedWatcherState();
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  const rawBasePath = (process.env.BASE_PATH || process.env.VITE_BASE_PATH || '/').trim();
  const baseMount =
    rawBasePath && rawBasePath !== '/'
      ? `/${rawBasePath.replace(/^\/+|\/+$/g, '')}`
      : '';
  if (baseMount) {
    app.use((req, _res, next) => {
      if (req.url === baseMount) {
        req.url = '/';
      } else if (req.url.startsWith(`${baseMount}/`)) {
        req.url = req.url.slice(baseMount.length) || '/';
      }
      next();
    });
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/quotes', async (req: Request, res: Response) => {
    lastBrowserHeartbeat = Date.now();
    const rawParam = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const requestedSymbols = Array.from(
      new Set(
        rawParam
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => s.length > 0)
      )
    ).slice(0, MAX_SYMBOLS_PER_REQUEST);

    if (requestedSymbols.length === 0) {
      res.status(400).json({ error: 'Missing symbols query parameter' });
      return;
    }

    const invalid = requestedSymbols.filter((s) => !SYMBOL_REGEX.test(s));
    if (invalid.length > 0) {
      res.status(400).json({ error: 'Invalid stock symbol format', invalid });
      return;
    }

    const quotes: Record<string, LiveQuoteResponse> = {};
    const errors: Record<string, string> = {};

    await Promise.all(
      requestedSymbols.map(async (sym) => {
        const quote = await resolveAndFetchQuote(sym);
        if (quote) {
          quotes[sym] = quote;
        } else {
          errors[sym] = 'ไม่พบข้อมูลราคาหุ้นในตลาด';
        }
      })
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotes,
      errors,
      fetchedAt: new Date().toISOString(),
    });
  });

  app.get('/api/quote', async (req: Request, res: Response) => {
    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : '';
    if (!symbol || !SYMBOL_REGEX.test(symbol)) {
      res.status(400).json({ error: 'Invalid stock symbol' });
      return;
    }

    const quote = await resolveAndFetchQuote(symbol);
    if (!quote) {
      res.status(404).json({ error: 'ไม่พบข้อมูลราคาหุ้นนี้' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(quote);
  });

  // --- Telegram Bot API & 24/7 Background Watcher Routes ---
  app.get('/api/telegram/status', (_req: Request, res: Response) => {
    res.json({
      hasServerBotToken: BOT_TOKEN_REGEX.test(SERVER_TELEGRAM_BOT_TOKEN),
      watcherEnabled,
      watcherAlertsCount: watcherAlerts.filter((a) => a.status === 'active').length,
      watcherRingingCount: watcherAlerts.filter((a) => a.status === 'ringing').length,
      watcherTargetsCount: watcherTargets.filter((t) => t.enabled).length,
      lastServerWatcherCheckAt,
      browserActive:
        lastBrowserHeartbeat > 0 && Date.now() - lastBrowserHeartbeat < 12000,
    });
  });

  // Endpoint สำหรับ Cloud Scheduler / cron-job.org เรียกปลุกและเช็คราคาทันทีแม้ปิดหน้าเว็บไว้
  app.get('/api/cron/check', async (_req: Request, res: Response) => {
    const result = await runBackgroundWatcherTick(true);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      watcherEnabled,
      activeAlerts: watcherAlerts.filter((a) => a.status === 'active').length,
      checkedSymbols: result.checkedSymbols,
      triggeredNow: result.triggeredNow,
      checkedAt: lastServerWatcherCheckAt,
    });
  });

  app.post('/api/telegram/detect-chat', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { botToken?: string; useServerToken?: boolean };
    const token = resolveBotToken(body.botToken, body.useServerToken);

    if (!BOT_TOKEN_REGEX.test(token)) {
      res.status(400).json({ error: 'กรุณากรอก Telegram Bot Token ให้ถูกต้อง' });
      return;
    }

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?limit=25`,
        { signal: AbortSignal.timeout(6000) }
      );
      const data = (await response.json()) as {
        ok?: boolean;
        description?: string;
        result?: Array<{
          message?: {
            chat?: {
              id: number;
              type?: string;
              title?: string;
              first_name?: string;
              last_name?: string;
              username?: string;
            };
          };
          channel_post?: {
            chat?: {
              id: number;
              type?: string;
              title?: string;
              first_name?: string;
              last_name?: string;
              username?: string;
            };
          };
        }>;
      };

      if (!response.ok || !data.ok) {
        res.status(400).json({
          error: data.description || 'ไม่สามารถอ่านข้อมูลจาก Telegram Bot ได้ (ตรวจสอบ Token)',
        });
        return;
      }

      const seen = new Map<
        string,
        { chatId: string; name: string; username?: string; type: string }
      >();

      for (const upd of data.result || []) {
        const chat = upd.message?.chat || upd.channel_post?.chat;
        if (!chat || typeof chat.id !== 'number') continue;
        const chatId = String(chat.id);
        if (!seen.has(chatId)) {
          const fullName =
            chat.title ||
            [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
            chat.username ||
            `Chat ${chatId}`;
          seen.set(chatId, {
            chatId,
            name: fullName,
            username: chat.username,
            type: chat.type || 'private',
          });
        }
      }

      res.json({ chats: Array.from(seen.values()) });
    } catch {
      res.status(502).json({ error: 'ไม่สามารถเชื่อมต่อ Telegram API ได้ในขณะนี้' });
    }
  });

  app.post('/api/telegram/test', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      botToken?: string;
      useServerToken?: boolean;
      chatId?: string;
      label?: string;
    };
    const token = resolveBotToken(body.botToken, body.useServerToken);
    const chatId = (body.chatId || '').trim();
    const label = (body.label || 'SetPulse Alert').trim();

    if (!BOT_TOKEN_REGEX.test(token)) {
      res.status(400).json({ error: 'Bot Token ไม่ถูกต้อง' });
      return;
    }
    if (!CHAT_ID_REGEX.test(chatId)) {
      res.status(400).json({ error: 'Chat ID ไม่ถูกต้อง (ต้องเป็นตัวเลข หรือ @username)' });
      return;
    }

    const html = `✅ <b>เชื่อมต่อ SetPulse Stock Alert สำเร็จ!</b>\n📌 ช่องทาง: ${escapeTelegramHtml(label)}\n🔔 พร้อมรับแจ้งเตือนราคาหุ้นแบบเรียลไทม์ผ่าน Telegram แล้ว`;
    const result = await sendTelegramMessage(token, chatId, html);

    if (!result.ok) {
      res.status(400).json({ error: result.error || 'ส่งข้อความทดสอบไม่สำเร็จ' });
      return;
    }

    res.json({ ok: true });
  });

  app.post('/api/telegram/notify', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      targets?: Array<{
        chatId?: string;
        botToken?: string;
        useServerToken?: boolean;
        enabled?: boolean;
      }>;
      symbol?: string;
      condition?: '>=' | '<=';
      targetPrice?: number;
      currentPrice?: number;
      currency?: string;
      note?: string;
      isRepeat?: boolean;
    };

    const symbol = (body.symbol || '').trim().toUpperCase();
    if (!SYMBOL_REGEX.test(symbol)) {
      res.status(400).json({ error: 'Invalid stock symbol' });
      return;
    }

    const condition = body.condition === '<=' ? '<=' : '>=';
    const targetPrice = Number(body.targetPrice);
    const currentPrice = Number(body.currentPrice);
    if (!Number.isFinite(targetPrice) || !Number.isFinite(currentPrice)) {
      res.status(400).json({ error: 'Invalid prices' });
      return;
    }

    const validTargets = (body.targets || []).filter(
      (t) => t.enabled !== false && CHAT_ID_REGEX.test((t.chatId || '').trim())
    );

    if (validTargets.length === 0) {
      res.status(400).json({ error: 'ไม่มีช่องทาง Telegram ที่เปิดใช้งาน' });
      return;
    }

    const html = formatAlertTelegramHtml({
      symbol,
      condition,
      targetPrice,
      currentPrice,
      currency: body.currency,
      note: body.note,
      isRepeat: body.isRepeat,
    });

    const results = await Promise.all(
      validTargets.slice(0, 10).map(async (target) => {
        const token = resolveBotToken(target.botToken, target.useServerToken);
        return sendTelegramMessage(token, (target.chatId || '').trim(), html);
      })
    );

    const sentCount = results.filter((r) => r.ok).length;
    const errors = results.filter((r) => !r.ok).map((r) => r.error || 'Unknown error');

    res.json({
      ok: sentCount > 0,
      sentCount,
      failedCount: results.length - sentCount,
      errors,
    });
  });

  app.post('/api/telegram/sync-watcher', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      enabled?: boolean;
      repeatWhileRinging?: boolean;
      priceMode?: 'live' | 'simulated';
      alerts?: WatcherAlert[];
      targets?: WatcherTelegramTarget[];
    };

    watcherEnabled = Boolean(body.enabled);
    watcherRepeatTelegram = Boolean(body.repeatWhileRinging);
    watcherPriceMode = body.priceMode === 'simulated' ? 'simulated' : 'live';

    if (Array.isArray(body.alerts)) {
      const existingById = new Map(watcherAlerts.map((a) => [a.id, a]));
      watcherAlerts = body.alerts
        .filter((a) => a && SYMBOL_REGEX.test(String(a.symbol || '').toUpperCase()))
        .slice(0, 50)
        .map((a) => {
          const prev = existingById.get(String(a.id));
          return {
            id: String(a.id),
            symbol: String(a.symbol).toUpperCase(),
            condition: a.condition === '<=' ? '<=' : '>=',
            targetPrice: Number(a.targetPrice),
            note: String(a.note || '').slice(0, 80),
            status: a.status,
            lastRepeatSentAt: prev?.lastRepeatSentAt,
            repeatCount: prev?.repeatCount,
          };
        });
    }

    if (Array.isArray(body.targets)) {
      watcherTargets = body.targets
        .filter((t) => t && CHAT_ID_REGEX.test(String(t.chatId || '').trim()))
        .slice(0, 10)
        .map((t) => ({
          id: String(t.id),
          label: String(t.label || 'Telegram').slice(0, 40),
          chatId: String(t.chatId).trim(),
          botToken: String(t.botToken || '').trim(),
          useServerToken: Boolean(t.useServerToken),
          enabled: Boolean(t.enabled),
        }));
    }

    savePersistedWatcherState();
    res.json({ ok: true });
  });

  app.get('/api/telegram/watcher-events', (_req: Request, res: Response) => {
    const events = pendingTriggeredEvents.splice(0, pendingTriggeredEvents.length);
    if (events.length > 0) {
      savePersistedWatcherState();
    }
    res.json({ events });
  });

  // --- External Microsoft SQL Server Connection & Sync Routes ---
  app.get('/api/sqlserver/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...mssqlStore.getPublicStatus(),
      schemaScript: SQL_SERVER_SCHEMA_SCRIPT,
    });
  });

  app.post('/api/sqlserver/test', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      host?: string;
      port?: number;
      database?: string;
      user?: string;
      password?: string;
      encrypt?: boolean;
      trustServerCertificate?: boolean;
    };

    const host = String(body.host || '').trim();
    const database = String(body.database || '').trim();
    const user = String(body.user || '').trim();
    const port = Number(body.port || 1433);
    const password = mssqlStore.resolveIncomingPassword(body.password);

    const hostValidation = validateSqlServerHost(host);
    if (!hostValidation.valid) {
      res.status(400).json({ ok: false, error: hostValidation.error });
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      res.status(400).json({ ok: false, error: 'Port ต้องอยู่ระหว่าง 1 ถึง 65535' });
      return;
    }
    if (!database || database.length > 128) {
      res.status(400).json({ ok: false, error: 'กรุณาระบุชื่อ Database' });
      return;
    }
    if (!user || user.length > 128) {
      res.status(400).json({ ok: false, error: 'กรุณาระบุชื่อผู้ใช้ (Username)' });
      return;
    }
    if (!password) {
      res.status(400).json({ ok: false, error: 'กรุณากรอกรหัสผ่าน SQL Server' });
      return;
    }

    const result = await mssqlStore.testConnection({
      host,
      port,
      database,
      user,
      password,
      encrypt: body.encrypt !== false,
      trustServerCertificate: body.trustServerCertificate !== false,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/sqlserver/connect', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      host?: string;
      port?: number;
      database?: string;
      user?: string;
      password?: string;
      encrypt?: boolean;
      trustServerCertificate?: boolean;
    };

    const host = String(body.host || '').trim();
    const database = String(body.database || '').trim();
    const user = String(body.user || '').trim();
    const port = Number(body.port || 1433);
    const password = mssqlStore.resolveIncomingPassword(body.password);

    const hostValidation = validateSqlServerHost(host);
    if (!hostValidation.valid) {
      res.status(400).json({ error: hostValidation.error });
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      res.status(400).json({ error: 'Port ต้องอยู่ระหว่าง 1 ถึง 65535' });
      return;
    }
    if (!database || database.length > 128) {
      res.status(400).json({ error: 'กรุณาระบุชื่อ Database' });
      return;
    }
    if (!user || user.length > 128) {
      res.status(400).json({ error: 'กรุณาระบุชื่อผู้ใช้ (Username)' });
      return;
    }
    if (!password) {
      res.status(400).json({ error: 'กรุณากรอกรหัสผ่าน SQL Server' });
      return;
    }

    try {
      const status = await mssqlStore.connectAndEnsureSchema(
        {
          host,
          port,
          database,
          user,
          password,
          encrypt: body.encrypt !== false,
          trustServerCertificate: body.trustServerCertificate !== false,
        },
        'ui'
      );
      savePersistedWatcherState();
      const loaded = await mssqlStore.loadState();
      await refreshWatcherFromSqlIfConfigured();
      res.json({
        ok: true,
        status,
        state: loaded,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ SQL Server ได้',
      });
    }
  });

  app.post('/api/sqlserver/disconnect', async (_req: Request, res: Response) => {
    await mssqlStore.clearConfigAndDisconnect();
    savePersistedWatcherState();
    res.json({ ok: true, status: mssqlStore.getPublicStatus() });
  });

  app.get('/api/sqlserver/state', async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const initialStatus = mssqlStore.getPublicStatus();
    if (!initialStatus.configured) {
      res.json({
        status: initialStatus,
        state: null,
      });
      return;
    }

    try {
      const state = await mssqlStore.loadState();
      res.json({
        status: mssqlStore.getPublicStatus(),
        state,
      });
    } catch {
      res.status(502).json({
        status: mssqlStore.getPublicStatus(),
        state: null,
        error: 'ไม่สามารถดึงข้อมูลจาก SQL Server ได้ชั่วคราว',
      });
    }
  });

  app.post('/api/sqlserver/import', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      alerts?: DbStockAlert[];
      history?: DbAlertHistoryItem[];
      telegramSettings?: DbTelegramSettings;
      priceMode?: 'live' | 'simulated';
    };
    try {
      await mssqlStore.importStateBatch({
        alerts: Array.isArray(body.alerts) ? body.alerts : [],
        history: Array.isArray(body.history) ? body.history : [],
        telegramSettings: body.telegramSettings || {
          enabled: true,
          repeatWhileRinging: false,
          targets: [],
        },
        priceMode: body.priceMode === 'simulated' ? 'simulated' : 'live',
      });
      await refreshWatcherFromSqlIfConfigured();
      const state = await mssqlStore.loadState();
      res.json({ ok: true, status: mssqlStore.getPublicStatus(), state });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'นำเข้าข้อมูลลง SQL Server ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/sqlserver/alerts', async (req: Request, res: Response) => {
    const alert = req.body as DbStockAlert;
    if (!alert || !alert.id || !SYMBOL_REGEX.test(String(alert.symbol || '').toUpperCase())) {
      res.status(400).json({ error: 'ข้อมูลรายการแจ้งเตือนไม่ถูกต้อง' });
      return;
    }
    try {
      await mssqlStore.upsertAlert(alert);
      await refreshWatcherFromSqlIfConfigured();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'บันทึกลง SQL Server ไม่สำเร็จ' });
    }
  });

  app.delete('/api/sqlserver/alerts/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Missing alert ID' });
      return;
    }
    try {
      await mssqlStore.deleteAlert(id);
      await refreshWatcherFromSqlIfConfigured();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'ลบรายการจาก SQL Server ไม่สำเร็จ' });
    }
  });

  app.post('/api/sqlserver/alerts/dismiss-all', async (_req: Request, res: Response) => {
    try {
      await mssqlStore.dismissAllRinging();
      await refreshWatcherFromSqlIfConfigured();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'อัปเดตสถานะใน SQL Server ไม่สำเร็จ' });
    }
  });

  app.post('/api/sqlserver/history', async (req: Request, res: Response) => {
    const item = req.body as DbAlertHistoryItem;
    if (!item || !item.id || !SYMBOL_REGEX.test(String(item.symbol || '').toUpperCase())) {
      res.status(400).json({ error: 'ข้อมูลประวัติไม่ถูกต้อง' });
      return;
    }
    try {
      await mssqlStore.insertHistoryItem(item);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'บันทึกประวัติลง SQL Server ไม่สำเร็จ' });
    }
  });

  app.delete('/api/sqlserver/history', async (_req: Request, res: Response) => {
    try {
      await mssqlStore.clearHistory();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'ล้างประวัติใน SQL Server ไม่สำเร็จ' });
    }
  });

  app.put('/api/sqlserver/settings', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      telegramSettings?: DbTelegramSettings;
      priceMode?: 'live' | 'simulated';
    };
    try {
      if (body.telegramSettings) {
        await mssqlStore.saveSetting(
          'telegram_settings',
          JSON.stringify(body.telegramSettings)
        );
      }
      if (body.priceMode === 'live' || body.priceMode === 'simulated') {
        await mssqlStore.saveSetting('price_mode', body.priceMode);
      }
      await refreshWatcherFromSqlIfConfigured();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'บันทึกการตั้งค่าลง SQL Server ไม่สำเร็จ' });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const runningUnderTsx = process.execArgv.some((arg) =>
    arg.toLowerCase().includes('tsx')
  );
  const useProdStatic =
    process.env.NODE_ENV === 'production' ||
    (!runningUnderTsx && fs.existsSync(distDir));

  if (!useProdStatic) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch {
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.get('*path', (_req: Request, res: Response) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    }
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*path', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SetPulse Alert server running on http://0.0.0.0:${PORT}`);
  });

  // ตรวจสอบราคาเบื้องหลังทุก 5 วินาทีเมื่อผู้ใช้ปิดหน้าจอหรือพับเบราว์เซอร์
  setInterval(() => {
    void runBackgroundWatcherTick();
  }, 5000);
}

void startServer();
