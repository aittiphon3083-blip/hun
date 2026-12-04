import sql from 'mssql';
import net from 'node:net';

export interface SqlServerStoredConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
}

export interface SqlServerPublicStatus {
  configured: boolean;
  connected: boolean;
  source: 'env' | 'ui' | 'none';
  allowLocalHost: boolean;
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
}

export interface DbStockAlert {
  id: string;
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  note: string;
  status: 'active' | 'ringing' | 'triggered' | 'paused';
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
}

export interface DbAlertHistoryItem {
  id: string;
  alertId: string;
  symbol: string;
  condition: '>=' | '<=';
  targetPrice: number;
  triggeredPrice: number;
  note: string;
  triggeredAt: string;
}

export interface DbTelegramTarget {
  id: string;
  label: string;
  chatId: string;
  botToken: string;
  useServerToken?: boolean;
  enabled: boolean;
  createdAt?: string;
}

export interface DbTelegramSettings {
  enabled: boolean;
  repeatWhileRinging: boolean;
  targets: DbTelegramTarget[];
}

export interface SqlServerLoadedState {
  alerts: DbStockAlert[];
  history: DbAlertHistoryItem[];
  telegramSettings: DbTelegramSettings | null;
  priceMode: 'live' | 'simulated' | null;
}

const HOST_REGEX = /^[A-Za-z0-9.\-_\\]{1,253}$/;
const SYMBOL_REGEX = /^[A-Z0-9.\-^=]{1,20}$/;

export function isLocalSqlServerAllowed(): boolean {
  return !process.env.K_SERVICE || process.env.ALLOW_LOCAL_SQLSERVER === 'true';
}

function isLinkLocalOrMetadataIpV4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  return (a === 169 && b === 254) || a === 0;
}

function isPrivateOrLoopbackIpV4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function validateSqlServerHost(rawHost: string): {
  valid: boolean;
  host: string;
  instanceName?: string;
  error?: string;
} {
  const trimmed = rawHost.trim();
  if (!trimmed || !HOST_REGEX.test(trimmed)) {
    return {
      valid: false,
      host: '',
      error: 'รูปแบบ Host / Server Address ไม่ถูกต้อง (เช่น localhost, .\\SQLEXPRESS, sql.example.com หรือ IP)',
    };
  }

  const [rawServerPart, instancePart] = trimmed.split('\\');
  const serverPart = rawServerPart === '.' ? 'localhost' : rawServerPart;
  const lower = serverPart.toLowerCase();

  // บล็อก Metadata endpoint ของคลาวด์เสมอในทุกสภาพแวดล้อม
  if (lower === 'metadata.google.internal' || lower.endsWith('.internal')) {
    return {
      valid: false,
      host: '',
      error: 'ไม่อนุญาตให้เชื่อมต่อไปยังโดเมนภายในของระบบคลาวด์',
    };
  }

  const ipVersion = net.isIP(serverPart);
  if (ipVersion === 4 && isLinkLocalOrMetadataIpV4(serverPart)) {
    return {
      valid: false,
      host: '',
      error: 'ไม่อนุญาตให้เชื่อมต่อไปยัง Link-Local / Metadata IP',
    };
  }
  if (ipVersion === 6 && lower.startsWith('fe80:')) {
    return {
      valid: false,
      host: '',
      error: 'ไม่อนุญาตให้เชื่อมต่อไปยัง Link-Local IPv6',
    };
  }

  // หากอยู่บน Cloud Run (ไม่ใช่โฮสต์เองบน IIS/Server) ห้ามเชื่อม localhost / Private IP
  if (!isLocalSqlServerAllowed()) {
    if (lower === 'localhost' || lower === '::1' || lower.endsWith('.local')) {
      return {
        valid: false,
        host: '',
        error:
          'ไม่สามารถเชื่อมต่อ localhost จากเซิร์ฟเวอร์คลาวด์ได้ กรุณาระบุ Public IP / Domain หรือนำไปรันบน IIS บน Server ของคุณเอง',
      };
    }

    if (ipVersion === 4 && isPrivateOrLoopbackIpV4(serverPart)) {
      return {
        valid: false,
        host: '',
        error:
          'ไม่สามารถเชื่อมต่อ Private IP (เช่น 127.0.0.1, 192.168.x.x, 10.x.x.x) จากเซิร์ฟเวอร์คลาวด์ได้ กรุณาใช้ Public IP / Domain หรือติดตั้งบน IIS บน Server ของคุณ',
      };
    }
    if (ipVersion === 6) {
      if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd')) {
        return {
          valid: false,
          host: '',
          error: 'ไม่สามารถเชื่อมต่อ IPv6 ภายในจากเซิร์ฟเวอร์คลาวด์ได้ กรุณาใช้ Public IP หรือ Domain',
        };
      }
    }
  }

  return {
    valid: true,
    host: serverPart,
    instanceName: instancePart || undefined,
  };
}

