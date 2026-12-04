import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, History, Trash2 } from 'lucide-react';
import { AlertHistoryItem } from '../types';

interface HistorySectionProps {
  history: AlertHistoryItem[];
  onClearHistory: () => void;
}

export const HistorySection: React.FC<HistorySectionProps> = ({
  history,
  onClearHistory,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    onClearHistory();
    setConfirmClear(false);
  };

  return (
    <section
      id="history-section"
      className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-400 shrink-0" />
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            ประวัติการแจ้งเตือน
          </h2>
          <span className="font-mono tabular-nums text-xs text-slate-400">
            · {history.length} รายการ
          </span>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[40px] rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                ยกเลิก
              </button>
            )}
            <button
              type="button"
              onClick={handleClearClick}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                confirmClear
                  ? 'bg-rose-600 text-white hover:bg-rose-500'
                  : 'border border-rose-500/20 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>{confirmClear ? 'ยืนยันล้างประวัติ' : 'ล้างประวัติ'}</span>
            </button>
          </div>
        )}
      </div>

      {history.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm text-slate-400">
            ยังไม่มีประวัติการแจ้งเตือนที่เกิดขึ้น
          </p>
          <p className="mt-1 text-xs text-slate-500">
            เมื่อราคาหุ้นวิ่งแตะเป้าหมาย รายการจะถูกบันทึกไว้ที่นี่โดยอัตโนมัติ
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-800/80">
          {history.map((item) => {
            const isUp = item.condition === '>=';
            return (
              <li
                key={item.id}
                className="flex flex-col gap-1.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-white">
                      {item.symbol}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold ${
                        isUp ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isUp ? (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" />
                      )}
                      {item.triggeredPrice.toFixed(2)} บาท
                    </span>
                    <span className="text-xs text-slate-500">
                      (เป้า {item.condition} {item.targetPrice.toFixed(2)})
                    </span>
                  </div>
                  {item.note && (
                    <p className="mt-0.5 text-xs text-slate-400 truncate">
                      {item.note}
                    </p>
                  )}
                </div>

                <time
                  dateTime={item.triggeredAt}
                  className="font-mono tabular-nums text-xs text-slate-400 shrink-0"
                >
                  {new Date(item.triggeredAt).toLocaleString('th-TH', {
                    dateStyle: 'short',
                    timeStyle: 'medium',
                  })}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
