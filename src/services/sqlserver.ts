import {
  AlertHistoryItem,
  StockAlert,
  TelegramSettings,
} from '../types';
import { appPath } from '../utils/appPath';

export interface SqlServerStatus {
  configured: boolean;
  connected: boolean;
  source: 'env' | 'ui' | 'none';
  allowLocalHost?: boolean;
  host: string;
  port: number;
  database: string;
  user: string;
  hasPassword: boolean;
  encrypt: boolean;
  trustServerCertificate: boolean;
  tablesReady: boolean;
  lastConnectedAt: string;
  lastSyncAt: string;
  lastError: string;
  schemaScript?: string;
}

export interface SqlServerLoadedState {
  alerts: StockAlert[];
  history: AlertHistoryItem[];
  telegramSettings: TelegramSettings | null;
  priceMode: 'live' | 'simulated' | null;
}

export interface SqlServerConnectPayload {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
}

export async function getSqlServerStatus(): Promise<SqlServerStatus> {
  const res = await fetch(appPath('api/sqlserver/status'), { cache: 'no-store' });
  if (!res.ok) {
    return {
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
    };
  }
  return res.json();
}

export async function testSqlServerConnection(
  payload: SqlServerConnectPayload
): Promise<{
  ok: boolean;
  serverVersion?: string;
  tablesReady?: boolean;
  error?: string;
}> {
  const res = await fetch(appPath('api/sqlserver/test'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    serverVersion?: string;
    tablesReady?: boolean;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'ไม่สามารถเชื่อมต่อ SQL Server ได้');
  }
  return {
    ok: true,
    serverVersion: data.serverVersion,
    tablesReady: data.tablesReady,
  };
}

export async function connectSqlServer(
  payload: SqlServerConnectPayload
): Promise<{
  status: SqlServerStatus;
  state: SqlServerLoadedState | null;
}> {
  const res = await fetch(appPath('api/sqlserver/connect'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    status?: SqlServerStatus;
    state?: SqlServerLoadedState | null;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.status) {
    throw new Error(data.error || 'เชื่อมต่อ SQL Server ไม่สำเร็จ');
  }
  return {
    status: data.status,
    state: data.state ?? null,
  };
}

export async function disconnectSqlServer(): Promise<SqlServerStatus> {
  const res = await fetch(appPath('api/sqlserver/disconnect'), { method: 'POST' });
  const data = (await res.json()) as { status?: SqlServerStatus };
  return (
    data.status || {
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
    }
  );
}

export async function fetchSqlServerState(): Promise<{
  status: SqlServerStatus;
  state: SqlServerLoadedState | null;
}> {
  const res = await fetch(appPath('api/sqlserver/state'), { cache: 'no-store' });
  const data = (await res.json()) as {
    status?: SqlServerStatus;
    state?: SqlServerLoadedState | null;
  };
  return {
    status: data.status || (await getSqlServerStatus()),
    state: data.state ?? null,
  };
}

export async function importLocalStateToSqlServer(payload: {
  alerts: StockAlert[];
  history: AlertHistoryItem[];
  telegramSettings: TelegramSettings;
  priceMode: 'live' | 'simulated';
}): Promise<{
  status: SqlServerStatus;
  state: SqlServerLoadedState | null;
}> {
  const res = await fetch(appPath('api/sqlserver/import'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    status?: SqlServerStatus;
    state?: SqlServerLoadedState | null;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.status) {
    throw new Error(data.error || 'นำเข้าข้อมูลลง SQL Server ไม่สำเร็จ');
  }
  return {
    status: data.status,
    state: data.state ?? null,
  };
}

export async function upsertSqlServerAlert(alert: StockAlert): Promise<void> {
  await fetch(appPath('api/sqlserver/alerts'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alert),
  });
}

export async function deleteSqlServerAlert(id: string): Promise<void> {
  await fetch(appPath(`api/sqlserver/alerts/${encodeURIComponent(id)}`), {
    method: 'DELETE',
  });
}

export async function dismissAllRingingInSqlServer(): Promise<void> {
  await fetch(appPath('api/sqlserver/alerts/dismiss-all'), { method: 'POST' });
}

export async function insertSqlServerHistory(
  item: AlertHistoryItem
): Promise<void> {
  await fetch(appPath('api/sqlserver/history'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
}

export async function clearSqlServerHistory(): Promise<void> {
  await fetch(appPath('api/sqlserver/history'), { method: 'DELETE' });
}

export async function saveSqlServerSettings(payload: {
  telegramSettings?: TelegramSettings;
  priceMode?: 'live' | 'simulated';
}): Promise<void> {
  await fetch(appPath('api/sqlserver/settings'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