export function getEnvSqlServerConfig(): SqlServerStoredConfig | null {
  const host = (process.env.MSSQL_HOST || '').trim();
  const database = (process.env.MSSQL_DATABASE || '').trim();
  const user = (process.env.MSSQL_USER || '').trim();
  const password = process.env.MSSQL_PASSWORD || '';
  if (!host || !database || !user || !password) {
    return null;
  }
  const portRaw = Number(process.env.MSSQL_PORT || 1433);
  const port = Number.isInteger(portRaw) && portRaw >= 1 && portRaw <= 65535 ? portRaw : 1433;
  const encrypt = (process.env.MSSQL_ENCRYPT || 'true').toLowerCase() !== 'false';
  const trustServerCertificate =
    (process.env.MSSQL_TRUST_CERT || 'true').toLowerCase() !== 'false';

  return {
    host,
    port,
    database,
    user,
    password,
    encrypt,
    trustServerCertificate,
  };
}

export function sanitizeSqlError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (lower.includes('login failed')) {
    return 'ชื่อผู้ใช้หรือรหัสผ่าน SQL Server ไม่ถูกต้อง (Login failed)';
  }
  if (lower.includes('cannot open database')) {
    return 'ไม่พบชื่อ Database ที่ระบุ หรือผู้ใช้ไม่มีสิทธิ์เข้าถึงฐานข้อมูลนี้';
  }
  if (lower.includes('etimedout') || lower.includes('failed to connect') || lower.includes('timeout')) {
    return 'เชื่อมต่อ SQL Server หมดเวลา (กรุณาตรวจสอบ Public IP, Firewall พอร์ต 1433 และ TCP/IP บน SQL Server)';
  }
  if (lower.includes('enotfound') || lower.includes('eai_again')) {
    return 'ไม่พบชื่อ Host / Domain ของ SQL Server นี้';
  }
  if (lower.includes('econnrefused')) {
    return 'SQL Server ปฏิเสธการเชื่อมต่อ (ตรวจสอบว่าเปิด TCP/IP และพอร์ต 1433 แล้ว)';
  }
  if (lower.includes('self signed certificate') || lower.includes('certificate')) {
    return 'ใบรับรอง SSL ของ SQL Server ไม่ผ่านการตรวจสอบ ลองเปิด "Trust Server Certificate" แล้วทดสอบใหม่';
  }
  if (lower.includes('create table permission denied')) {
    return 'เชื่อมต่อสำเร็จ แต่ผู้ใช้ไม่มีสิทธิ์สร้างตารางอัตโนมัติ (กรุณารันสคริปต์สร้างตารางใน SSMS ก่อน)';
  }
  return 'ไม่สามารถเชื่อมต่อ SQL Server ได้ กรุณาตรวจสอบข้อมูลการเชื่อมต่อและ Firewall';
}

function buildPoolConfig(cfg: SqlServerStoredConfig): sql.config {
  const hostCheck = validateSqlServerHost(cfg.host);
  if (!hostCheck.valid) {
    throw new Error(hostCheck.error || 'Invalid host');
  }

  return {
    server: hostCheck.host,
    port: hostCheck.instanceName ? undefined : cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    connectionTimeout: 10000,
    requestTimeout: 15000,
    pool: {
      max: 5,
      min: 0,
      idleTimeoutMillis: 30000,
    },
    options: {
      encrypt: cfg.encrypt,
      trustServerCertificate: cfg.trustServerCertificate,
      enableArithAbort: true,
      instanceName: hostCheck.instanceName,
    },
  };
}

