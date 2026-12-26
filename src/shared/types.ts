export type BuiltinProviderId =
  | 'volcengine'
  | 'minimax-cn'
  | 'minimax-global'
  | 'bigmodel'
  | 'aliyun'
  | 'aliyun-coding-plan'
  | 'xiaomi-mimo'
  | 'siliconflow'
  | 'zai'
  | 'openrouter'
  | 'kimi-cn'
  | 'kimi-global'
  | 'byteplus'
  | 'tencent-cloud'
  | 'gitee-ai'
  | 'ppio'
  | 'tokenpony';

export type ProviderId = 'deepseek' | BuiltinProviderId | 'custom';
export type AssetKind = 'money' | 'quota' | 'verify' | 'stored';
export type CredentialStatus = 'ok' | 'error' | 'unknown';

export interface ProviderField {
  name: string;
  label: string;
  type: 'text' | 'number' | 'date';
  placeholder?: string;
  required?: boolean;
  wide?: boolean;
  defaultValue?: string;
}

export interface ProviderMeta {
  id: ProviderId;
  displayName: string;
  kind: AssetKind;
  autoRefresh: boolean;
  apiKeyLabel: string;
  hint: string;
  fields: ProviderField[];
}

export interface MoneyBalance {
  currency: string;
  totalCents: number;
  toppedUpCents: number;
  grantedCents: number;
}

export interface QuotaInfo {
  unit: 'tokens';
  total: number | null;
  remaining: number | null;
  used: number | null;
  expiresAt: string | null;
}

export interface SnapshotPayload {
  money?: MoneyBalance;
  quota?: QuotaInfo;
  models?: string[];
}

export interface CredentialSummary {
  id: string;
  providerId: ProviderId;
  providerName: string;
  kind: AssetKind;
  name: string;
  note: string;
  keyLast4: string;
  status: CredentialStatus;
  lastError: string | null;
  lastCheckedAt: number | null;
  money?: MoneyBalance;
  quota?: QuotaInfo;
  models?: string[];
}

export interface CredentialDetail extends CredentialSummary {
  fields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface UsagePoint {
  date: string;
  amount: number;
}

export interface OverviewCurrency {
  currency: string;
  totalCents: number;
  toppedUpCents: number;
  grantedCents: number;
  accountCount: number;
}

export interface OverviewData {
  balances: OverviewCurrency[];
  includedAccounts: number;
  excludedAccounts: number;
}

export interface ProxySettings {
  enabled: boolean;
  url: string;
}

export interface Settings {
  pollIntervalSec: number;
  theme: 'system' | 'light' | 'dark';
  proxy: ProxySettings;
}

export interface AddCredentialInput {
  providerId: ProviderId;
  name: string;
  note: string;
  apiKey: string;
  fields: Record<string, string>;
}

export interface UpdateCredentialInput {
  name?: string;
  note?: string;
  apiKey?: string;
  fields?: Record<string, string>;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  id?: string;
}

export interface RevealResult {
  ok: boolean;
  key?: string;
  error?: string;
}

export interface RefreshProgress {
  running: boolean;
  total: number;
  completed: number;
  refreshed: number;
  failed: number;
}

export interface RefreshAllResult {
  ok: boolean;
  refreshed: number;
  failed: number;
}

export interface RefreshOneResult {
  ok: boolean;
  error?: string;
}

export interface SkApi {
  providers: {
    list(): Promise<ProviderMeta[]>;
  };
  credentials: {
    list(): Promise<CredentialSummary[]>;
    get(id: string): Promise<CredentialDetail>;
    add(input: AddCredentialInput): Promise<ActionResult>;
    update(id: string, input: UpdateCredentialInput): Promise<ActionResult>;
    remove(id: string): Promise<ActionResult>;
    reveal(id: string): Promise<RevealResult>;
    searchByKey(keyword: string): Promise<string[]>;
  };
  overview: {
    get(): Promise<OverviewData>;
  };
  usage: {
    daily(id: string, days: number): Promise<UsagePoint[]>;
  };
  refresh: {
    all(): Promise<RefreshAllResult>;
    one(id: string): Promise<RefreshOneResult>;
    getProgress(): Promise<RefreshProgress>;
  };
  settings: {
    get(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<Settings>;
  };
  clipboard: {
    write(text: string): Promise<boolean>;
  };
  onDataChanged(cb: () => void): () => void;
  onRefreshProgress(cb: (progress: RefreshProgress) => void): () => void;
}
