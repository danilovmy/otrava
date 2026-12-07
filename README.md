# Otrava — пульс + live GPS без Google-сервисов

Две части, без внешних зависимостей (нужен только Node.js 18+):

- **Приложение для телефона (PWA)** — `server/public/app/`. Открывается в браузере, ставится на рабочий стол.
  - нагрудный пульсометр по Bluetooth (Polar H10/H9/H7, Verity Sense, Garmin HRM, Wahoo и любой со стандартным BLE Heart Rate), автопереподключение;
  - GPS телефона, дистанция, темп, скорость; голосом объявляет каждый километр;
  - шаги и каденс по акселерометру телефона;
  - метроном (клик/бип/дерево, 60–240 уд/мин) и музыка из файлов телефона — скорость подгоняется под нужный темп, если указать BPM песни;
  - предупреждения о верхнем/нижнем пределе пульса: вибрация, сигнал, голос; повтор каждые 20 с, пока пульс вне зоны;
  - точки сначала копятся на телефоне и отправляются на сервер каждые 5 с; если сети нет — уйдут позже.
- **Сервер** — `server/server.js`: принимает данные, хранит каждую тренировку (`server/data/*.jsonl`) и показывает live-страницу `/` с картой, пульсом, графиком, дистанцией, темпом, шагами.

## Запуск

```bash
cd server
INGEST_TOKEN=придумай-длинный-пароль VIEW_KEY=ключ-для-просмотра PORT=8080 node server.js
```

Windows PowerShell:

```powershell
cd server
$env:INGEST_TOKEN="придумай-длинный-пароль"; $env:VIEW_KEY="ключ-для-просмотра"; node server.js
```

- Телефон: `https://ваш-домен/app/` → в «Сервер» вписать токен (`INGEST_TOKEN`).
- Просмотр: `https://ваш-домен/?key=ключ-для-просмотра` (если `VIEW_KEY` не задан — без ключа).

### HTTPS обязателен
GPS и Bluetooth в браузере работают только по HTTPS. Варианты:

1. **VPS + Caddy** (сертификат сам): файл `Caddyfile`
   ```
   otrava.example.com {
       reverse_proxy localhost:8080
   }
   ```
2. **Быстро с домашнего компьютера**: `cloudflared tunnel --url http://localhost:8080` — выдаст временный адрес `https://….trycloudflare.com`.

## Телефон Huawei без Google-сервисов

- Нужен браузер на Chromium с Web Bluetooth: **Chrome, Edge или Opera** (ставятся APK-файлом или из AppGallery, Google-сервисы для этого не нужны). Встроенный Huawei Browser Bluetooth-пульсометр, скорее всего, не увидит — приложение напишет об этом в «Журнале».
- Открой `https://ваш-домен/app/` → меню браузера → «Добавить на главный экран».
- Разреши геолокацию и Bluetooth (на Android 11 для Bluetooth-поиска также должна быть включена геолокация).
- Пульсометр **не** подключай в системных настройках Bluetooth — подключай кнопкой в приложении.
- **Главное ограничение PWA**: при выключенном экране или свёрнутом приложении браузер приостанавливает GPS и датчики. Поэтому во время тренировки приложение держит экран включённым (Wake Lock). Убавь яркость. Также в настройках батареи Huawei отключи для браузера «Автоматическое управление» (разреши работу в фоне).
  Если нужно писать трек с выключенным экраном, следующим шагом можно сделать нативную Android-обёртку (APK без Google-сервисов, GPS через системный LocationManager) — сервер останется тем же.

## API

`POST /api/ingest` с заголовком `Authorization: Bearer <INGEST_TOKEN>`:

```json
{ "session": "20261206-ab12", "name": "Пробежка", "ended": false,
  "samples": [{ "t": 1765000000000, "lat": 48.2, "lon": 16.37, "acc": 5, "alt": 180, "spd": 3.1,
                "hr": 142, "steps": 1234, "cad": 172 }] }
```

`GET /api/sessions`, `GET /api/sessions/<id>`, `GET /api/stream` (Server-Sent Events) — с `?key=` если задан `VIEW_KEY`.

## Вариант без сервера: GitHub-репозиторий как хранилище

Приложение OpenTracks-Otrava ([релизы](https://github.com/danilovmy/OpenTracks/releases), [сборка](https://github.com/danilovmy/OpenTracks/blob/otrava-live/BUILD_OTRAVA.md)) умеет коммитить трек в ветку `data` этого репозитория:
Настройки → Public API → «Otrava GitHub sink»: репозиторий `danilovmy/otrava`, ветка `data`, токен (fine-grained, только этот репо, *Contents: Read and write*), интервал 15 с.

Просмотр: https://danilovmy.github.io/otrava/active_tracks.html — активный трек обновляется без перезагрузки, ниже список завершённых треков со статистикой.
Все сохранённые пробежки (по 20 на странице, новые сверху): https://danilovmy.github.io/otrava/tracks.html
Другой репозиторий: `active_tracks.html?repo=owner/name&branch=data`.

Формат данных в ветке `data`: `live/active.json` (какой трек пишется), `live/<id>/<n>.json` (куски точек), `tracks/<id>.json`, `tracks/index.json`.
