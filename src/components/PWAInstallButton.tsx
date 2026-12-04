import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getAppBasePath } from '../utils/appPath';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleCopyUrl = async () => {
    const targetUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${getAppBasePath()}`
        : '';
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback not needed
    }
  };

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-500 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>ติดตั้งแอปลงมือถือ</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/25 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <Smartphone className="h-4 w-4 shrink-0" />
        <span>{isIOS ? 'ติดตั้งบน iPhone' : isAndroid ? 'ติดตั้งบน Android' : 'ติดตั้งเป็นแอปมือถือ'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3
                id="install-guide-title"
                className="text-base font-semibold text-slate-100"
              >
                {isIOS
                  ? 'วิธีติดตั้งลงหน้าจอ iPhone / iPad'
                  : 'วิธีติดตั้งเป็นแอปบนมือถือ Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="ปิดหน้าต่าง"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <li>
                  1. เปิดลิงก์นี้ด้วยแอป <strong className="text-white">Safari</strong>
                </li>
                <li>
                  2. แตะปุ่ม <strong className="text-white">แชร์ (Share)</strong> ที่แถบด้านล่าง
                </li>
                <li>
                  3. เลือก <strong className="text-white">เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong> แล้วกดเพิ่ม
                </li>
              </ol>
            ) : (
              <div className="space-y-4 text-xs sm:text-sm text-slate-300 leading-relaxed">
                <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 space-y-2">
                  <p className="font-semibold text-emerald-400">
                    วิธีที่ 1: ติดตั้งเป็นแอป Android ผ่าน Chrome ทันที (แนะนำ)
                  </p>
                  <ol className="space-y-1.5 text-xs text-slate-300">
                    <li>1. เปิดลิงก์แอปนี้ในเบราว์เซอร์ <strong>Google Chrome</strong> บนมือถือ Android</li>
                    <li>2. แตะเมนูจุด 3 จุด <strong>⋮</strong> มุมขวาบนของ Chrome</li>
                    <li>3. เลือก <strong>เพิ่มลงในหน้าจอหลัก (Add to home screen)</strong> แล้วกด <strong>ติดตั้ง (Install)</strong></li>
                    <li>4. Chrome จะสร้างแอปลงในเครื่องพร้อมไอคอน SetPulse และเปิดใช้งานเต็มหน้าจอเหมือนแอป Android ทั่วไป</li>
                  </ol>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 space-y-1.5">
                  <p className="font-semibold text-sky-400">
                    วิธีที่ 2: สร้างไฟล์ .APK สำหรับแจกจ่ายติดตั้ง
                  </p>
                  <p className="text-xs text-slate-400">
                    นำลิงก์แอปนี้ไปกรอกที่เว็บไซต์ <strong className="text-slate-200">pwabuilder.com</strong> แล้วเลือก Package for Stores → Android เพื่อดาวน์โหลดไฟล์ <strong>.apk</strong> ได้ทันทีโดยไม่ต้องเขียนโค้ดใหม่
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span>คัดลอกลิงก์แอปแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-sky-400" />
                      <span>คัดลอกลิงก์แอปไปเปิดใน Chrome / PWABuilder</span>
                    </>
                  )}
                </button>
                {typeof window !== 'undefined' &&
                  window.location.hostname.startsWith('ais-dev-') && (
                    <p className="text-[11px] leading-relaxed text-amber-300">
                      หมายเหตุ: ลิงก์ปัจจุบันเป็นลิงก์โหมดแก้ไขชั่วคราว หากปิดหน้า AI Studio ลิงก์จะใช้งานไม่ได้ กรุณากด <strong>Deploy</strong> แล้วเปิดจากลิงก์จริงก่อนคัดลอกส่งต่อ
                    </p>
                  )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      )}
    </>
  );
};
