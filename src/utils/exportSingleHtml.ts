/**
 * สร้างและดาวน์โหลดไฟล์ Single-File HTML (HTML5 + Tailwind CSS CDN + Vanilla ES6+)
 * ที่พร้อมเปิดใช้งานในเบราว์เซอร์ได้ทันทีโดยไม่ต้องใช้ Build Tools
 */
export function downloadStandaloneHtml(): void {
  const htmlContent = `<!DOCTYPE html>
<html lang="th" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0B0F17" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="SetPulse" />
  <title>SetPulse Stock Alert — แจ้งเตือนราคาหุ้นเรียลไทม์</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    body { font-family: 'Noto Sans Thai', system-ui, sans-serif; background: #0B0F17; color: #F1F5F9; }
    .mono { font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; }
  </style>
</head>
<body class="min-h-screen bg-[#0B0F17] text-slate-100 pb-12">
  <header class="sticky top-0 z-30 border-b border-slate-800 bg-[#0B0F17]/90 backdrop-blur-md">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div class="flex items-center gap-2.5">
        <span class="text-lg font-bold tracking-tight text-white">SetPulse Alert</span>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button id="btn-notify" class="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition">
          เปิดสิทธิ์การแจ้งเตือน
        </button>
        <button id="btn-test" class="min-h-[44px] rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition">
          ทดสอบเสียงและแจ้งเตือน
        </button>
      </div>
    </div>
  </header>

  <main class="mx-auto max-w-6xl px-4 pt-6 space-y-6">
    <div id="alarm-banner" class="hidden rounded-2xl border border-amber-500/70 bg-[#231710] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <div id="alarm-title" class="text-sm font-bold text-amber-300">กำลังแจ้งเตือนราคาหุ้นซ้ำ</div>
        <div id="alarm-desc" class="text-xs text-amber-100/90 mt-0.5"></div>
      </div>
      <button onclick="dismissAllRinging()" class="min-h-[44px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 shrink-0">ปิดการแจ้งเตือนทั้งหมด</button>
    </div>
    <div id="toast-area" class="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-50 space-y-2 pointer-events-none"></div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <!-- Add Alert Form -->
      <section class="lg:col-span-4 rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-4">
        <h2 class="text-base font-semibold text-white">ตั้งการแจ้งเตือนราคาหุ้น</h2>
        <form id="alert-form" class="space-y-3.5">
          <div>
            <label for="symbol" class="block text-xs font-medium text-slate-300 mb-1.5">ชื่อหุ้น / ETF (Symbol)</label>
            <input id="symbol" type="text" required placeholder="เช่น PTT, DELTA, TDEX" class="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-semibold uppercase text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none" />
          </div>
          <div>
            <label for="condition" class="block text-xs font-medium text-slate-300 mb-1.5">เงื่อนไขแจ้งเตือน</label>
            <select id="condition" class="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-sky-500 focus:outline-none">
              <option value=">=">ราคาสูงกว่าหรือเท่ากับ (&gt;=)</option>
              <option value="<=">ราคาต่ำกว่าหรือเท่ากับ (&lt;=)</option>
            </select>
          </div>
          <div>
            <label for="target" class="block text-xs font-medium text-slate-300 mb-1.5">ราคาเป้าหมาย (บาท)</label>
            <input id="target" type="number" step="0.01" min="0.01" required placeholder="0.00" class="mono w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none" />
          </div>
          <div>
            <label for="note" class="block text-xs font-medium text-slate-300 mb-1.5">หมายเหตุ (ไม่บังคับ)</label>
            <input id="note" type="text" placeholder="เช่น แนวรับสำคัญ, จุดขายทำกำไร" class="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none" />
          </div>
          <button type="submit" class="w-full min-h-[46px] rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition">
            บันทึกการแจ้งเตือน
          </button>
        </form>

        <div class="border-t border-slate-800 pt-4 flex items-center justify-between gap-3">
          <div class="text-xs text-slate-400">
            <div>ฟีดราคาจำลองทุก 3 วินาที</div>
            <div id="feed-time" class="mono text-slate-300 mt-0.5">รอการอัปเดต...</div>
          </div>
          <button id="btn-toggle-feed" type="button" class="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700">
            หยุดชั่วคราว
          </button>
        </div>
      </section>

      <!-- Active Alerts & History -->
      <div class="lg:col-span-8 space-y-6">
        <section class="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div class="flex items-center justify-between gap-3 mb-4">
            <h2 class="text-base font-semibold text-white">รายการแจ้งเตือนที่ตั้งไว้</h2>
            <span id="active-count" class="mono text-xs text-slate-400">0 รายการ</span>
          </div>
          <div id="alerts-list" class="space-y-3"></div>
        </section>

        <section class="rounded-2xl border border-slate-800 bg-[#111827] p-5">
          <div class="flex items-center justify-between gap-3 mb-4">
            <h2 class="text-base font-semibold text-white">ประวัติการแจ้งเตือน</h2>
            <button id="btn-clear-history" type="button" class="min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition">
              ล้างประวัติ
            </button>
          </div>
          <div id="history-list" class="space-y-2.5"></div>
        </section>
      </div>
    </div>

    <aside class="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs leading-relaxed text-amber-200/90">
      <strong class="text-amber-300">คำแนะนำการใช้งานบน Chrome มือถือ:</strong>
      เบราว์เซอร์บนสมาร์ทโฟนจะหยุดการทำงานของ JavaScript เมื่อล็อกหน้าจอหรือพับแอป หากต้องการเฝ้าราคาแบบเรียลไทม์ผ่านหน้าเว็บนี้ควรเปิดหน้าจอค้างไว้ หรือต่อยอดเชื่อมต่อระบบหลังบ้าน (Backend) ร่วมกับ LINE Messaging API / Web Push Server เพื่อแจ้งเตือนได้แม้ขณะปิดหน้าจอ
    </aside>
  </main>

  <script>
    const STORAGE_ALERTS = 'setpulse_html_alerts_v1';
    const STORAGE_HISTORY = 'setpulse_html_history_v1';
    const STORAGE_PRICES = 'setpulse_html_prices_v1';

    const SEED_PRICES = { PTT: 33.50, DELTA: 112.00, TDEX: 8.75, BSET100: 10.40, AOT: 61.25, KBANK: 148.50 };
    let alerts = JSON.parse(localStorage.getItem(STORAGE_ALERTS) || '[]');
    let history = JSON.parse(localStorage.getItem(STORAGE_HISTORY) || '[]');
    let prices = JSON.parse(localStorage.getItem(STORAGE_PRICES) || '{}');
    let feedRunning = true;
    let audioCtx = null;

    if (alerts.length === 0) {
      alerts = [
        { id: crypto.randomUUID(), symbol: 'PTT', condition: '>=', targetPrice: 34.00, note: 'แนวต้านระยะสั้น', status: 'active', createdAt: new Date().toISOString() },
        { id: crypto.randomUUID(), symbol: 'DELTA', condition: '<=', targetPrice: 110.00, note: 'แนวรับสำคัญ', status: 'active', createdAt: new Date().toISOString() }
      ];
      saveState();
    }

    function saveState() {
      localStorage.setItem(STORAGE_ALERTS, JSON.stringify(alerts));
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(history));
      localStorage.setItem(STORAGE_PRICES, JSON.stringify(prices));
    }

    function playChime(type = 'test') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const tone = (freq, offset, dur) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.02);
      };
      if (type === 'up') { tone(523.25, 0, 0.16); tone(659.25, 0.12, 0.18); tone(783.99, 0.24, 0.32); }
      else if (type === 'down') { tone(440, 0, 0.2); tone(329.63, 0.18, 0.34); }
      else { tone(587.33, 0, 0.15); tone(880, 0.14, 0.3); }
    }

    function showToast(title, body, tone = 'info') {
      const area = document.getElementById('toast-area');
      const el = document.createElement('div');
      const border = tone === 'up' ? 'border-emerald-500/60' : tone === 'down' ? 'border-rose-500/60' : 'border-sky-500/60';
      el.className = 'pointer-events-auto rounded-2xl border ' + border + ' bg-[#111827] p-4 shadow-2xl transition-all';
      el.innerHTML = '<div class="text-sm font-semibold text-white">' + title + '</div><div class="mt-1 text-xs text-slate-300">' + body + '</div>';
      area.appendChild(el);
      setTimeout(() => el.remove(), 5000);
    }

    /**
     * โมดูลดึงราคาหุ้น fetchStockPrice(symbol)
     * เปลี่ยนจุดนี้เพื่อเชื่อมต่อกับ Yahoo Finance หรือ Settrade Open API ในอนาคต
     */
    async function fetchStockPrice(symbol) {
      const sym = symbol.toUpperCase();
      const prev = prices[sym] ?? SEED_PRICES[sym] ?? 50.00;
      const step = (Math.random() * 2 - 1) * 0.012;
      const next = Math.max(0.5, Number((prev * (1 + step)).toFixed(2)));
      return next;
    }

    function updateNotifyButton() {
      const btn = document.getElementById('btn-notify');
      if (!('Notification' in window)) {
        btn.textContent = 'เบราว์เซอร์ไม่รองรับการแจ้งเตือน';
        return;
      }
      if (Notification.permission === 'granted') {
        btn.textContent = 'อนุญาตแจ้งเตือนแล้ว';
        btn.className = 'min-h-[44px] rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-300';
      } else if (Notification.permission === 'denied') {
        btn.textContent = 'แจ้งเตือนถูกบล็อก';
        btn.className = 'min-h-[44px] rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-300';
      } else {
        btn.textContent = 'เปิดสิทธิ์การแจ้งเตือน';
      }
    }

    function evaluateAlerts(symbol, currentPrice) {
      let changed = false;
      alerts.forEach(alert => {
        if (alert.symbol !== symbol || alert.status !== 'active') return;
        const hit = (alert.condition === '>=' && currentPrice >= alert.targetPrice) ||
                    (alert.condition === '<=' && currentPrice <= alert.targetPrice);
        if (hit) {
          alert.status = 'ringing';
          changed = true;
          const nowIso = new Date().toISOString();
          history.unshift({
            id: crypto.randomUUID(),
            symbol: alert.symbol,
            condition: alert.condition,
            targetPrice: alert.targetPrice,
            triggeredPrice: currentPrice,
            note: alert.note,
            triggeredAt: nowIso
          });
          const title = alert.symbol + ' แตะเป้าหมาย ' + currentPrice.toFixed(2) + ' บาท';
          const body = 'เงื่อนไข ' + alert.condition + ' ' + alert.targetPrice.toFixed(2) + (alert.note ? ' · ' + alert.note : '') + ' (แจ้งเตือนซ้ำจนกว่าจะปิด)';
          playChime(alert.condition === '>=' ? 'up' : 'down');
          showToast(title, body, alert.condition === '>=' ? 'up' : 'down');
          if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(title, { body, tag: 'alert-' + alert.id, requireInteraction: true, renotify: true });
          }
        }
      });
      if (changed) saveState();
    }

    async function tickPrices() {
      if (!feedRunning) return;
      const symbols = [...new Set(alerts.map(a => a.symbol))];
      for (const sym of symbols) {
        const nextPrice = await fetchStockPrice(sym);
        prices[sym] = nextPrice;
        evaluateAlerts(sym, nextPrice);
      }
      saveState();
      document.getElementById('feed-time').textContent = 'อัปเดตล่าสุด ' + new Date().toLocaleTimeString('th-TH');
      render();
    }

    function render() {
      const list = document.getElementById('alerts-list');
      const hList = document.getElementById('history-list');
      const banner = document.getElementById('alarm-banner');
      const ringing = alerts.filter(a => a.status === 'ringing');
      if (ringing.length > 0) {
        banner.classList.remove('hidden');
        document.getElementById('alarm-title').textContent = 'กำลังแจ้งเตือนราคาหุ้นซ้ำ (' + ringing.length + ' รายการ)';
        document.getElementById('alarm-desc').textContent = ringing.map(a => a.symbol + ' เป้า ' + a.condition + ' ' + a.targetPrice.toFixed(2)).join(' · ');
        document.title = '[แจ้งเตือน!] ' + ringing.map(a => a.symbol).join(', ') + ' — SetPulse';
      } else {
        banner.classList.add('hidden');
        document.title = 'SetPulse Stock Alert — แจ้งเตือนราคาหุ้นเรียลไทม์';
      }
      document.getElementById('active-count').textContent = alerts.length + ' รายการ';

      if (alerts.length === 0) {
        list.innerHTML = '<div class="py-8 text-center text-sm text-slate-400">ยังไม่มีรายการแจ้งเตือน</div>';
      } else {
        list.innerHTML = alerts.map(a => {
          const cur = prices[a.symbol] ?? SEED_PRICES[a.symbol] ?? 50.00;
          const diffPct = ((cur - a.targetPrice) / a.targetPrice) * 100;
          const statusLabel = a.status === 'active' ? 'กำลังเฝ้าระวัง' : a.status === 'ringing' ? 'กำลังแจ้งเตือนซ้ำ' : a.status === 'triggered' ? 'ปิดแล้ว' : 'หยุดชั่วคราว';
          const statusColor = a.status === 'active' ? 'text-emerald-400' : a.status === 'ringing' ? 'text-amber-300 font-semibold' : a.status === 'triggered' ? 'text-rose-400' : 'text-slate-400';
          const actionBtn = a.status === 'ringing'
            ? \`<button onclick="dismissRinging('\${a.id}')" class="min-h-[40px] rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 ml-auto">ปิดการแจ้งเตือน</button>\`
            : \`<button onclick="toggleAlert('\${a.id}')" class="min-h-[40px] rounded-lg bg-slate-800 px-3 text-xs font-medium text-sky-300 hover:bg-slate-700 ml-auto">\${a.status === 'active' ? 'ปิดชั่วคราว' : 'เปิดใช้งาน'}</button>\`;
          return \`
            <div class="rounded-xl border \${a.status === 'ringing' ? 'border-amber-500/80 bg-[#1B1612]' : 'border-slate-800 bg-slate-900/60'} p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="text-base font-bold text-white">\${a.symbol}</span>
                    <span class="text-xs \${statusColor}">· \${statusLabel}</span>
                  </div>
                  <div class="mt-0.5 text-xs text-slate-400">เป้า \${a.condition} <span class="mono text-slate-200">\${a.targetPrice.toFixed(2)}</span>\${a.note ? ' · ' + a.note : ''}</div>
                </div>
                <div class="text-right">
                  <div class="mono text-lg font-bold text-white">\${cur.toFixed(2)}</div>
                  <div class="mono text-xs \${diffPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}">\${diffPct >= 0 ? '+' : ''}\${diffPct.toFixed(2)}% จากเป้า</div>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                <input type="number" step="0.01" value="\${cur.toFixed(2)}" data-manual-input="\${a.id}" class="mono w-28 min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-white" />
                <button onclick="manualTest('\${a.id}', '\${a.symbol}')" class="min-h-[40px] rounded-lg bg-slate-800 px-3 text-xs font-medium text-slate-200 hover:bg-slate-700">ทดสอบราคานี้</button>
                \${actionBtn}
                <button onclick="deleteAlert('\${a.id}')" class="min-h-[40px] rounded-lg bg-rose-500/10 px-3 text-xs font-medium text-rose-400 hover:bg-rose-500/20">ลบ</button>
              </div>
            </div>
          \`;
        }).join('');
      }

      if (history.length === 0) {
        hList.innerHTML = '<div class="py-6 text-center text-sm text-slate-400">ยังไม่มีประวัติการแจ้งเตือน</div>';
      } else {
        hList.innerHTML = history.map(h => \`
          <div class="flex items-center justify-between gap-3 border-b border-slate-800/80 pb-2.5 text-xs">
            <div>
              <span class="font-bold text-white">\${h.symbol}</span>
              <span class="text-slate-400"> · แตะราคา </span>
              <span class="mono font-semibold text-emerald-400">\${h.triggeredPrice.toFixed(2)}</span>
              <span class="text-slate-400"> (เป้า \${h.condition} \${h.targetPrice.toFixed(2)})</span>
            </div>
            <div class="mono text-slate-400 shrink-0">\${new Date(h.triggeredAt).toLocaleString('th-TH')}</div>
          </div>
        \`).join('');
      }
    }

    window.manualTest = function(id, symbol) {
      const input = document.querySelector('[data-manual-input="' + id + '"]');
      const val = parseFloat(input.value);
      if (isNaN(val) || val <= 0) return;
      prices[symbol] = Number(val.toFixed(2));
      evaluateAlerts(symbol, prices[symbol]);
      saveState();
      render();
    };

    window.toggleAlert = function(id) {
      const item = alerts.find(a => a.id === id);
      if (!item) return;
      item.status = item.status === 'active' ? 'paused' : 'active';
      saveState();
      render();
    };

    window.dismissRinging = function(id) {
      const item = alerts.find(a => a.id === id);
      if (item && item.status === 'ringing') {
        item.status = 'triggered';
        saveState();
        render();
      }
    };

    window.dismissAllRinging = function() {
      alerts.forEach(a => { if (a.status === 'ringing') a.status = 'triggered'; });
      saveState();
      render();
    };

    window.deleteAlert = function(id) {
      alerts = alerts.filter(a => a.id !== id);
      saveState();
      render();
    };

    document.getElementById('alert-form').addEventListener('submit', e => {
      e.preventDefault();
      const symbol = document.getElementById('symbol').value.trim().toUpperCase();
      const condition = document.getElementById('condition').value;
      const targetPrice = parseFloat(document.getElementById('target').value);
      const note = document.getElementById('note').value.trim();
      if (!symbol || isNaN(targetPrice)) return;
      if (prices[symbol] === undefined) prices[symbol] = SEED_PRICES[symbol] ?? targetPrice;
      alerts.unshift({ id: crypto.randomUUID(), symbol, condition, targetPrice: Number(targetPrice.toFixed(2)), note, status: 'active', createdAt: new Date().toISOString() });
      saveState();
      e.target.reset();
      render();
    });

    document.getElementById('btn-notify').addEventListener('click', async () => {
      if ('Notification' in window) {
        await Notification.requestPermission();
        updateNotifyButton();
      }
    });

    document.getElementById('btn-test').addEventListener('click', () => {
      playChime('test');
      showToast('ทดสอบระบบแจ้งเตือนสำเร็จ', 'เสียงเตือนและการแจ้งเตือนพร้อมทำงานแล้ว', 'info');
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('SetPulse Stock Alert (ทดสอบ)', { body: 'ระบบเสียงและ Push Notification พร้อมใช้งาน' });
      }
    });

    document.getElementById('btn-toggle-feed').addEventListener('click', e => {
      feedRunning = !feedRunning;
      e.target.textContent = feedRunning ? 'หยุดชั่วคราว' : 'เริ่มจำลองราคา';
    });

    document.getElementById('btn-clear-history').addEventListener('click', () => {
      history = [];
      saveState();
      render();
    });

    updateNotifyButton();
    render();
    setInterval(tickPrices, 3000);
    setInterval(() => {
      const ringing = alerts.filter(a => a.status === 'ringing');
      if (ringing.length === 0) return;
      playChime(ringing[0].condition === '>=' ? 'up' : 'down');
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }, 2500);
  </script>
</body>
</html>`;

  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'stock-price-alert.html';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
