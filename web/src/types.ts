export type SourceKind = 'rss' | 'reddit' | 'vk';

export type PostStatus = 'sent' | 'skipped' | 'failed';

export interface Me {
  id: number;
  firstName: string;
  username: string | null;
}

export interface Channel {
  id: number;
  chatId: string;
  title: string;
  username: string | null;
  createdAt: string;
}

export interface RouteFilters {
  stopWords: string[];
  requireWords: string[];
  minTextLength: number;
  maxTextLength: number;
  onlyWithMedia: boolean;
}

export interface Replacement {
  from: string;
  to: string;
  regex: boolean;
}

export interface Route {
  id: number;
  channelId: number;
  enabled: boolean;
  filters: RouteFilters;
  replacements: Replacement[];
}

export interface Source {
  id: number;
  kind: SourceKind;
  url: string;
  externalId: string;
  title: string | null;
  enabled: boolean;
  intervalMinutes: number;
  cursor: string | null;
  lastPolledAt: string | null;
  lastError: string | null;
  createdAt: string;
  routes: Route[];
}

export interface Stats {
  sources: number;
  channels: number;
  posts: number;
  sent: number;
  failed: number;
  sentLast24h: number;
}

export interface ApiState {
  me: Me;
  channels: Channel[];
  sources: Source[];
  stats: Stats;
}

export interface Post {
  id: number;
  sourceId: number;
  sourceTitle: string;
  title: string | null;
  url: string | null;
  text: string | null;
  status: PostStatus;
  createdAt: string;
}

export interface PollResult {
  fetched: number;
  published: number;
  skipped: number;
  error: string | null;
}

export interface SourcePatch {
  enabled?: boolean;
  intervalMinutes?: number;
}

export interface RoutePatch {
  enabled?: boolean;
  filters?: RouteFilters;
  replacements?: Replacement[];
}
