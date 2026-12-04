import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  Trash2,
} from 'lucide-react';
import {
  DetectedTelegramChat,
  TelegramSettings,
  TelegramTarget,
} from '../types';
import {
  detectTelegramChats,
  getTelegramServerStatus,
  sendTestTelegramMessage,
  TelegramServerStatus,
} from '../services/telegram';
import { appPath } from '../utils/appPath';

interface TelegramSettingsPageProps {
  settings: TelegramSettings;
  onUpdateSettings: (next: TelegramSettings) => void;
  onBackToDashboard: () => void;
  onNotifyToast: (
    title: string,
    description: string,
    variant: 'info' | 'up' | 'down' | 'warning'
  ) => void;
}

function maskToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 12) return '••••••';
  return `${trimmed.slice(0, 6)}••••••${trimmed.slice(-4)}`;
}

export const TelegramSettingsPage: React.FC<TelegramSettingsPageProps> = ({
  settings,
  onUpdateSettings,
  onBackToDashboard,
  onNotifyToast,
}) => {
  const [hasServerToken, setHasServerToken] = useState(false);
  const [useServerToken, setUseServerToken] = useState(false);
  const [serverStatus, setServerStatus] = useState<TelegramServerStatus | null>(null);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [copiedCron, setCopiedCron] = useState(false);

  const [label, setLabel] = useState('มือถือส่วนตัว');
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [showToken, setShowToken] = useState(false);

  const [detectedChats, setDetectedChats] = useState<DetectedTelegramChat[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isTestingNew, setIsTestingNew] = useState(false);
  const [testingTargetId, setTestingTargetId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const cronUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${appPath('api/cron/check')}`
      : appPath('api/cron/check');

  const refreshServerStatus = useCallback(async (manual = false) => {
    if (manual) setIsRefreshingStatus(true);
    try {
      const status = await getTelegramServerStatus();
      setServerStatus(status);
      setHasServerToken(status.hasServerBotToken);
      if (manual) {
        onNotifyToast(
          'อัปเดตสถานะเซิร์ฟเวอร์แล้ว',
          `เฝ้าราคา ${status.watcherAlertsCount} รายการ · Telegram ${status.watcherTargetsCount} ช่องทาง`,
          'info'
        );
      }
    } finally {
      if (manual) setIsRefreshingStatus(false);
    }
  }, [onNotifyToast]);

  useEffect(() => {
    let initializedTokenChoice = false;
    const loadInitial = async () => {
      const status = await getTelegramServerStatus();
      setServerStatus(status);
      setHasServerToken(status.hasServerBotToken);
      if (!initializedTokenChoice && status.hasServerBotToken) {
        setUseServerToken(true);
        initializedTokenChoice = true;
      }
    };
    void loadInitial();

    const timer = window.setInterval(() => {
      void refreshServerStatus(false);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshServerStatus]);

  const handleCopyCronUrl = async () => {
    try {
      await navigator.clipboard.writeText(cronUrl);
      setCopiedCron(true);
      onNotifyToast(
        'คัดลอกลิงก์ปลุกเซิร์ฟเวอร์แล้ว',
        'นำไปวางใน cron-job.org หรือ Cloud Scheduler เพื่อเช็คราคาตลอด 24 ชม.',
        'info'
      );
      setTimeout(() => setCopiedCron(false), 2500);
    } catch {
      onNotifyToast(
        'ไม่สามารถคัดลอกอัตโนมัติได้',
        'กรุณากดค้างเพื่อคัดลอกลิงก์จากช่องข้อความ',
        'warning'
      );
    }
  };

  const handleDetectChat = async () => {
    setFormError(null);
    if (!useServerToken && !botToken.trim()) {
      setFormError('กรุณากรอก Bot Token จาก @BotFather ก่อนดึง Chat ID');
      return;
    }

    setIsDetecting(true);
    try {
      const chats = await detectTelegramChats({
        botToken: botToken.trim(),
        useServerToken,
      });
      setDetectedChats(chats);
      if (chats.length === 0) {
        setFormError(
          'ยังไม่มีข้อความล่าสุดในบอท กรุณาเปิดแอป Telegram แล้วทักข้อความหรือกด Start ที่บอทของคุณก่อน 1 ครั้ง แล้วลองกดดึงใหม่'
        );
      } else {
        setChatId(chats[0].chatId);
        if (!label.trim() || label === 'มือถือส่วนตัว') {
          setLabel(chats[0].name);
        }
        onNotifyToast(
          `พบ ${chats.length} แชทบน Telegram`,
          `เลือก ${chats[0].name} (${chats[0].chatId}) ให้เรียบร้อยแล้ว`,
          'info'
        );
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'ไม่สามารถดึง Chat ID ได้'
      );
    } finally {
      setIsDetecting(false);
    }
  };

  const handleTestDraft = async () => {
    setFormError(null);
    if (!useServerToken && !botToken.trim()) {
      setFormError('กรุณากรอก Bot Token');
      return;
    }
    if (!chatId.trim()) {
      setFormError('กรุณากรอก Chat ID หรือกดปุ่มดึง Chat ID อัตโนมัติ');
      return;
    }

    setIsTestingNew(true);
    try {
      await sendTestTelegramMessage({
        botToken: botToken.trim(),
        useServerToken,
        chatId: chatId.trim(),
        label: label.trim() || 'SetPulse Alert',
      });
      onNotifyToast(
        'ส่งข้อความทดสอบ Telegram สำเร็จ',
        `ส่งไปยัง ${chatId.trim()} เรียบร้อยแล้ว กรุณาตรวจสอบในแอป Telegram`,
        'up'
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'ส่งข้อความทดสอบไม่สำเร็จ'
      );
    } finally {
      setIsTestingNew(false);
    }
  };

  const handleAddTarget = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanLabel = label.trim() || 'Telegram ของฉัน';
    const cleanToken = botToken.trim();
    const cleanChatId = chatId.trim();

    if (!useServerToken && !cleanToken) {
      setFormError('กรุณากรอก Bot Token จาก @BotFather');
      return;
    }
    if (!cleanChatId) {
      setFormError('กรุณากรอก Chat ID (เช่น 123456789)');
      return;
    }

    const newTarget: TelegramTarget = {
      id: `tg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: cleanLabel,
      chatId: cleanChatId,
      botToken: useServerToken ? '' : cleanToken,
      useServerToken,
      enabled: true,
      createdAt: new Date().toISOString(),
    };

    onUpdateSettings({
      ...settings,
      enabled: true,
      targets: [newTarget, ...settings.targets],
    });

    setChatId('');
    setLabel('มือถือส่วนตัว');
    setDetectedChats([]);
    onNotifyToast(
      `เพิ่มช่องทาง Telegram "${cleanLabel}" สำเร็จ`,
      `พร้อมส่งแจ้งเตือนไปยัง Chat ID ${cleanChatId}`,
      'up'
    );
  };

  const handleToggleTarget = (id: string) => {
    onUpdateSettings({
      ...settings,
      targets: settings.targets.map((t) =>
        t.id === id ? { ...t, enabled: !t.enabled } : t
      ),
    });
  };

  const handleDeleteTarget = (id: string) => {
    onUpdateSettings({
      ...settings,
      targets: settings.targets.filter((t) => t.id !== id),
    });
  };

  const handleTestSavedTarget = async (target: TelegramTarget) => {
    setTestingTargetId(target.id);
    try {
      await sendTestTelegramMessage({
        botToken: target.botToken,
        useServerToken: target.useServerToken,
        chatId: target.chatId,
        label: target.label,
      });
      onNotifyToast(
        `ทดสอบส่งเข้า "${target.label}" สำเร็จ`,
        `ส่งข้อความไปยัง Chat ID ${target.chatId} เรียบร้อยแล้ว`,
        'up'
      );
    } catch (err) {
      onNotifyToast(
        'ส่งข้อความ Telegram ไม่สำเร็จ',
        err instanceof Error ? err.message : 'กรุณาตรวจสอบ Token และ Chat ID',
        'warning'
      );
    } finally {
      setTestingTargetId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Back Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="mb-2 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>กลับหน้าติดตามราคาหุ้น</span>
          </button>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            ตั้งค่าแจ้งเตือนผ่าน Telegram
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            เพิ่มบอทและ Chat ID ของคุณเพื่อรับข้อความแจ้งเตือนราคาหุ้นเข้าแอป Telegram ทันทีแม้ขณะล็อกหน้าจอมือถือ
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Add Telegram Form */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-white">
            เพิ่มช่องทาง Telegram
          </h2>

          <form onSubmit={handleAddTarget} className="mt-4 space-y-4" noValidate>
            <div>
              <label
                htmlFor="tg-label"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                ชื่อเรียกช่องทาง (เช่น มือถือส่วนตัว, กลุ่มเทรด)
              </label>
              <input
                id="tg-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="มือถือส่วนตัว"
                maxLength={40}
                className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {hasServerToken && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
                <span className="text-xs text-emerald-200">
                  ใช้ Bot Token หลักที่ตั้งไว้บนเซิร์ฟเวอร์
                </span>
                <button
                  type="button"
                  onClick={() => setUseServerToken((v) => !v)}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                    useServerToken
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {useServerToken ? 'เปิดใช้อยู่' : 'ใส่ Token เอง'}
                </button>
              </div>
            )}

            {!useServerToken && (
              <div>
                <label
                  htmlFor="tg-token"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Telegram Bot Token (จาก @BotFather)
                </label>
                <div className="relative">
                  <input
                    id="tg-token"
                    type={showToken ? 'text' : 'password'}
                    value={botToken}
                    onChange={(e) => {
                      setBotToken(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="เช่น 1234567890:AAHxxx..."
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] pl-3.5 pr-11 py-2.5 font-mono text-xs text-white placeholder:font-sans placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    aria-label={showToken ? 'ซ่อน Token' : 'แสดง Token'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-white"
                  >
                    {showToken ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tg-chat-id"
                  className="block text-xs font-medium text-slate-300"
                >
                  Telegram Chat ID
                </label>
                <button
                  type="button"
                  onClick={() => void handleDetectChat()}
                  disabled={isDetecting}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {isDetecting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Search className="h-3 w-3" />
                  )}
                  <span>ดึง Chat ID อัตโนมัติ</span>
                </button>
              </div>
              <input
                id="tg-chat-id"
                type="text"
                value={chatId}
                onChange={(e) => {
                  setChatId(e.target.value);
                  setFormError(null);
                }}
                placeholder="เช่น 987654321 หรือ -1001234567890"
                autoComplete="off"
                className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />

              {detectedChats.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-[11px] text-slate-400">
                    เลือกแชทที่ตรวจพบจากบอท:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {detectedChats.map((c) => (
                      <button
                        key={c.chatId}
                        type="button"
                        onClick={() => {
                          setChatId(c.chatId);
                          setLabel(c.name);
                          setFormError(null);
                        }}
                        className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                          chatId === c.chatId
                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {c.name} ({c.chatId})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {formError && (
              <p role="alert" className="text-xs leading-relaxed text-rose-400">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleTestDraft()}
                disabled={isTestingNew}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50"
              >
                {isTestingNew ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 text-sky-400" />
                )}
                <span>ทดสอบส่งข้อความ</span>
              </button>

              <button
                type="submit"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <Plus className="h-4 w-4" />
                <span>บันทึก Telegram</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right: Saved Targets + Preferences + Setup Guide */}
        <div className="lg:col-span-7 space-y-6">
          {/* Saved Targets */}
          <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-white">
                  รายการ Telegram ที่เชื่อมต่อไว้
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {settings.targets.length} ช่องทาง · เปิดใช้งาน{' '}
                  {settings.targets.filter((t) => t.enabled).length} ช่องทาง
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    enabled: !settings.enabled,
                  })
                }
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  settings.enabled
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {settings.enabled ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>แจ้งเตือน Telegram: เปิด</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="h-4 w-4" />
                    <span>แจ้งเตือน Telegram: ปิด</span>
                  </>
                )}
              </button>
            </div>

            {settings.targets.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] px-5 py-8 text-center">
                <p className="text-sm font-medium text-slate-300">
                  ยังไม่มีช่องทาง Telegram ที่บันทึกไว้
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  กรอก Bot Token และ Chat ID ด้านซ้ายเพื่อเริ่มรับแจ้งเตือนราคาหุ้นผ่าน Telegram
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {settings.targets.map((target) => (
                  <div
                    key={target.id}
                    className="rounded-xl border border-slate-800 bg-[#0B0F17] p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {target.label}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            target.enabled
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {target.enabled ? 'เปิดรับแจ้งเตือน' : 'ปิดชั่วคราว'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-slate-400">
                        <span>Chat ID: {target.chatId}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Token:{' '}
                          {target.useServerToken
                            ? 'Server Env'
                            : maskToken(target.botToken)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTestSavedTarget(target)}
                        disabled={testingTargetId === target.id}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                      >
                        {testingTargetId === target.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>ทดสอบ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleTarget(target.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                      >
                        {target.enabled ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                            <span>ปิด</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-400" />
                            <span>เปิด</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteTarget(target.id)}
                        aria-label={`ลบช่องทาง ${target.label}`}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 px-2.5 py-1.5 text-rose-400 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Repeat Telegram Notification Setting */}
            <div className="border-t border-slate-800 pt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  ส่งข้อความซ้ำทาง Telegram ทุก 30 วินาทีจนกว่าจะปิดการแจ้งเตือน
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  หากเปิดใช้งาน ระบบจะย้ำเตือนเข้า Telegram ต่อเนื่องขณะรายการยังอยู่ในสถานะกำลังแจ้งเตือน
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    repeatWhileRinging: !settings.repeatWhileRinging,
                  })
                }
                className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  settings.repeatWhileRinging
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                {settings.repeatWhileRinging ? 'ส่งซ้ำทุก 30 วิ: เปิด' : 'ส่งครั้งเดียวเมื่อชนเป้า'}
              </button>
            </div>
          </section>

          {/* 24/7 Background Server Monitor Card */}
          <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-emerald-400 shrink-0" />
                  <h2 className="text-base font-semibold tracking-tight text-white">
                    ระบบเฝ้าราคาเบื้องหลัง 24 ชม. (แม้ปิดหน้าเว็บ)
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  เซิร์ฟเวอร์บันทึกข้อมูลแบบเข้ารหัสและเช็คราคาหุ้นให้ทุก 5 วินาที พร้อมส่งเข้า Telegram ทันทีแม้คุณไม่ได้เปิดหน้าเว็บไว้
                </p>
              </div>

              <button
                type="button"
                onClick={() => void refreshServerStatus(true)}
                disabled={isRefreshingStatus}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshingStatus ? 'animate-spin' : ''}`}
                />
                <span>รีเฟรชสถานะ</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5">
                <div className="text-[11px] text-slate-400">สถานะบนเซิร์ฟเวอร์</div>
                <div
                  className={`mt-1 text-xs font-semibold ${
                    serverStatus?.watcherEnabled &&
                    (serverStatus?.watcherAlertsCount ?? 0) > 0 &&
                    (serverStatus?.watcherTargetsCount ?? 0) > 0
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }`}
                >
                  {!serverStatus
                    ? 'กำลังตรวจสอบ...'
                    : !serverStatus.watcherEnabled
                    ? 'ปิดแจ้งเตือนอยู่'
                    : serverStatus.watcherTargetsCount === 0
                    ? 'รอเพิ่มช่องทาง Telegram'
                    : serverStatus.watcherAlertsCount === 0
                    ? 'ไม่มีหุ้นที่รอเตือน'
                    : 'กำลังเฝ้าราคาเบื้องหลัง'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5">
                <div className="text-[11px] text-slate-400">ซิงค์บนเซิร์ฟเวอร์</div>
                <div className="mt-1 font-mono tabular-nums text-xs font-semibold text-white">
                  {serverStatus ? `${serverStatus.watcherAlertsCount} หุ้น` : '—'}
                  {serverStatus && serverStatus.watcherRingingCount > 0
                    ? ` · ${serverStatus.watcherRingingCount} เตือนซ้ำ`
                    : ''}
                </div>
              </div>

              <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5">
                <div className="text-[11px] text-slate-400">เซิร์ฟเวอร์เช็คล่าสุด</div>
                <div className="mt-1 font-mono tabular-nums text-xs font-semibold text-slate-200">
                  {serverStatus?.lastServerWatcherCheckAt
                    ? new Date(serverStatus.lastServerWatcherCheckAt).toLocaleTimeString(
                        'th-TH',
                        {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        }
                      )
                    : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-slate-200">
                ลิงก์ปลุกเซิร์ฟเวอร์อัตโนมัติ (แนะนำเมื่อไม่เปิดหน้าเว็บไว้นานเกิน 15 นาที)
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                เซิร์ฟเวอร์คลาวด์บางระบบจะพักการทำงานอัตโนมัติหากไม่มีผู้เข้าเว็บติดต่อกันนานเกิน 15 นาที ให้นำลิงก์ด้านล่างไปตั้งในบริการฟรีอย่าง{' '}
                <strong className="text-slate-200">cron-job.org</strong> หรือ{' '}
                <strong className="text-slate-200">Cloud Scheduler</strong> ให้เรียกทุก 1 นาที เพื่อให้ระบบตรวจราคาและส่งเข้า Telegram ตลอด 24 ชม.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  readOnly
                  value={cronUrl}
                  aria-label="ลิงก์ปลุกเซิร์ฟเวอร์อัตโนมัติ"
                  onClick={(e) => e.currentTarget.select()}
                  className="flex-1 min-h-[40px] rounded-lg border border-slate-700/80 bg-[#111827] px-3 py-1.5 font-mono text-xs text-sky-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyCronUrl()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 shrink-0"
                >
                  {copiedCron ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>คัดลอกลิงก์</span>
                    </>
                  )}
                </button>
              </div>
              {typeof window !== 'undefined' &&
                window.location.hostname.startsWith('ais-dev-') && (
                  <p className="text-[11px] leading-relaxed text-amber-300">
                    หมายเหตุ: ลิงก์นี้ยังเป็นลิงก์โหมดแก้ไขชั่วคราว (<span className="font-mono">ais-dev-...</span>) ซึ่งจะหยุดทำงานเมื่อปิดหน้า AI Studio — กรุณากด <strong>Deploy</strong> แล้วคัดลอกลิงก์ <span className="font-mono">/api/cron/check</span> จากลิงก์ที่ Deploy แล้วไปตั้งใน cron-job.org
                  </p>
                )}
            </div>
          </section>

          {/* 3-Step Setup Guide */}
          <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-semibold tracking-tight text-white">
              วิธีสร้าง Telegram Bot และหา Chat ID ใน 1 นาที
            </h2>
            <ol className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <li>
                <strong className="text-white">1. สร้างบอท:</strong> เปิดแอป Telegram แล้วค้นหา{' '}
                <span className="font-mono text-sky-300">@BotFather</span> พิมพ์คำสั่ง{' '}
                <span className="font-mono text-emerald-300">/newbot</span> ตั้งชื่อบอท แล้วคัดลอก{' '}
                <strong className="text-white">HTTP API Token</strong> มาวางในช่องด้านซ้าย
              </li>
              <li>
                <strong className="text-white">2. เปิดใช้งานแชท:</strong> กดลิงก์บอทที่เพิ่งสร้าง แล้วกด{' '}
                <strong className="text-white">Start</strong> หรือพิมพ์ทักทาย <span className="font-mono text-slate-200">hi</span> 1 ครั้ง (หรือดึงบอทเข้ากลุ่มที่ต้องการแจ้งเตือน)
              </li>
              <li>
                <strong className="text-white">3. ดึง Chat ID อัตโนมัติ:</strong> กดปุ่ม{' '}
                <strong className="text-sky-300">ดึง Chat ID อัตโนมัติ</strong> แล้วกด{' '}
                <strong className="text-white">ทดสอบส่งข้อความ</strong> และ{' '}
                <strong className="text-emerald-300">บันทึก Telegram</strong> ได้ทันที
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
};