export const SQL_SERVER_SCHEMA_SCRIPT = `IF OBJECT_ID(N'dbo.SetPulseAlerts', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.SetPulseAlerts (
    Id NVARCHAR(100) NOT NULL PRIMARY KEY,
    Symbol NVARCHAR(20) NOT NULL,
    Condition NVARCHAR(4) NOT NULL,
    TargetPrice DECIMAL(18, 4) NOT NULL,
    Note NVARCHAR(200) NOT NULL DEFAULT N'',
    Status NVARCHAR(20) NOT NULL,
    CreatedAt DATETIME2 NOT NULL,
    TriggeredAt DATETIME2 NULL,
    TriggeredPrice DECIMAL(18, 4) NULL,
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_SetPulseAlerts_Status ON dbo.SetPulseAlerts (Status);
END;

IF OBJECT_ID(N'dbo.SetPulseHistory', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.SetPulseHistory (
    Id NVARCHAR(100) NOT NULL PRIMARY KEY,
    AlertId NVARCHAR(100) NOT NULL,
    Symbol NVARCHAR(20) NOT NULL,
    Condition NVARCHAR(4) NOT NULL,
    TargetPrice DECIMAL(18, 4) NOT NULL,
    TriggeredPrice DECIMAL(18, 4) NOT NULL,
    Note NVARCHAR(200) NOT NULL DEFAULT N'',
    TriggeredAt DATETIME2 NOT NULL
  );
  CREATE INDEX IX_SetPulseHistory_TriggeredAt ON dbo.SetPulseHistory (TriggeredAt DESC);
END;

IF OBJECT_ID(N'dbo.SetPulseSettings', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.SetPulseSettings (
    SettingKey NVARCHAR(64) NOT NULL PRIMARY KEY,
    SettingValue NVARCHAR(MAX) NOT NULL,
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
END;`;

class MssqlStore {
  private pool: sql.ConnectionPool | null = null;
  private activeConfig: SqlServerStoredConfig | null = null;
  private configSource: 'env' | 'ui' | 'none' = 'none';
  private tablesReady = false;
  private lastConnectedAt = '';
  private lastSyncAt = '';
  private lastError = '';

  public setUiConfig(cfg: SqlServerStoredConfig | null): void {
    const envCfg = getEnvSqlServerConfig();
    if (envCfg && !cfg) {
      this.activeConfig = envCfg;
      this.configSource = 'env';
      return;
    }
    this.activeConfig = cfg;
    this.configSource = cfg ? 'ui' : envCfg ? 'env' : 'none';
    if (!cfg && envCfg) {
      this.activeConfig = envCfg;
    }
  }

  public initializeFromBoot(uiConfig: SqlServerStoredConfig | null): void {
    const envCfg = getEnvSqlServerConfig();
    if (uiConfig && uiConfig.host && uiConfig.database && uiConfig.user && uiConfig.password) {
      this.activeConfig = uiConfig;
      this.configSource = 'ui';
    } else if (envCfg) {
      this.activeConfig = envCfg;
      this.configSource = 'env';
    } else {
      this.activeConfig = null;
      this.configSource = 'none';
    }
  }

  public getRawConfigForPersistence(): SqlServerStoredConfig | null {
    return this.configSource === 'ui' ? this.activeConfig : null;
  }

  public getPublicStatus(): SqlServerPublicStatus {
    const cfg = this.activeConfig;
    return {
      configured: Boolean(cfg && cfg.host && cfg.database && cfg.user && cfg.password),
      connected: Boolean(this.pool && this.pool.connected && this.tablesReady),
      source: this.configSource,
      allowLocalHost: isLocalSqlServerAllowed(),
      host: cfg?.host || '',
      port: cfg?.port || 1433,
      database: cfg?.database || '',
      user: cfg?.user || '',
      hasPassword: Boolean(cfg?.password),
      encrypt: cfg ? cfg.encrypt : true,
      trustServerCertificate: cfg ? cfg.trustServerCertificate : true,
      tablesReady: this.tablesReady,
      lastConnectedAt: this.lastConnectedAt,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
    };
  }

  public resolveIncomingPassword(incomingPassword?: string): string {
    const trimmed = (incomingPassword || '').trim();
    if (trimmed) return trimmed;
    return this.activeConfig?.password || '';
  }

