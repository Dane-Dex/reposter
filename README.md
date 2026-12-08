# reposter

Telegram-бот, который собирает посты из **VK**, **Reddit** и **RSS** и публикует их в ваши каналы.

Управление — командами прямо в чате. Домен, HTTPS и открытые порты не нужны: бот работает на long polling и сам ходит в Telegram. Mini App есть в комплекте, но включается отдельно — когда появится домен.

## Возможности

- **Источники:** VK (группы, паблики, страницы), Reddit (сабреддиты и пользователи), RSS/Atom и почти любой сайт — лента ищется автоматически.
- **Публикация от вашего имени.** Посты уходят вашим ботом, а не общим сервисным.
- **Медиа:** фото, альбомы до 10 штук, гифки, видео по ссылке. Если Telegram не смог скачать файл, пост уйдёт текстом со ссылкой.
- **Один источник → несколько каналов.** У каждой связки свои фильтры и замены.
- **Фильтры:** стоп-слова, ключевые слова, длина текста, «только с медиа».
- **Замены:** обычные и по регулярным выражениям.
- **Без дублей.** Ключ — `(источник, внешний id)`. Первый опрос источника ничего не публикует: он только запоминает, что уже было.
- **Свой интервал на источник:** от 5 минут до суток.
- **Статистика** командой `/status`.
- **Mini App** — опционально, см. раздел ниже.

## Чего пока нет

AI-переписывание, водяные знаки, премодерация, свои посты по расписанию, автоудаление, Instagram/TikTok/X/Threads, чтение закрытых Telegram-каналов, мультипользовательский режим.

## Как это работает

```
Источник (VK/Reddit/RSS)
        │  поллер раз в N минут
        ▼
    фильтры ──► замены ──► дедуп по external_id
                                │
                                ▼
                        отправка в канал
                    (текст / фото / альбом / видео)
                                │
                                ▼
                        запись в историю
```

Ключевые решения:

- **Источник и канал связаны через `routes`.** Пара «источник + канал» хранит свои фильтры и замены, поэтому один паблик можно вести в три канала по-разному.
- **Дедупликация в базе, а не по курсору.** `UNIQUE(source_id, external_id)` — единственный надёжный способ не переотправить пост, когда лента отдаёт элементы не по порядку.
- **Первый опрос — «холостой».** Он запоминает существующее и ничего не публикует.

## Запуск на Cloudflare Workers (без сервера)

Основной способ: ни сервера, ни домена, ни открытых портов. Telegram присылает обновления вебхуком, источники опрашиваются по cron.

```bash
cd worker
pnpm install
npx wrangler login          # откроет браузер, войдите в Cloudflare
```

Создайте базу и подставьте её id в `worker/wrangler.jsonc`:

```bash
npx wrangler d1 create reposter
# в выводе будет database_id — впишите его вместо REPLACE_WITH_YOUR_DATABASE_ID
npx wrangler d1 execute reposter --remote --file=schema.sql
```

Секреты:

```bash
npx wrangler secret put BOT_TOKEN       # токен от @BotFather
npx wrangler secret put ADMIN_IDS       # ваш id
npx wrangler secret put WEBHOOK_SECRET  # любая длинная строка
```

Деплой и первичная настройка:

```bash
npx wrangler deploy
# откройте один раз в браузере:
# https://reposter.<ваш-поддомен>.workers.dev/setup?key=<WEBHOOK_SECRET>
```

Ответ `{"ok":true,"bot":"...","webhook":"..."}` означает, что токен рабочий, а вебхук зарегистрирован. Дальше — `/start` в боте.

Локальная разработка: `pnpm dev` в `worker/`, секреты для него лежат в `worker/.dev.vars`.

## Альтернатива: VPS с Docker

Нужен только сервер с Docker. Порты открывать не нужно.

```bash
git clone https://github.com/<you>/reposter.git
cd reposter
cp .env.example .env
```

Заполните `.env`:

```ini
BOT_TOKEN=123456:AA...      # от @BotFather
ADMIN_IDS=123456789         # ваш id от @userinfobot
```

Запуск:

```bash
docker compose up -d --build
docker compose logs -f
```

В логах появится `бот @имя запущен через long polling`. Всё, бот живой. Дальше — `/start` в чате с ним.

Обновление после `git push`:

```bash
git pull && docker compose up -d --build
```

### Первый запуск: порядок действий

1. Добавьте бота **администратором** в свой канал — с правом публикации сообщений.
2. Отправьте в самом канале `/id` — бот ответит `chat_id: -100...`.
3. В личке боту: `/channel_add -100...`
4. Добавьте источник: `/add https://vk.com/somegroup`
5. Свяжите: `/link 1 1` (источник `1` → канал `1`). Список id: `/list` и `/channels`.
6. Проверьте вручную: `/poll`

## Управление командами

| Команда | Что делает |
| --- | --- |
| `/channels` | Список каналов с id |
| `/channel_add -100...` | Добавить канал или `@username` |
| `/channel_del 1` | Убрать канал вместе со связками |
| `/add <ссылка>` | Добавить источник |
| `/list` | Источники: тип, состояние, интервал, каналы, ошибки |
| `/del 2` | Удалить источник |
| `/off 2` / `/on 2` | Пауза и возврат, можно списком: `/off 2,3` |
| `/every 2 10` | Интервал опроса в минутах (5–1440) |
| `/poll` | Проверить все источники сейчас |
| `/poll 2` | Проверить один источник |
| `/link 2 1` | Источник `2` → канал `1` |
| `/routes` | Все связки |
| `/route 3` | Настройки связки: фильтры и замены |
| `/unlink 3` | Разорвать связку |
| `/stop 3 реклама, промокод` | Стоп-слова (пустой аргумент — очистить) |
| `/need 3 космос, наука` | Хотя бы одно из слов |
| `/len 3 100 3000` | Минимальная и максимальная длина текста |
| `/media 3 on` | Только посты с медиа (`off` — выключить) |
| `/replace 3 промокод =>` | Замена текста на пусто |
| `/replace_re 3 #\S+ =>` | Замена по регулярному выражению |
| `/replace_clear 3` | Убрать все замены |
| `/status` | Сводка: источники, каналы, отправлено, ошибки |
| `/id` | id текущего чата |
| `/help` | Эта шпаргалка |

