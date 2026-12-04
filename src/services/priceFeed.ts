import { StockQuote } from '../types';
import { appPath } from '../utils/appPath';

export type PriceFeedMode = 'live' | 'simulated';

/**
 * ราคาอ้างอิงเบื้องต้น (ใช้เป็นค่าตั้งต้นก่อนผลลัพธ์จริงจาก /api/quotes จะโหลดเสร็จ หรือในโหมดจำลอง)
 */
export const DEFAULT_SEED_PRICES: Record<string, number> = {
  PTT: 38.00,
  DELTA: 180.00,
  TDEX: 9.98,
  BSET100: 11.07,
  AOT: 56.25,
  KBANK: 253.00,
  ADVANC: 335.00,
  BDMS: 20.90,
  CPALL: 50.75,
  SCB: 155.50,
  GULF: 59.75,
  PTTEP: 144.00,
  AAPL: 354.00,
  NVDA: 152.55,
  TSLA: 260.00,
};

export const QUICK_SYMBOLS = [
  'PTT',
  'DELTA',
  'TDEX',
  'BSET100',
  'AOT',
  'KBANK',
  'AAPL',
  'NVDA',
] as const;

function getSeedPriceForSymbol(symbol: string): number {
  const normalized = symbol.trim().toUpperCase();
  if (DEFAULT_SEED_PRICES[normalized] !== undefined) {
    return DEFAULT_SEED_PRICES[normalized];
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = normalized.charCodeAt(i) + ((hash << 5) - hash);
  }
  const base = 15 + (Math.abs(hash) % 180);
  return Number(base.toFixed(2));
}

/**
 * ดึงราคาหุ้นจริงแบบกลุ่ม (Batch Live Quotes) ผ่าน Express Backend Proxy (/api/quotes)
 * ซึ่งเชื่อมต่อกับ Yahoo Finance API เพื่อหลีกเลี่ยงปัญหา CORS และรองรับทั้งหุ้นไทย (.BK) และหุ้นต่างประเทศ
 */
export async function fetchLiveStockQuotes(
  symbols: string[]
): Promise<{ quotes: Record<string, StockQuote>; errors: Record<string, string> }> {
  const unique = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
  );
  if (unique.length === 0) {
    return { quotes: {}, errors: {} };
  }

  const response = await fetch(
    appPath(`api/quotes?symbols=${encodeURIComponent(unique.join(','))}`),
    { cache: 'no-store' }
  );

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    quotes: Record<
      string,
      {
        symbol: string;
        resolvedSymbol?: string;
        price: number;
        previousClose: number;
        change: number;
        changePercent: number;
        currency?: string;
        exchangeName?: string;
        marketState?: string;
        updatedAt: string;
      }
    >;
    errors?: Record<string, string>;
  };

  const mapped: Record<string, StockQuote> = {};
  for (const [sym, item] of Object.entries(data.quotes || {})) {
    mapped[sym] = {
      symbol: sym,
      resolvedSymbol: item.resolvedSymbol,
      price: Number(item.price.toFixed(2)),
      previousPrice: Number(item.previousClose.toFixed(2)),
      change: Number(item.change.toFixed(2)),
      changePercent: Number(item.changePercent.toFixed(2)),
      currency: item.currency || 'THB',
      exchangeName: item.exchangeName,
      marketState: item.marketState,
      updatedAt: item.updatedAt,
      isLive: true,
      isManualOverride: false,
    };
  }

  return { quotes: mapped, errors: data.errors || {} };
}

/**
 * โมดูลดึงราคาหุ้นรายตัว fetchStockPrice(symbol)
 * รองรับทั้งโหมดราคาจริง (live) และโหมดจำลองราคา (simulated)
 */
export async function fetchStockPrice(
  symbol: string,
  currentQuote?: StockQuote,
  mode: PriceFeedMode = 'live'
): Promise<StockQuote> {
  const normalized = symbol.trim().toUpperCase();

  if (mode === 'live') {
    const response = await fetch(
      appPath(`api/quote?symbol=${encodeURIComponent(normalized)}`),
      { cache: 'no-store' }
    );
    if (response.ok) {
      const item = (await response.json()) as {
        symbol: string;
        resolvedSymbol?: string;
        price: number;
        previousClose: number;
        change: number;
        changePercent: number;
        currency?: string;
        exchangeName?: string;
        marketState?: string;
        updatedAt: string;
      };
      return {
        symbol: normalized,
        resolvedSymbol: item.resolvedSymbol,
        price: Number(item.price.toFixed(2)),
        previousPrice: Number(item.previousClose.toFixed(2)),
        change: Number(item.change.toFixed(2)),
        changePercent: Number(item.changePercent.toFixed(2)),
        currency: item.currency || 'THB',
        exchangeName: item.exchangeName,
        marketState: item.marketState,
        updatedAt: item.updatedAt,
        isLive: true,
        isManualOverride: false,
      };
    }
    throw new Error(`ไม่พบข้อมูลราคาจริงสำหรับ ${normalized}`);
  }

  // โหมดจำลองราคา (Simulated Random Walk) สำหรับใช้ทดสอบเวลาตลาดปิด
  const prevPrice = currentQuote?.price ?? getSeedPriceForSymbol(normalized);
  const isVolatileTick = Math.random() < 0.15;
  const maxStepPercent = isVolatileTick ? 0.018 : 0.0085;
  const deltaPercent = (Math.random() * 2 - 1) * maxStepPercent;
  const rawNext = prevPrice * (1 + deltaPercent);

  const nextPrice = Math.max(0.5, Number(rawNext.toFixed(2)));
  const change = Number((nextPrice - prevPrice).toFixed(2));
  const changePercent =
    prevPrice > 0 ? Number(((change / prevPrice) * 100).toFixed(2)) : 0;

  return {
    symbol: normalized,
    price: nextPrice,
    previousPrice: prevPrice,
    change,
    changePercent,
    currency: currentQuote?.currency || 'THB',
    updatedAt: new Date().toISOString(),
    isLive: false,
    isManualOverride: false,
  };
}