  public async testConnection(cfg: SqlServerStoredConfig): Promise<{
    ok: boolean;
    serverVersion?: string;
    tablesReady?: boolean;
    error?: string;
  }> {
    let tempPool: sql.ConnectionPool | null = null;
    try {
      const poolConfig = buildPoolConfig(cfg);
      tempPool = new sql.ConnectionPool(poolConfig);
      await tempPool.connect();
      const res = await tempPool.request().query(`
        SELECT
          @@VERSION AS serverVersion,
          CASE
            WHEN OBJECT_ID(N'dbo.SetPulseAlerts', N'U') IS NOT NULL
             AND OBJECT_ID(N'dbo.SetPulseHistory', N'U') IS NOT NULL
             AND OBJECT_ID(N'dbo.SetPulseSettings', N'U') IS NOT NULL
            THEN 1 ELSE 0
          END AS tablesReady
      `);
      const row = res.recordset?.[0] as { serverVersion?: string; tablesReady?: number } | undefined;
      const firstLine = (row?.serverVersion || 'SQL Server').split('\n')[0].trim();
      return {
        ok: true,
        serverVersion: firstLine,
        tablesReady: row?.tablesReady === 1,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error && err.message.startsWith('ไม่สามารถเชื่อมต่อ')
          ? err.message
          : sanitizeSqlError(err),
      };
    } finally {
      if (tempPool) {
        await tempPool.close().catch(() => {});
      }
    }
  }

  public async connectAndEnsureSchema(
    cfg: SqlServerStoredConfig,
    source: 'env' | 'ui' = 'ui'
  ): Promise<SqlServerPublicStatus> {
    await this.disconnectPoolOnly();
    this.activeConfig = cfg;
    this.configSource = source;
    this.lastError = '';
    this.tablesReady = false;

    try {
      const poolConfig = buildPoolConfig(cfg);
      const nextPool = new sql.ConnectionPool(poolConfig);
      nextPool.on('error', (err) => {
        console.error('SQL Server pool error:', sanitizeSqlError(err));
        this.lastError = sanitizeSqlError(err);
      });
      await nextPool.connect();
      await nextPool.request().query(SQL_SERVER_SCHEMA_SCRIPT);

      this.pool = nextPool;
      this.tablesReady = true;
      this.lastConnectedAt = new Date().toISOString();
      this.lastSyncAt = this.lastConnectedAt;
      this.lastError = '';
      return this.getPublicStatus();
    } catch (err) {
      const friendly =
        err instanceof Error && err.message.startsWith('ไม่สามารถเชื่อมต่อ')
          ? err.message
          : sanitizeSqlError(err);
      this.lastError = friendly;
      this.tablesReady = false;
      throw new Error(friendly);
    }
  }

  public async ensureConnected(): Promise<sql.ConnectionPool | null> {
    if (!this.activeConfig) return null;
    if (this.pool && this.pool.connected && this.tablesReady) {
      return this.pool;
    }
    try {
      await this.connectAndEnsureSchema(this.activeConfig, this.configSource === 'env' ? 'env' : 'ui');
      return this.pool;
    } catch {
      return null;
    }
  }

  public async disconnectPoolOnly(): Promise<void> {
    if (this.pool) {
      const old = this.pool;
      this.pool = null;
      await old.close().catch(() => {});
    }
  }

  public async clearConfigAndDisconnect(): Promise<void> {
    await this.disconnectPoolOnly();
    this.activeConfig = null;
    this.configSource = 'none';
    this.tablesReady = false;
    this.lastError = '';
  }

