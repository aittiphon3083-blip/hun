import React, { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  SlidersHorizontal,
  Trash2,
  VolumeX,
} from 'lucide-react';
import { StockAlert, StockQuote } from '../types';

interface AlertCardProps {
  alert: StockAlert;
  quote?: StockQuote;
  onToggle: (id: string) => void;
  onDismissRinging: (id: string) => void;
  onDelete: (id: string) => void;
  onManualPriceTest: (symbol: string, manualPrice: number) => void;
}

export const AlertCard: React.FC<AlertCardProps> = ({
  alert,
  quote,
  onToggle,
  onDismissRinging,
  onDelete,
  onManualPriceTest,
}) => {
  const currentPrice = quote?.price ?? alert.targetPrice;
  const [testPriceInput, setTestPriceInput] = useState(currentPrice.toFixed(2));
  const [isEditingTest, setIsEditingTest] = useState(false);

  useEffect(() => {
    if (!isEditingTest && quote?.price !== undefined) {
      setTestPriceInput(quote.price.toFixed(2));
    }
  }, [quote?.price, isEditingTest]);

  const diffFromTarget = currentPrice - alert.targetPrice;
  const diffPercent =
    alert.targetPrice > 0 ? (diffFromTarget / alert.targetPrice) * 100 : 0;

  // คำนวณความใกล้เป้าหมาย (0% ถึง 100%) เพื่อแสดงแถบระยะห่างแบบเรียบง่าย
  const proximityRatio = Math.max(
    0,
    Math.min(100, 100 - Math.min(Math.abs(diffPercent), 15) * (100 / 15))
  );

  const isPriceUp = (quote?.change ?? 0) >= 0;

  const statusMeta =
    alert.status === 'active'
      ? {
          label: 'กำลังเฝ้าระวัง',
          textClass: 'text-emerald-400',
          icon: <BellRing className="h-3.5 w-3.5 shrink-0 text-emerald-400" />,
        }
      : alert.status === 'ringing'
      ? {
          label: 'กำลังแจ้งเตือนซ้ำ',
          textClass: 'text-amber-300 font-semibold',
          icon: <BellRing className="h-3.5 w-3.5 shrink-0 text-amber-300" />,
        }
      : alert.status === 'triggered'
      ? {
          label: 'แจ้งเตือนแล้ว',
          textClass: 'text-rose-400',
          icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-rose-400" />,
        }
      : {
          label: 'หยุดชั่วคราว',
          textClass: 'text-slate-400',
          icon: <PauseCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />,
        };

  const handleApplyManualPrice = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(testPriceInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setIsEditingTest(false);
    onManualPriceTest(alert.symbol, Number(parsed.toFixed(2)));
  };

  const handleJumpToTarget = () => {
    const hitPrice = Number(alert.targetPrice.toFixed(2));
    setTestPriceInput(hitPrice.toFixed(2));
    setIsEditingTest(false);
    onManualPriceTest(alert.symbol, hitPrice);
  };

  const currencyLabel = quote?.currency === 'USD' ? 'USD' : quote?.currency || 'บาท';
  const marketStatusLabel = quote?.isManualOverride
    ? 'ทดสอบราคา'
    : quote?.isLive
    ? quote.marketState === 'REGULAR'
      ? 'ตลาดเปิด · ราคาจริง'
      : 'ราคาตลาดล่าสุด'
    : 'โหมดจำลอง';

  return (
    <article
      className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
        alert.status === 'ringing'
          ? 'border-amber-500/80 bg-[#1B1612]'
          : 'border-slate-800/90 bg-[#111827] hover:border-slate-700/80'
      }`}
    >
      {/* Top summary row */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3 className="text-lg font-bold tracking-tight text-white">
              {alert.symbol}
            </h3>
            {quote?.resolvedSymbol && quote.resolvedSymbol !== alert.symbol && (
              <span className="font-mono text-[11px] text-slate-400">
                ({quote.resolvedSymbol})
              </span>
            )}
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${statusMeta.textClass}`}
            >
              {statusMeta.icon}
              <span>{statusMeta.label}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1 font-medium text-slate-300">
              {alert.condition === '>=' ? (
                <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5 text-rose-400" />
              )}
              <span>
                เป้า {alert.condition}{' '}
                <strong className="font-mono tabular-nums text-slate-100">
                  {alert.targetPrice.toFixed(2)}
                </strong>{' '}
                {currencyLabel}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className={quote?.isLive ? 'text-sky-400' : 'text-slate-400'}>
              {marketStatusLabel}
            </span>
            {alert.note && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[200px] text-slate-400">
                  {alert.note}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Live Price Block */}
        <div className="text-right shrink-0">
          <div className="flex items-baseline justify-end gap-1">
            <span className="font-mono tabular-nums text-xl font-bold tracking-tight text-white">
              {currentPrice.toFixed(2)}
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              {currencyLabel}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-end gap-1.5 font-mono tabular-nums text-xs">
            <span className={isPriceUp ? 'text-emerald-400' : 'text-rose-400'}>
              {quote
                ? `${quote.change >= 0 ? '+' : ''}${quote.change.toFixed(2)}`
                : '0.00'}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span
              className={
                Math.abs(diffPercent) < 0.01
                  ? 'text-amber-300 font-semibold'
                  : diffPercent >= 0
                  ? 'text-emerald-400/90'
                  : 'text-rose-400/90'
              }
              title="ส่วนต่างจากราคาเป้าหมาย"
            >
              {diffPercent >= 0 ? '+' : ''}
              {diffPercent.toFixed(2)}%
            </span>
          </div>
        </div>
      </div>

      {/* Subtle proximity progress bar */}
      <div className="mt-3.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full transition-all duration-300 ${
            alert.status === 'ringing'
              ? 'bg-amber-400'
              : alert.status === 'triggered'
              ? 'bg-rose-500'
              : alert.condition === '>='
              ? 'bg-emerald-500'
              : 'bg-sky-500'
          }`}
          style={{ width: `${proximityRatio}%` }}
        />
      </div>

      {/* Manual Price Test + Action Controls */}
      <div className="mt-4 flex flex-col gap-3 border-t border-slate-800/80 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
        <form
          onSubmit={handleApplyManualPrice}
          className="flex flex-wrap items-center gap-2"
        >
          <label
            htmlFor={`manual-price-${alert.id}`}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
            <span>ทดสอบราคา</span>
          </label>
          <input
            id={`manual-price-${alert.id}`}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            value={testPriceInput}
            onFocus={() => setIsEditingTest(true)}
            onChange={(e) => {
              setIsEditingTest(true);
              setTestPriceInput(e.target.value);
            }}
            className="w-24 min-h-[40px] rounded-lg border border-slate-700/80 bg-[#0B0F17] px-2.5 font-mono tabular-nums text-xs font-semibold text-white focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap"
          >
            ปรับราคา
          </button>
          <button
            type="button"
            onClick={handleJumpToTarget}
            className="min-h-[40px] rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition-colors hover:bg-sky-500/20 whitespace-nowrap"
          >
            ทดสอบแตะเป้า
          </button>
        </form>

        <div className="flex items-center justify-end gap-2">
          {alert.status === 'ringing' ? (
            <button
              type="button"
              onClick={() => onDismissRinging(alert.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 whitespace-nowrap"
            >
              <VolumeX className="h-4 w-4 shrink-0" />
              <span>ปิดการแจ้งเตือน</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggle(alert.id)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              {alert.status === 'active' ? (
                <>
                  <PauseCircle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>หยุดชั่วคราว</span>
                </>
              ) : (
                <>
                  <PlayCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{alert.status === 'triggered' ? 'ตั้งเตือนซ้ำ' : 'เปิดใช้งาน'}</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(alert.id)}
            aria-label={`ลบรายการแจ้งเตือน ${alert.symbol}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/20"
          >
            <Trash2 className="h-4 w-4 shrink-0" />
          </button>
        </div>
      </div>
    </article>
  );
};
