export interface DashboardState {
  isWatching: boolean;
  lastActivityAt?: string;
  changedCount: number;
  autoReviewEnabled: boolean;
  idleMilliseconds: number;
  changes: Array<{
    kind: string;
    path: string;
    firstSeenAt: string;
    lastSeenAt: string;
  }>;
  ignorePatterns: string[];
  ignoreFile: string;
  rulesFolder: string;
  ruleFiles: Array<{
    name: string;
    type: string;
  }>;
  events: Array<{
    id: number;
    kind: string;
    time: string;
    title: string;
    detail?: string;
    items?: string[];
  }>;
}

export interface DashboardWebviewMessage {
  command?: string;
  value?: unknown;
}