  public async loadState(): Promise<SqlServerLoadedState | null> {
    const pool = await this.ensureConnected();
    if (!pool) return null;

    const alertsRes = await pool.request().query(`
      SELECT Id, Symbol, Condition, TargetPrice, Note, Status, CreatedAt, TriggeredAt, TriggeredPrice
      FROM dbo.SetPulseAlerts
      ORDER BY CreatedAt DESC
    `);

    const historyRes = await pool.request().query(`
      SELECT TOP (100) Id, AlertId, Symbol, Condition, TargetPrice, TriggeredPrice, Note, TriggeredAt
      FROM dbo.SetPulseHistory
      ORDER BY TriggeredAt DESC
    `);

    const settingsRes = await pool.request().query(`
      SELECT SettingKey, SettingValue
      FROM dbo.SetPulseSettings
      WHERE SettingKey IN (N'telegram_settings', N'price_mode')
    `);

    const alerts: DbStockAlert[] = (alertsRes.recordset || []).map((r) => ({
      id: String(r.Id),
      symbol: String(r.Symbol).toUpperCase(),
      condition: r.Condition === '<=' ? '<=' : '>=',
      targetPrice: Number(r.TargetPrice),
      note: String(r.Note || ''),
      status:
        r.Status === 'ringing' || r.Status === 'triggered' || r.Status === 'paused'
          ? r.Status
          : 'active',
      createdAt: r.CreatedAt ? new Date(r.CreatedAt).toISOString() : new Date().toISOString(),
      triggeredAt: r.TriggeredAt ? new Date(r.TriggeredAt).toISOString() : undefined,
      triggeredPrice:
        r.TriggeredPrice !== null && r.TriggeredPrice !== undefined
          ? Number(r.TriggeredPrice)
          : undefined,
    }));

    const history: DbAlertHistoryItem[] = (historyRes.recordset || []).map((r) => ({
      id: String(r.Id),
      alertId: String(r.AlertId),
      symbol: String(r.Symbol).toUpperCase(),
      condition: r.Condition === '<=' ? '<=' : '>=',
      targetPrice: Number(r.TargetPrice),
      triggeredPrice: Number(r.TriggeredPrice),
      note: String(r.Note || ''),
      triggeredAt: r.TriggeredAt ? new Date(r.TriggeredAt).toISOString() : new Date().toISOString(),
    }));

    let telegramSettings: DbTelegramSettings | null = null;
    let priceMode: 'live' | 'simulated' | null = null;

    for (const row of settingsRes.recordset || []) {
      const key = String(row.SettingKey);
      const val = String(row.SettingValue || '');
      if (key === 'telegram_settings') {
        try {
          const parsed = JSON.parse(val) as DbTelegramSettings;
          if (parsed && Array.isArray(parsed.targets)) {
            telegramSettings = {
              enabled: Boolean(parsed.enabled),
              repeatWhileRinging: Boolean(parsed.repeatWhileRinging),
              targets: parsed.targets,
            };
          }
        } catch {
          // Ignore malformed JSON
        }
      } else if (key === 'price_mode') {
        if (val === 'simulated' || val === 'live') {
          priceMode = val;
        }
      }
    }

    this.lastSyncAt = new Date().toISOString();
    return { alerts, history, telegramSettings, priceMode };
  }

