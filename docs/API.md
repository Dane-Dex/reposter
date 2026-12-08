# HTTP API

Базовый префикс: `/api`. Все ответы — JSON.

## Авторизация

Каждый запрос несёт заголовок:

```
X-Init-Data: <window.Telegram.WebApp.initData>
```

Сервер проверяет подпись `initData` токеном бота и сверяет `user.id` со списком `ADMIN_IDS`.
При ошибке — `401 { "error": "..." }` или `403 { "error": "..." }`.

## Состояние

### `GET /api/state`

Всё, что нужно Mini App для отрисовки, одним запросом.

```json
{
  "me": { "id": 123456789, "firstName": "Иван", "username": "ivan" },
  "channels": [
    {
      "id": 1,
      "chatId": "-1001234567890",
      "title": "Мой канал",
      "username": "mychannel",
      "createdAt": "2026-12-08T09:00:00.000Z"
    }
  ],
  "sources": [
    {
      "id": 3,
      "kind": "rss",
      "url": "https://example.com/feed.xml",
      "externalId": "https://example.com/feed.xml",
      "title": "Example Blog",
      "enabled": true,
      "intervalMinutes": 15,
      "cursor": "2026-12-08T08:00:00.000Z",
      "lastPolledAt": "2026-12-08T09:12:00.000Z",
      "lastError": null,
      "createdAt": "2026-12-08T09:00:00.000Z",
      "routes": [
        {
          "id": 7,
          "channelId": 1,
          "enabled": true,
          "filters": {
            "stopWords": ["реклама"],
            "requireWords": [],
            "minTextLength": 0,
            "maxTextLength": 4096,
            "onlyWithMedia": false
          },
          "replacements": [{ "from": "промокод", "to": "", "regex": false }]
        }
      ]
    }
  ],
  "stats": {
    "sources": 3,
    "channels": 1,
    "posts": 42,
    "sent": 40,
    "failed": 2,
    "sentLast24h": 7
  }
}
```

`kind` — `rss` | `reddit` | `vk`.

## Каналы

### `POST /api/channels`

```json
{ "chatId": "-1001234567890" }
```

Сервер вызывает `getChat`, чтобы проверить доступ и запомнить название.
Ответ `200` — объект канала. `400` — бот не админ или чат не найден.

### `DELETE /api/channels/:id`

`204` без тела. Маршруты этого канала удаляются каскадно.

## Источники

### `POST /api/sources`

```json
{ "url": "https://vk.com/somegroup" }
```

Сервер сам определяет тип по ссылке, проверяет доступность и создаёт источник.
Ответ `200` — объект источника. `400` — ссылка не распознана или источник недоступен.

### `PATCH /api/sources/:id`

```json
{ "enabled": true, "intervalMinutes": 10 }
```

Оба поля необязательны. `intervalMinutes` — от 5 до 1440.

### `DELETE /api/sources/:id`

`204`. Посты и маршруты источника удаляются каскадно.

### `POST /api/sources/:id/poll`

Ручной опрос прямо сейчас, вне расписания.

```json
{ "fetched": 5, "published": 3, "skipped": 2, "error": null }
```

## Маршруты (источник → канал)

### `POST /api/routes`

```json
{ "sourceId": 3, "channelId": 1 }
```

Создаёт маршрут с настройками по умолчанию. Повторная пара — `400`.

### `PATCH /api/routes/:id`

```json
{
  "enabled": true,
  "filters": { "stopWords": ["реклама"], "requireWords": [], "minTextLength": 0, "maxTextLength": 4096, "onlyWithMedia": false },
  "replacements": [{ "from": "промокод", "to": "", "regex": false }]
}
```

Любое подмножество полей.

### `DELETE /api/routes/:id`

`204`.

## История

### `GET /api/posts?limit=50&sourceId=3`

```json
[
  {
    "id": 15,
    "sourceId": 3,
    "sourceTitle": "Example Blog",
    "title": "Заголовок",
    "url": "https://example.com/post/1",
    "text": "Текст поста",
    "status": "sent",
    "createdAt": "2026-12-08T09:12:00.000Z"
  }
]
```

`status` — `sent` | `skipped` | `failed`. `limit` — от 1 до 200, по умолчанию 50.

## Прочее

### `GET /api/health`

`{ "ok": true }` без авторизации. Используется для проверки живости контейнера.
