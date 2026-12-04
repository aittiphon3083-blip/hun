import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Unplug,
  UploadCloud,
} from 'lucide-react';
import {
  connectSqlServer,
  disconnectSqlServer,
  getSqlServerStatus,
  importLocalStateToSqlServer,
  SqlServerLoadedState,
  SqlServerStatus,
  testSqlServerConnection,
} from '../services/sqlserver';
import {
  AlertHistoryItem,
  StockAlert,
  TelegramSettings,
} from '../types';

interface SqlServerSettingsPageProps {
  sqlStatus: SqlServerStatus;
  onStatusChange: (status: SqlServerStatus) => void;
  onApplySqlState: (state: SqlServerLoadedState) => void;
  onPullFromSqlServer: () => Promise<void>;
  currentAlerts: StockAlert[];
  currentHistory: AlertHistoryItem[];
  currentTelegramSettings: TelegramSettings;
  currentPriceMode: 'live' | 'simulated';
  onBackToDashboard: () => void;
  onNotifyToast: (
    title: string,
    description: string,
    variant: 'info' | 'up' | 'down' | 'warning'
  ) => void;
}

export const SqlServerSettingsPage: React.FC<SqlServerSettingsPageProps> = ({
  sqlStatus,
  onStatusChange,
  onApplySqlState,
  onPullFromSqlServer,
  currentAlerts,
  currentHistory,
  currentTelegramSettings,
  currentPriceMode,
  onBackToDashboard,
  onNotifyToast,
}) => {
  const [host, setHost] = useState(sqlStatus.host || '');
  const [port, setPort] = useState(String(sqlStatus.port || 1433));
  const [database, setDatabase] = useState(sqlStatus.database || '');
  const [user, setUser] = useState(sqlStatus.user || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [encrypt, setEncrypt] = useState(sqlStatus.encrypt);
  const [trustServerCertificate, setTrustServerCertificate] = useState(
    sqlStatus.trustServerCertificate
  );
  const [schemaScript, setSchemaScript] = useState(sqlStatus.schemaScript || '');

  const [isTesting, setIsTesting] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isPulling, setIsPulling] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [testResultText, setTestResultText] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    void getSqlServerStatus().then((fresh) => {
      onStatusChange(fresh);
      if (fresh.host && !host) setHost(fresh.host);
      if (fresh.port) setPort(String(fresh.port));
      if (fresh.database && !database) setDatabase(fresh.database);
      if (fresh.user && !user) setUser(fresh.user);
      setEncrypt(fresh.encrypt);
      setTrustServerCertificate(fresh.trustServerCertificate);
      if (fresh.schemaScript) setSchemaScript(fresh.schemaScript);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buildPayload = () => ({
    host: host.trim(),
    port: Number(port) || 1433,
    database: database.trim(),
    user: user.trim(),
    password,
    encrypt,
    trustServerCertificate,
  });

  const handleTest = async () => {
    setFormError(null);
    setTestResultText(null);
    const payload = buildPayload();
    if (!payload.host || !payload.database || !payload.user) {
      setFormError('กรุณากรอก Host, ชื่อ Database และ Username ให้ครบถ้วน');
      return;
    }
    if (!payload.password && !sqlStatus.hasPassword) {
      setFormError('กรุณากรอกรหัสผ่าน SQL Server');
      return;
    }

    setIsTesting(true);
    try {
      const res = await testSqlServerConnection(payload);
      const tableText = res.tablesReady
        ? 'พบตารางข้อมูลของ SetPulse พร้อมใช้งาน'
        : 'พร้อมสร้างตารางอัตโนมัติเมื่อกดเชื่อมต่อ';
      setTestResultText(`เชื่อมต่อสำเร็จ (${res.serverVersion || 'SQL Server'}) · ${tableText}`);
      onNotifyToast(
        'ทดสอบเชื่อมต่อ SQL Server สำเร็จ',
        `${payload.host}/${payload.database} ตอบสนองปกติ`,
        'up'
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'เชื่อมต่อ SQL Server ไม่สำเร็จ');
    } finally {
      setIsTesting(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTestResultText(null);

    const payload = buildPayload();
    if (!payload.host || !payload.database || !payload.user) {
      setFormError('กรุณากรอก Host, ชื่อ Database และ Username ให้ครบถ้วน');
      return;
    }
    if (!payload.password && !sqlStatus.hasPassword) {
      setFormError('กรุณากรอกรหัสผ่าน SQL Server');
      return;
    }

    setIsConnecting(true);
    try {
      const { status, state } = await connectSqlServer(payload);
      onStatusChange({ ...status, schemaScript });
      setPassword('');

      if (state) {
        onApplySqlState(state);
        onNotifyToast(
          'เชื่อมต่อ SQL Server สำเร็จ',
          `ดึงเงื่อนไขราคาหุ้น ${state.alerts.length} รายการจาก ${status.database} แล้ว`,
          'up'
        );
      } else {
        onNotifyToast(
          'เชื่อมต่อ SQL Server สำเร็จ',
          `สร้างตารางบน ${status.database} เรียบร้อยแล้ว`,
          'up'
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'เชื่อมต่อ SQL Server ไม่สำเร็จ');
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePullNow = async () => {
    setIsPulling(true);
    try {
      await onPullFromSqlServer();
      onNotifyToast(
        'ดึงข้อมูลจาก SQL Server แล้ว',
        'อัปเดตเงื่อนไขราคาหุ้น ประวัติ และการตั้งค่าล่าสุดเรียบร้อย',
        'info'
      );
    } catch {
      onNotifyToast(
        'ดึงข้อมูลไม่สำเร็จ',
        'ไม่สามารถอ่านข้อมูลจาก SQL Server ได้ในขณะนี้',
        'warning'
      );
    } finally {
      setIsPulling(false);
    }
  };

  const handleImportCurrentToSql = async () => {
    setIsImporting(true);
    try {
      const { status, state } = await importLocalStateToSqlServer({
        alerts: currentAlerts,
        history: currentHistory,
        telegramSettings: currentTelegramSettings,
        priceMode: currentPriceMode,
      });
      onStatusChange({ ...status, schemaScript });
      if (state) {
        onApplySqlState(state);
      }
      onNotifyToast(
        'อัปโหลดข้อมูลขึ้น SQL Server สำเร็จ',
        `บันทึก ${currentAlerts.length} เงื่อนไขหุ้นและตั้งค่า Telegram ลงฐานข้อมูลแล้ว`,
        'up'
      );
    } catch (err) {
      onNotifyToast(
        'อัปโหลดไม่สำเร็จ',
        err instanceof Error ? err.message : 'กรุณาตรวจสอบการเชื่อมต่อ SQL Server',
        'warning'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    try {
      const next = await disconnectSqlServer();
      onStatusChange({ ...next, schemaScript });
      setTestResultText(null);
      onNotifyToast(
        'ยกเลิกการเชื่อมต่อ SQL Server แล้ว',
        'แอปกลับไปใช้ข้อมูลบนเครื่องชั่วคราว',
        'info'
      );
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleCopySql = async () => {
    if (!schemaScript) return;
    try {
      await navigator.clipboard.writeText(schemaScript);
      setCopiedSql(true);
      onNotifyToast('คัดลอกสคริปต์ SQL แล้ว', 'นำไปวางรันใน SSMS ได้ทันที', 'info');
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      onNotifyToast('ไม่สามารถคัดลอกได้', 'กรุณาคัดลอกข้อความจากช่องด้านล่าง', 'warning');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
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
            เชื่อมต่อ Microsoft SQL Server ของคุณ
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            เก็บเงื่อนไขราคาหุ้น ประวัติการแจ้งเตือน และช่องทาง Telegram ไว้ใน SQL Server ของคุณเอง เปิดจากลิงก์ไหนก็ดึงข้อมูลชุดเดียวกันทันที
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Connection Form */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold tracking-tight text-white">
              ข้อมูลเชื่อมต่อ SQL Server
            </h2>
            {sqlStatus.source === 'env' && (
              <span className="text-[11px] font-medium text-emerald-400">
                ตั้งค่าผ่าน Secrets แล้ว
              </span>
            )}
          </div>

          <form onSubmit={handleConnect} className="mt-4 space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="sql-host"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Server Host / Public IP
                </label>
                <input
                  id="sql-host"
                  type="text"
                  value={host}
                  onChange={(e) => {
                    setHost(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={
                    sqlStatus.allowLocalHost
                      ? 'เช่น localhost, .\\SQLEXPRESS หรือ 192.168.1.10'
                      : 'เช่น sql.domain.com หรือ 203.x.x.x'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 font-mono text-xs text-white placeholder:font-sans placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="sql-port"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Port
                </label>
                <input
                  id="sql-port"
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => {
                    setPort(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 font-mono tabular-nums text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sql-db"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                ชื่อ Database
              </label>
              <input
                id="sql-db"
                type="text"
                value={database}
                onChange={(e) => {
                  setDatabase(e.target.value);
                  setFormError(null);
                }}
                placeholder="เช่น SetPulseDB"
                autoComplete="off"
                className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sql-user"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Username (SQL Login)
              </label>
              <input
                id="sql-user"
                type="text"
                value={user}
                onChange={(e) => {
                  setUser(e.target.value);
                  setFormError(null);
                }}
                placeholder="เช่น sa หรือ setpulse_app"
                autoComplete="off"
                className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sql-pass"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="sql-pass"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={
                    sqlStatus.hasPassword
                      ? 'บันทึกไว้แล้ว (เว้นว่างหากใช้รหัสผ่านเดิม)'
                      : 'กรอกรหัสผ่าน SQL Server'
                  }
                  autoComplete="new-password"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700/80 bg-[#0B0F17] pl-3.5 pr-11 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    เข้ารหัสการเชื่อมต่อ (Encrypt TLS)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    แนะนำให้เปิดสำหรับ Azure SQL และ SQL Server 2022
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={encrypt}
                  onChange={(e) => setEncrypt(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer border-t border-slate-800 pt-2.5">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Trust Server Certificate
                  </div>
                  <div className="text-[11px] text-slate-400">
                    เปิดไว้หาก SQL Server ของคุณใช้ Self-Signed Certificate
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={trustServerCertificate}
                  onChange={(e) => setTrustServerCertificate(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            </div>

            {formError && (
              <p role="alert" className="text-xs leading-relaxed text-rose-400">
                {formError}
              </p>
            )}

            {testResultText && (
              <p className="text-xs leading-relaxed text-emerald-400">
                {testResultText}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleTest()}
                disabled={isTesting || isConnecting}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50"
              >
                {isTesting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-sky-400" />
                )}
                <span>ทดสอบเชื่อมต่อ</span>
              </button>

              <button
                type="submit"
                disabled={isConnecting || isTesting}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                {isConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <PlugZap className="h-4 w-4" />
                )}
                <span>บันทึกและเชื่อมต่อ</span>
              </button>
            </div>

            {sqlStatus.configured && sqlStatus.source === 'ui' && (
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                disabled={isDisconnecting}
                className="w-full inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>ยกเลิกการเชื่อมต่อ SQL Server นี้</span>
              </button>
            )}
          </form>
        </section>

        {/* Right: Sync Status + Cross-link Guide + T-SQL Script */}
        <div className="lg:col-span-7 space-y-6">
          {/* Connection Status & Sync Actions */}
          <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-emerald-400 shrink-0" />
                  <h2 className="text-base font-semibold tracking-tight text-white">
                    สถานะฐานข้อมูลกลาง (SQL Server)
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  เมื่อเชื่อมต่อสำเร็จ ทุกเงื่อนไขที่เพิ่ม แก้ไข หรือแจ้งเตือนแล้วจะบันทึกลง SQL Server ทันที
                </p>
              </div>

              {sqlStatus.connected && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>เชื่อมต่อแล้ว</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5">
                <div className="text-[11px] text-slate-400">สถานะ</div>
                <div
                  className={`mt-1 text-xs font-semibold ${
                    sqlStatus.connected
                      ? 'text-emerald-400'
                      : sqlStatus.configured
                      ? 'text-amber-300'
                      : 'text-slate-300'
                  }`}
                >
                  {sqlStatus.connected
                    ? 'ออนไลน์พร้อมซิงค์'
                    : sqlStatus.configured
                    ? 'ตั้งค่าแล้ว (รอซิงค์)'
                    : 'ยังไม่ได้เชื่อมต่อ'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5">
                <div className="text-[11px] text-slate-400">ฐานข้อมูล</div>
                <div className="mt-1 truncate font-mono text-xs font-semibold text-white">
                  {sqlStatus.database || '—'}
                </div>
              </div>

              <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-800 bg-[#0B0F17] px-3.5 py-2.5">
                <div className="text-[11px] text-slate-400">ซิงค์ล่าสุด</div>
                <div className="mt-1 font-mono tabular-nums text-xs font-semibold text-slate-200">
                  {sqlStatus.lastSyncAt
                    ? new Date(sqlStatus.lastSyncAt).toLocaleTimeString('th-TH', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : '—'}
                </div>
              </div>
            </div>

            {sqlStatus.lastError && !sqlStatus.connected && (
              <p className="text-xs text-rose-400">
                ข้อผิดพลาดล่าสุด: {sqlStatus.lastError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void handlePullNow()}
                disabled={!sqlStatus.configured || isPulling}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40"
              >
                {isPulling ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>ดึงเงื่อนไขล่าสุดจาก SQL Server</span>
              </button>

              <button
                type="button"
                onClick={() => void handleImportCurrentToSql()}
                disabled={!sqlStatus.configured || isImporting}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                {isImporting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4 text-emerald-400" />
                )}
                <span>ส่งเงื่อนไขในหน้านี้ขึ้น SQL Server</span>
              </button>
            </div>
          </section>

          {/* How Cross-Link Sync Works */}
          <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-semibold tracking-tight text-white">
              วิธีใช้งานให้เปิดเว็บลิงก์ไหนก็ดึงเงื่อนไขเดียวกัน
            </h2>
            <ol className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <li>
                <strong className="text-white">1. เปิดพอร์ต SQL Server (1433):</strong> ตรวจสอบให้ SQL Server เปิดโปรโตคอล TCP/IP และเปิดพอร์ตผ่าน Firewall/Router หรือใช้ Azure SQL เพื่อให้เซิร์ฟเวอร์เว็บเชื่อมต่อเข้ามาได้
              </li>
              <li>
                <strong className="text-white">2. ตั้งค่า 1 ครั้ง:</strong> กรอกข้อมูลฝั่งซ้ายแล้วกด <strong className="text-emerald-300">บันทึกและเชื่อมต่อ</strong> ระบบจะสร้างตาราง <span className="font-mono text-sky-300">SetPulseAlerts</span>, <span className="font-mono text-sky-300">SetPulseHistory</span> และ <span className="font-mono text-sky-300">SetPulseSettings</span> ให้อัตโนมัติ
              </li>
              <li>
                <strong className="text-white">3. ใช้ข้ามอุปกรณ์และทุกลิงก์:</strong> หากคุณเปิดแอปจากมือถือหรือคอมพิวเตอร์ด้วยลิงก์เดียวกัน ข้อมูลจะดึงจาก SQL Server โดยอัตโนมัติ หรือตั้งค่าตัวแปร <span className="font-mono text-emerald-300">MSSQL_HOST</span>, <span className="font-mono text-emerald-300">MSSQL_DATABASE</span>, <span className="font-mono text-emerald-300">MSSQL_USER</span>, <span className="font-mono text-emerald-300">MSSQL_PASSWORD</span> ในหน้า <strong className="text-white">Secrets</strong> เพื่อให้ทุกลิงก์เชื่อมฐานข้อมูลเดียวกันทันทีตั้งแต่เปิดเว็บ
              </li>
            </ol>
          </section>

          {/* T-SQL Schema Script for DBA */}
          {schemaScript && (
            <section className="rounded-2xl border border-slate-800/90 bg-[#111827] p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    สคริปต์สร้างตาราง T-SQL (กรณี DBA ต้องการรันใน SSMS เอง)
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    ระบบจะสร้างให้อัตโนมัติเมื่อกดเชื่อมต่อ หรือคัดลอกสคริปต์นี้ไปรันล่วงหน้าได้
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopySql()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 shrink-0"
                >
                  {copiedSql ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>คัดลอก SQL</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="max-h-56 overflow-auto rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
                {schemaScript}
              </pre>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