  public async upsertAlert(alert: DbStockAlert): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) return;

    const cleanSymbol = String(alert.symbol || '').trim().toUpperCase();
    if (!SYMBOL_REGEX.test(cleanSymbol)) return;

    const condition = alert.condition === '<=' ? '<=' : '>=';
    const status =
      alert.status === 'ringing' || alert.status === 'triggered' || alert.status === 'paused'
        ? alert.status
        : 'active';
    const targetPrice = Number(alert.targetPrice);
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) return;

    const createdAt = alert.createdAt ? new Date(alert.createdAt) : new Date();
    const triggeredAt = alert.triggeredAt ? new Date(alert.triggeredAt) : null;
    const triggeredPrice =
      alert.triggeredPrice !== undefined && Number.isFinite(Number(alert.triggeredPrice))
        ? Number(alert.triggeredPrice)
        : null;

    await pool
      .request()
      .input('Id', sql.NVarChar(100), String(alert.id).slice(0, 100))
      .input('Symbol', sql.NVarChar(20), cleanSymbol)
      .input('Condition', sql.NVarChar(4), condition)
      .input('TargetPrice', sql.Decimal(18, 4), targetPrice)
      .input('Note', sql.NVarChar(200), String(alert.note || '').slice(0, 200))
      .input('Status', sql.NVarChar(20), status)
      .input('CreatedAt', sql.DateTime2, createdAt)
      .input('TriggeredAt', sql.DateTime2, triggeredAt)
      .input('TriggeredPrice', sql.Decimal(18, 4), triggeredPrice)
      .query(`
        IF EXISTS (SELECT 1 FROM dbo.SetPulseAlerts WHERE Id = @Id)
        BEGIN
          UPDATE dbo.SetPulseAlerts
          SET Symbol = @Symbol,
              Condition = @Condition,
              TargetPrice = @TargetPrice,
              Note = @Note,
              Status = @Status,
              TriggeredAt = @TriggeredAt,
              TriggeredPrice = @TriggeredPrice,
              UpdatedAt = SYSUTCDATETIME()
          WHERE Id = @Id;
        END
        ELSE
        BEGIN
          INSERT INTO dbo.SetPulseAlerts
            (Id, Symbol, Condition, TargetPrice, Note, Status, CreatedAt, TriggeredAt, TriggeredPrice, UpdatedAt)
          VALUES
            (@Id, @Symbol, @Condition, @TargetPrice, @Note, @Status, @CreatedAt, @TriggeredAt, @TriggeredPrice, SYSUTCDATETIME());
        END
      `);

    this.lastSyncAt = new Date().toISOString();
  }

  public async deleteAlert(id: string): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) return;

    await pool
      .request()
      .input('Id', sql.NVarChar(100), String(id).slice(0, 100))
      .query(`DELETE FROM dbo.SetPulseAlerts WHERE Id = @Id`);

    this.lastSyncAt = new Date().toISOString();
  }

  public async dismissAllRinging(): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) return;

    await pool.request().query(`
      UPDATE dbo.SetPulseAlerts
      SET Status = N'triggered', UpdatedAt = SYSUTCDATETIME()
      WHERE Status = N'ringing'
    `);
    this.lastSyncAt = new Date().toISOString();
  }

  public async insertHistoryItem(item: DbAlertHistoryItem): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) return;

    const cleanSymbol = String(item.symbol || '').trim().toUpperCase();
    if (!SYMBOL_REGEX.test(cleanSymbol)) return;

    await pool
      .request()
      .input('Id', sql.NVarChar(100), String(item.id).slice(0, 100))
      .input('AlertId', sql.NVarChar(100), String(item.alertId).slice(0, 100))
      .input('Symbol', sql.NVarChar(20), cleanSymbol)
      .input('Condition', sql.NVarChar(4), item.condition === '<=' ? '<=' : '>=')
      .input('TargetPrice', sql.Decimal(18, 4), Number(item.targetPrice))
      .input('TriggeredPrice', sql.Decimal(18, 4), Number(item.triggeredPrice))
      .input('Note', sql.NVarChar(200), String(item.note || '').slice(0, 200))
      .input('TriggeredAt', sql.DateTime2, item.triggeredAt ? new Date(item.triggeredAt) : new Date())
      .query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.SetPulseHistory WHERE Id = @Id)
        BEGIN
          INSERT INTO dbo.SetPulseHistory
            (Id, AlertId, Symbol, Condition, TargetPrice, TriggeredPrice, Note, TriggeredAt)
          VALUES
            (@Id, @AlertId, @Symbol, @Condition, @TargetPrice, @TriggeredPrice, @Note, @TriggeredAt);
        END
      `);

    this.lastSyncAt = new Date().toISOString();
  }

  public async clearHistory(): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) return;

    await pool.request().query(`DELETE FROM dbo.SetPulseHistory`);
    this.lastSyncAt = new Date().toISOString();
  }

  public async saveSetting(key: 'telegram_settings' | 'price_mode', value: string): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) return;

    await pool
      .request()
      .input('SettingKey', sql.NVarChar(64), key)
      .input('SettingValue', sql.NVarChar(sql.MAX), value)
      .query(`
        IF EXISTS (SELECT 1 FROM dbo.SetPulseSettings WHERE SettingKey = @SettingKey)
        BEGIN
          UPDATE dbo.SetPulseSettings
          SET SettingValue = @SettingValue, UpdatedAt = SYSUTCDATETIME()
          WHERE SettingKey = @SettingKey;
        END
        ELSE
        BEGIN
          INSERT INTO dbo.SetPulseSettings (SettingKey, SettingValue, UpdatedAt)
          VALUES (@SettingKey, @SettingValue, SYSUTCDATETIME());
        END
      `);

    this.lastSyncAt = new Date().toISOString();
  }

  public async importStateBatch(payload: {
    alerts: DbStockAlert[];
    history: DbAlertHistoryItem[];
    telegramSettings: DbTelegramSettings;
    priceMode: 'live' | 'simulated';
  }): Promise<void> {
    const pool = await this.ensureConnected();
    if (!pool) {
      throw new Error('ยังไม่ได้เชื่อมต่อ SQL Server');
    }

    for (const alert of payload.alerts.slice(0, 100)) {
      await this.upsertAlert(alert);
    }
    for (const hist of payload.history.slice(0, 100)) {
      await this.insertHistoryItem(hist);
    }
    await this.saveSetting('telegram_settings', JSON.stringify(payload.telegramSettings));
    await this.saveSetting('price_mode', payload.priceMode);
  }
}

export const mssqlStore = new MssqlStore();
