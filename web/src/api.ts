import { getInitData } from './telegram';
import type {
  ApiState,
  Channel,
  PollResult,
  Post,
  Route,
  RoutePatch,
  Source,
  SourcePatch,
} from './types';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function buildHeaders(hasBody: boolean): Headers {
  const headers = new Headers({ Accept: 'application/json' });
  const initData = getInitData();
  if (initData !== '') {
    headers.set('X-Init-Data', initData);
  }
  if (hasBody) {
    headers.set('Content-Type', 'application/json');
  }
  return headers;
}

async function send(path: string, method: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(`/api${path}`, {
      method,
      headers: buildHeaders(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Нет связи с сервером. Проверьте интернет и повторите.', 0);
  }
}

async function describeFailure(response: Response): Promise<ApiError> {
  let message = '';
  try {
    const payload: unknown = await response.json();
    if (typeof payload === 'object' && payload !== null && 'error' in payload) {
      const raw = (payload as { error: unknown }).error;
      if (typeof raw === 'string') {
        message = raw.trim();
      }
    }
  } catch {
    message = '';
  }

  if (message === '') {
    if (response.status === 401) {
      message = 'Сессия Telegram недействительна. Откройте приложение из бота заново.';
    } else if (response.status === 403) {
      message = 'У этого пользователя нет доступа к управлению ботом.';
    } else if (response.status === 404) {
      message = 'Сервер не нашёл запрошенный ресурс.';
    } else if (response.status >= 500) {
      message = 'Сервер не смог обработать запрос. Попробуйте ещё раз.';
    } else {
      message = `Запрос завершился с ошибкой (${response.status}).`;
    }
  }

  return new ApiError(message, response.status);
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw await describeFailure(response);
  }
  const payload: unknown = await response.json();
  return payload as T;
}

async function readEmpty(response: Response): Promise<void> {
  if (!response.ok) {
    throw await describeFailure(response);
  }
}

export const api = {
  getState: async (): Promise<ApiState> => readJson<ApiState>(await send('/state', 'GET')),

  createChannel: async (chatId: string): Promise<Channel> =>
    readJson<Channel>(await send('/channels', 'POST', { chatId })),

  deleteChannel: async (id: number): Promise<void> => readEmpty(await send(`/channels/${id}`, 'DELETE')),

  createSource: async (url: string): Promise<Source> =>
    readJson<Source>(await send('/sources', 'POST', { url })),

  patchSource: async (id: number, patch: SourcePatch): Promise<Source> =>
    readJson<Source>(await send(`/sources/${id}`, 'PATCH', patch)),

  deleteSource: async (id: number): Promise<void> => readEmpty(await send(`/sources/${id}`, 'DELETE')),

  pollSource: async (id: number): Promise<PollResult> =>
    readJson<PollResult>(await send(`/sources/${id}/poll`, 'POST')),

  createRoute: async (sourceId: number, channelId: number): Promise<Route> =>
    readJson<Route>(await send('/routes', 'POST', { sourceId, channelId })),

  patchRoute: async (id: number, patch: RoutePatch): Promise<Route> =>
    readJson<Route>(await send(`/routes/${id}`, 'PATCH', patch)),

  deleteRoute: async (id: number): Promise<void> => readEmpty(await send(`/routes/${id}`, 'DELETE')),

  getPosts: async (limit = 50): Promise<Post[]> => readJson<Post[]>(await send(`/posts?limit=${limit}`, 'GET')),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message !== '') {
    return error.message;
  }
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.';
}
