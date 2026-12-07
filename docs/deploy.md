# Деплой

## Клієнт — GitHub Pages

Збирається й публікується автоматично з `main` (`.github/workflows/deploy-client.yml`).
Адреса сервера записана в `apps/client/src/net.ts` (`HOSTED_SERVER_URL` = `wss://crystal-gamers-server.onrender.com`).
Її можна перевизначити змінною репозиторію `SERVER_URL` (Settings → Secrets and variables → Actions → Variables).
На `localhost` клієнт завжди йде на локальний сервер.

## Сервер — Render Free

Описаний у `render.yaml` (Blueprint). Перше налаштування (один раз):

1. Зайти на render.com через GitHub-акаунт.
2. New → Blueprint → вибрати репозиторій `crystal-gamers` → Apply.
3. Дочекатися деплою, відкрити `https://<назва>.onrender.com/health` — має бути `{"ok":true,...}`.
4. Якщо адреса інша — оновити `HOSTED_SERVER_URL` у `apps/client/src/net.ts`.

Зараз Blueprint підключено як **публічний репозиторій** (застосунок Render на GitHub встановити не вдалося), тому після змін у сервері треба натиснути **Manual Deploy → Deploy latest commit** на сторінці сервісу в Render.

Коли GitHub-акаунт буде підключено до Render, сервер оновлюватиметься сам після злиття в `main` (якщо змінилися `apps/server`, `packages/shared` чи lock-файл).

## Свій сервер — Docker + nginx

Один контейнер віддає і гру (зібраний клієнт), і ігровий сервер на одному порту. Клієнт зібраний із `VITE_SERVER_URL=same-origin`, тобто підключається до того сайту, з якого його відкрили: домен у збірку вписувати не треба.

Збирає все не сервер, а комп'ютер розробника: `make build` (потрібен pnpm) кладе готові файли в теку `build/` — `index.js` (сервер, esbuild зібрав його з усіма залежностями, `build.mjs --standalone`) і `public/` (клієнт). Теку `build/` **комітимо в git**. Сервер робить лише `git pull` і копіює `build/` в образ — без Node, pnpm і компіляції, це кілька секунд.

- `Dockerfile`: один шар на `oven/bun` distroless, який копіює `build/`. У ньому немає shell і `node_modules`, лише bun і готові файли. `.dockerignore` пропускає в Docker тільки `build/`.
- `compose.yaml`: відкриває порт тільки на `127.0.0.1` (типово 2567), тож ззовні до контейнера можна дістатися лише через nginx. Стан здоров'я перевіряє сам bun через `/health`.
- `Makefile`: `make help` показує всі команди.

Випуск нової версії:

```bash
# на своєму комп'ютері
make build                       # зібрати клієнт і сервер у build/
git add build && git commit -m "build: update deploy bundle"   # і в main через PR
# на сервері
make deploy                      # git pull → образ із build/ → перезапуск → /health
```

Якщо змінили код, але забули `make build`, сервер розгорне стару збірку з `build/`.

Перший запуск на сервері (потрібні Docker із compose, git і make; pnpm не потрібен):

```bash
git clone https://github.com/Vjutsy/crystal-gamers.git && cd crystal-gamers
make up             # спакувати build/ в образ і запустити (PORT=3000 make up — інший порт)
make health         # {"ok":true,...}
```

`make up` щоразу перепаковує образ із поточної `build/` (Docker бере незмінні шари з кешу). Решта команд: `make logs`, `make ps`, `make down`, `make playtest-log` (рядки `PLAYTEST` → `playtest.log`, далі `pnpm --filter @cg/server report playtest.log -o report.html`).

nginx на хості (HTTPS налаштовується як для будь-якого іншого сайту). Головне — пропустити WebSocket:

```nginx
server {
    server_name game.example.com;
    # listen 443 ssl; ssl_certificate ...;

    location / {
        proxy_pass http://127.0.0.1:2567;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 1h;   # a game session is one long WebSocket
    }
}
```

Кімнати живуть у пам'яті, тому під час `make deploy` гравців, які саме грають, відключить. Оновлюй сервер, коли ніхто не грає.

## Перевірка навантаження

```
pnpm --filter @cg/server bench                         # локально
pnpm --filter @cg/server bench wss://<назва>.onrender.com 30   # на хостингу
```
4 боти бігають 30 с, потім показується час тіку з `/health`: `avgMs`, `p99Ms`, `maxMs`.
Бюджет — 16.7 мс на тік (60 Гц); `p99Ms` має бути значно менше.

Безкоштовний план засинає після ~15 хв без відвідувачів і прокидається до хвилини — лобі показує це гравцям.