## Режим с панелью (Mini App)

Включается, только если у вас есть HTTPS-адрес. Панель — это та же база и тот же код, отдельный процесс не нужен.

1. Купите домен и направьте A-запись на IP сервера.
2. В `.env` заполните:

```ini
PUBLIC_URL=https://reposter.example.com
DOMAIN=reposter.example.com
```

3. Добавьте в `docker-compose.yml` сервис Caddy из `Caddyfile`:

```yaml
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    depends_on: [reposter]
    ports: ['80:80', '443:443']
    environment:
      DOMAIN: ${DOMAIN}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
```

4. `docker compose up -d --build`. Caddy сам получит сертификат.

Без `PUBLIC_URL` HTTP-сервер не поднимается вообще: порты закрыты, атаковать нечего.

## Переменные окружения

| Переменная | Обязательна | По умолчанию | Что делает |
| --- | --- | --- | --- |
| `BOT_TOKEN` | да | — | Токен бота от @BotFather |
| `ADMIN_IDS` | да | — | Кому разрешено управление, через запятую |
| `PUBLIC_URL` | нет | — | Включает Mini App. Без него работают только команды |
| `WEBHOOK_URL` | нет | — | Работать через вебхук вместо long polling |
| `WEBHOOK_SECRET` | нет | `change-me` | Секрет вебхука |
| `PORT` | нет | `8080` | Порт HTTP, только в режиме панели |
| `DB_PATH` | нет | `data/reposter.db` | Путь к файлу SQLite |
| `VK_TOKEN` | для VK | — | Токен пользователя VK |
| `REDDIT_CLIENT_ID` | для Reddit | — | OAuth-приложение Reddit |
| `REDDIT_CLIENT_SECRET` | для Reddit | — | Секрет того же приложения |
| `REDDIT_USER_AGENT` | нет | `reposter/0.1` | User-Agent для Reddit |
| `POLL_TICK_SECONDS` | нет | `60` | Как часто проверять расписание источников |
| `DEV_USER_ID` | нет | — | Локальная разработка панели без Telegram |
| `LOG_LEVEL` | нет | `info` | `debug`, `info`, `warn`, `error` |

## Токен VK

VK не отдаёт стены без токена пользователя.

1. Зайдите на [dev.vk.com](https://dev.vk.com) и создайте приложение (тип Standalone).
2. Возьмите `client_id`.
3. Откройте в браузере, подставив свой `client_id`:

```
https://oauth.vk.com/authorize?client_id=CLIENT_ID&display=page&redirect_uri=https://oauth.vk.com/blank.html&scope=wall,offline&response_type=token&v=5.199
```

4. Подтвердите доступ. В адресной строке появится `#access_token=...` — это `VK_TOKEN`.

Токен привязан к аккаунту: после смены пароля его нужно получить заново.

## Ключи Reddit

Без ключей бот ходит в публичный JSON Reddit. С серверных адресов Reddit часто отвечает `403`, поэтому OAuth почти обязателен.

1. [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) → *create another app*.
2. Тип — **script**, `redirect uri` — `http://localhost:8080`.
3. `client_id` — строка под названием приложения, `client_secret` — рядом.
4. Заполните `REDDIT_CLIENT_ID` и `REDDIT_CLIENT_SECRET`.

## Локальная разработка

Нужен Node.js 22.12 или новее.

```bash
pnpm install
cp .env.example .env
pnpm run dev
```

Для работы панели в браузере без Telegram добавьте `NODE_ENV=development` и `DEV_USER_ID=<ваш id>` — сервер пустит в API без подписи `initData`.

```bash
pnpm run build     # web в public/, сервер в dist/
pnpm run dev       # сервер с watch
pnpm run dev:web   # Vite с прокси на :8080
pnpm run typecheck
pnpm test
```

## Структура проекта

```
worker/          Cloudflare Worker: вебхук, Cron Triggers, D1 (основная версия)
├─ src/
│  ├─ bot/       команды бота
│  ├─ sources/   адаптеры VK, Reddit, RSS
│  ├─ pipeline/  фильтры и замены
│  ├─ publish/   отправка в Telegram
│  ├─ poller.ts  опрос по расписанию
│  └─ index.ts   fetch + scheduled
├─ schema.sql    схема D1
└─ wrangler.jsonc

src/             альтернатива: серверная версия для VPS (Node + SQLite)
├─ api/          HTTP: маршруты панели, проверка initData, статика
├─ bot/          команды бота, форматирование ответов
├─ cli/          одноразовый опрос для внешнего планировщика
├─ db/           открытие SQLite и схема
├─ pipeline/     фильтры и замены
├─ publish/      отправка в Telegram
├─ scheduler/    поллер по интервалам
├─ sources/      адаптеры VK, Reddit, RSS
├─ config.ts
└─ index.ts

web/             Mini App: React + Vite (опционально, только для VPS)
docs/API.md      контракт HTTP API
```

## Внешний планировщик вместо демона

Если не нужен постоянно живущий процесс:

```bash
pnpm run poll
```

Скрипт делает один проход по всем включённым источникам и выходит. База должна лежать на постоянном диске — на эфемерных раннерах она не выживет.

## Лицензия

MIT
