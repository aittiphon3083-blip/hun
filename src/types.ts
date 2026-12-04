export type AlertCondition = '>=' | '<=';

export type AlertStatus = 'active' | 'ringing' | 'triggered' | 'paused';

export interface StockAlert {
  id: string;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  note: string;
  status: AlertStatus;
  createdAt: string;
  triggeredAt?: string;
  triggeredPrice?: number;
}

export interface AlertHistoryItem {
  id: string;
  alertId: string;
  symbol: string;
  condition: AlertCondition;
  targetPrice: number;
  triggeredPrice: number;
  note: string;
  triggeredAt: string;
}

export interface StockQuote {
  symbol: string;
  resolvedSymbol?: string;
  price: number;
  previousPrice: number;
  change: number;
  changePercent: number;
  currency?: string;
  exchangeName?: string;
  marketState?: string;
  updatedAt: string;
  isLive?: boolean;
  isManualOverride?: boolean;
}

export interface ToastMessage {
  id: string;
  symbol: string;
  title: string;
  description: string;
  variant: 'up' | 'down' | 'info' | 'warning';
}

export interface TelegramTarget {
  id: string;
  label: string;
  chatId: string;
  botToken: string;
  useServerToken?: boolean;
  enabled: boolean;
  createdAt: string;
}

export interface TelegramSettings {
  enabled: boolean;
  repeatWhileRinging: boolean;
  targets: TelegramTarget[];
}

export interface DetectedTelegramChat {
  chatId: string;
  name: string;
  username?: string;
  type: string;
}
