import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Loader2, Plus } from 'lucide-react';
import { AlertCondition, StockQuote } from '../types';
import {
  DEFAULT_SEED_PRICES,
  fetchStockPrice,
  QUICK_SYMBOLS,
} from '../services/priceFeed';

interface AddAlertFormProps {
  quotes: Record<string, StockQuote>;
  onQuoteDiscovered: (quote: StockQuote) => void;
  onAddAlert: (input: {
    symbol: string;
    condition: AlertCondition;
    targetPrice: number;
    note: string;
  }) => void;
}

export const AddAlertForm: React.FC<AddAlertFormProps> = ({
  quotes,
  onQuoteDiscovered,
  onAddAlert,
}) => {
  const [symbol, setSymbol] = useState('PTT');
  const [condition, setCondition] = useState<AlertCondition>('>=');
  const [targetPrice, setTargetPrice] = useState('39.50');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lookupQuote, setLookupQuote] = useState<StockQuote | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const normalizedSymbol = symbol.trim().toUpperCase();
  const activeQuote = quotes[normalizedSymbol] ?? (lookupQuote?.symbol === normalizedSymbol ? lookupQuote : undefined);
  const currentReferencePrice =
    activeQuote?.price ?? DEFAULT_SEED_PRICES[normalizedSymbol];

  // ดึงราคาจริงของหุ้นที่พิมพ์อัตโนมัติ (Debounce 450ms) เมื่อยังไม่มีใน quotes
  useEffect(() => {
    if (!normalizedSymbol || normalizedSymbol.length < 1) {
      setLookupQuote(null);
      return;
    }
    if (quotes[normalizedSymbol]?.isLive) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsLookingUp(true);
      try {
        const q = await fetchStockPrice(normalizedSymbol, undefined, 'live');
        if (!cancelled) {
          setLookupQuote(q);
          onQuoteDiscovered(q);
        }
      } catch {
        if (!cancelled) {
          setLookupQuote(null);
        }
      } finally {
        if (!cancelled) {
          setIsLookingUp(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedSymbol, quotes, onQuoteDiscovered]);

  const handleQuickSelectSymbol = async (sym: string) => {
    setSymbol(sym);
    setError(null);
    const existing = quotes[sym];
    if (existing?.isLive) {
      const suggested =
        condition === '>=' ? existing.price * 1.015 : existing.price * 0.985;
      setTargetPrice(suggested.toFixed(2));
      return;
    }

    setIsLookingUp(true);
    try {
      const liveQuote = await fetchStockPrice(sym, undefined, 'live');
      setLookupQuote(liveQuote);
      onQuoteDiscovered(liveQuote);
      const suggested =
        condition === '>=' ? liveQuote.price * 1.015 : liveQuote.price * 0.985;
      setTargetPrice(suggested.toFixed(2));
    } catch {
      const refPrice = DEFAULT_SEED_PRICES[sym];
      if (refPrice !== undefined) {
        const suggested =
          condition === '>=' ? refPrice * 1.015 : refPrice * 0.985;
        setTargetPrice(suggested.toFixed(2));
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const applyPercentOffset = (percent: number) => {
    const base = currentReferencePrice ?? (parseFloat(targetPrice) || 50);
    const next = Math.max(0.01, base * (1 + percent / 100));
    setTargetPrice(next.toFixed(2));
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSymbol = symbol.trim().toUpperCase();
    const parsedPrice = Number(parseFloat(targetPrice).toFixed(2));

    if (!cleanSymbol) {
      setError('กรุณากรอกชื่อย่อหุ้น เช่น PTT, DELTA หรือ AAPL');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError('กรุณากรอกราคาเป้าหมายให้ถูกต้อง (มากกว่า 0.00)');
      return;
    }

    onAddAlert({
      symbol: cleanSymbol,
      condition,
      targetPrice: parsedPrice,
      note: note.trim(),
    });

    setNote('');
    setError(null);
  };

  return (
    <section
      id="add-alert-section"
      className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold tracking-tight text-slate-100">
          เพิ่มรายการแจ้งเตือนราคา
        </h2>
        <div className="flex items-center gap-1.5 font-mono tabular-nums text-xs text-slate-400">
          {isLookingUp ? (
            <span className="inline-flex items-center gap-1 text-sky-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>กำลังเช็คราคา...</span>
            </span>
          ) : currentReferencePrice !== undefined ? (
            <span>
              {activeQuote?.isLive ? 'ราคาจริง ' : 'อ้างอิง '}
              {normalizedSymbol}:{' '}
              <strong className="text-slate-200">
                {currentReferencePrice.toFixed(2)}
              </strong>{' '}
              {activeQuote?.currency || ''}
            </span>
          ) : null}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        <div>
          <label
            htmlFor="alert-symbol"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            ชื่อหุ้น / กองทุน ETF (Symbol)
          </label>
          <input
            id="alert-symbol"
            type="text"
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value.toUpperCase());
              setError(null);
            }}
            placeholder="เช่น PTT, DELTA, AAPL, NVDA, BTC-USD"
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
            className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 text-sm font-semibold uppercase tracking-wide text-white placeholder:font-normal placeholder:normal-case placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
          />
          <p className="mt-1.5 text-[11px] text-slate-400">
            หุ้นไทยพิมพ์ชื่อย่อได้เลย (เช่น PTT, DELTA, AOT) หรือหุ้นสหรัฐ (AAPL, NVDA) / คริปโต (BTC-USD)
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_SYMBOLS.map((sym) => {
              const active = normalizedSymbol === sym;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => void handleQuickSelectSymbol(sym)}
                  className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-slate-800/80 text-slate-300 border border-slate-700/60 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {sym}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-300 mb-1.5">
            เงื่อนไขการแจ้งเตือน (Condition)
          </span>
          <div
            className="grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="เงื่อนไขการแจ้งเตือน"
          >
            <button
              type="button"
              role="radio"
              aria-checked={condition === '>='}
              onClick={() => setCondition('>=')}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                condition === '>='
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700/80 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowUpRight className="h-4 w-4 shrink-0" />
              <span>สูงกว่าเท่ากับ (&gt;=)</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={condition === '<='}
              onClick={() => setCondition('<=')}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                condition === '<='
                  ? 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                  : 'border-slate-700/80 bg-[#0B0F17] text-slate-400 hover:text-slate-200'
              }`}
            >
              <ArrowDownRight className="h-4 w-4 shrink-0" />
              <span>ต่ำกว่าเท่ากับ (&lt;=)</span>
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="alert-target"
              className="block text-xs font-medium text-slate-300"
            >
              ราคาเป้าหมาย ({activeQuote?.currency || 'THB / USD'})
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPercentOffset(-2)}
                className="rounded-md px-2 py-0.5 font-mono text-[11px] font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
              >
                -2%
              </button>
              <button
                type="button"
                onClick={() => applyPercentOffset(2)}
                className="rounded-md px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors"
              >
                +2%
              </button>
            </div>
          </div>
          <input
            id="alert-target"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            value={targetPrice}
            onChange={(e) => {
              setTargetPrice(e.target.value);
              setError(null);
            }}
            onBlur={() => {
              const num = parseFloat(targetPrice);
              if (Number.isFinite(num) && num > 0) {
                setTargetPrice(num.toFixed(2));
              }
            }}
            placeholder="0.00"
            className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 font-mono tabular-nums text-base font-semibold text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
          />
        </div>

        <div>
          <label
            htmlFor="alert-note"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            หมายเหตุสั้นๆ (ไม่บังคับ)
          </label>
          <input
            id="alert-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เช่น แนวรับสำคัญ, จุดขายทำกำไร"
            maxLength={60}
            className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-emerald-500 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>บันทึกการแจ้งเตือน</span>
        </button>
      </form>
    </section>
  );
};
