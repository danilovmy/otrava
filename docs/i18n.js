// Interface language: ?lang=en|de|ru, then the saved choice, then the browser language. English by default.
// t('English text') returns the translation; tf('… {n} …', {n: 5}) also fills in values.
// Elements with data-t="English text" get translated by i18nApply(); it also adds the flag switch (top right).
(function () {
  const D = {
    ru: {
      'Otrava — tracks': 'Otrava — треки', 'Otrava — runs': 'Otrava — пробежки', 'Otrava — workout': 'Otrava — тренировка',
      'Loading…': 'Загрузка…', 'follow the point': 'следовать за точкой', 'Finished tracks': 'Завершённые треки',
      'all runs →': 'все пробежки →', 'Data:': 'Данные:', 'your GitHub token (faster)': 'свой токен GitHub (быстрее)',
      'GitHub API limit reached, resuming at ': 'Лимит GitHub API исчерпан, продолжу в ',
      'km': 'км', '/km': '/км', 'km/h': 'км/ч', 'bpm': 'уд/мин', 'm': 'м',
      '{n} s ago': '{n} с назад', '{n} min ago': '{n} мин назад',
      'No active track': 'Нет активного трека', 'Recording': 'Идёт запись', 'Recording, last data ': 'Запись идёт, последние данные ',
      'Last track finished': 'Последний трек завершён', ' · updated ': ' · обновлено ',
      'Distance': 'Дистанция', 'Time': 'Время', 'Heart rate': 'Пульс', 'Avg HR': 'Ср. пульс', 'Max HR': 'Макс. пульс',
      'Pace': 'Темп', 'Speed': 'Скорость', 'Moving time': 'В движении', 'Elevation gain': 'Набор высоты', 'Gain': 'Набор',
      'Max speed': 'Макс. скорость', 'None yet': 'Пока нет', 'Error: ': 'Ошибка: ', 'updates every {n} s': 'обновление раз в {n} с',
      'GitHub token (read-only; stored in this browser). Empty — remove.': 'GitHub token (только чтение; хранится в этом браузере). Пусто — удалить.',
      '← All runs': '← Все пробежки', 'speed': 'скорость', 'heart rate': 'пульс',
      'speed threshold': 'порог скорости', 'heart rate threshold': 'порог пульса',
      ' (rate limit, try again later)': ' (лимит запросов, попробуйте позже)',
      'Map by threshold': 'Карта по порогу', 'above': 'выше', 'below': 'ниже', 'of points': 'точек',
      'No heart rate recorded': 'Пульс не записан', 'No data': 'Нет данных', 'L': 'К', 'delete': 'удалить',
      'before L1': 'до К1', 'after End': 'после End', 'Laps: ': 'Круги: ', '(found automatically)': '(найдены автоматически)',
      '＋ marker at selected point': '＋ маркер в выбранной точке', 'restore auto': 'вернуть авто',
      'drag flags L1…End to move, × to delete; grey — outside laps; click a row to highlight a lap':
        'флажки К1…End тянуть — сдвинуть, × — удалить; серое — вне кругов; строка — подсветить круг',
      'max': 'макс', 'No track given (?id=…)': 'Не указан трек (?id=…)', 'Track not found': 'Трек не найден',
      'Track has no GPS points': 'В треке нет GPS-точек', 'Runs': 'Пробежки', 'Live track →': 'Live-трек →',
      '← Newer': '← Новее', 'Older →': 'Старее →', 'Details →': 'Детально →', 'No GPS points': 'Нет GPS-точек',
      'No saved runs yet.': 'Пока нет сохранённых пробежек.', 'total': 'всего',
    },
    de: {
      'Otrava — tracks': 'Otrava — Tracks', 'Otrava — runs': 'Otrava — Läufe', 'Otrava — workout': 'Otrava — Training',
      'Loading…': 'Lädt…', 'follow the point': 'Punkt folgen', 'Finished tracks': 'Abgeschlossene Tracks',
      'all runs →': 'alle Läufe →', 'Data:': 'Daten:', 'your GitHub token (faster)': 'eigenes GitHub-Token (schneller)',
      'GitHub API limit reached, resuming at ': 'GitHub-API-Limit erreicht, weiter um ',
      'km': 'km', '/km': '/km', 'km/h': 'km/h', 'bpm': 'S/min', 'm': 'm',
      '{n} s ago': 'vor {n} s', '{n} min ago': 'vor {n} min',
      'No active track': 'Kein aktiver Track', 'Recording': 'Aufnahme läuft', 'Recording, last data ': 'Aufnahme läuft, letzte Daten ',
      'Last track finished': 'Letzter Track beendet', ' · updated ': ' · aktualisiert ',
      'Distance': 'Distanz', 'Time': 'Zeit', 'Heart rate': 'Puls', 'Avg HR': 'Ø Puls', 'Max HR': 'Max. Puls',
      'Pace': 'Pace', 'Speed': 'Tempo', 'Moving time': 'In Bewegung', 'Elevation gain': 'Höhenmeter', 'Gain': 'Anstieg',
      'Max speed': 'Max. Tempo', 'None yet': 'Noch keine', 'Error: ': 'Fehler: ', 'updates every {n} s': 'Aktualisierung alle {n} s',
      'GitHub token (read-only; stored in this browser). Empty — remove.': 'GitHub-Token (nur Lesen; bleibt in diesem Browser). Leer — löschen.',
      '← All runs': '← Alle Läufe', 'speed': 'Tempo', 'heart rate': 'Puls',
      'speed threshold': 'Tempo-Schwelle', 'heart rate threshold': 'Puls-Schwelle',
      ' (rate limit, try again later)': ' (Anfragelimit, später erneut versuchen)',
      'Map by threshold': 'Karte nach Schwelle', 'above': 'darüber', 'below': 'darunter', 'of points': 'der Punkte',
      'No heart rate recorded': 'Kein Puls aufgezeichnet', 'No data': 'Keine Daten', 'L': 'R', 'delete': 'löschen',
      'before L1': 'vor R1', 'after End': 'nach End', 'Laps: ': 'Runden: ', '(found automatically)': '(automatisch erkannt)',
      '＋ marker at selected point': '＋ Marker am gewählten Punkt', 'restore auto': 'Automatik wiederherstellen',
      'drag flags L1…End to move, × to delete; grey — outside laps; click a row to highlight a lap':
        'Fähnchen R1…End ziehen — verschieben, × — löschen; grau — außerhalb der Runden; Zeile — Runde hervorheben',
      'max': 'max', 'No track given (?id=…)': 'Kein Track angegeben (?id=…)', 'Track not found': 'Track nicht gefunden',
      'Track has no GPS points': 'Track hat keine GPS-Punkte', 'Runs': 'Läufe', 'Live track →': 'Live-Track →',
      '← Newer': '← Neuer', 'Older →': 'Älter →', 'Details →': 'Details →', 'No GPS points': 'Keine GPS-Punkte',
      'No saved runs yet.': 'Noch keine gespeicherten Läufe.', 'total': 'gesamt',
    },
  };
  const LANGS = ['en', 'de', 'ru'];
  const q = new URLSearchParams(location.search).get('lang');
  let saved = null;
  try { if (q) localStorage.setItem('otrava-lang', q); saved = localStorage.getItem('otrava-lang'); } catch (e) {}
  let L = (q || saved || navigator.language || 'en').slice(0, 2).toLowerCase();
  if (!LANGS.includes(L)) L = 'en';
  window.LANG = L;
  window.LOCALE = { en: 'en-GB', de: 'de-DE', ru: 'ru-RU' }[L];
  window.t = s => (D[L] && D[L][s]) || s;
  window.tf = (s, o) => t(s).replace(/\{(\w+)\}/g, (_, k) => o[k]);
  window.i18nApply = () => {
    document.documentElement.lang = L;
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-t-title]').forEach(e => { e.title = t(e.dataset.tTitle); });
    document.querySelectorAll('[data-t-aria]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.tAria)); });
    const sw = document.createElement('div');
    sw.style.cssText = 'position:fixed;right:8px;top:8px;z-index:2000;font:12px system-ui,sans-serif;background:rgba(255,255,255,.9);border-radius:6px;padding:3px 6px;box-shadow:0 1px 3px rgba(0,0,0,.25)';
    const FLAG = { en: '🇬🇧', de: '🇩🇪', ru: '🇷🇺' };
    sw.innerHTML = LANGS.map(x => `<a href="#" data-lang="${x}" title="${x.toUpperCase()}" style="color:inherit;text-decoration:none;`
      + (x === L ? 'font-weight:bold' : 'opacity:.55') + `">${FLAG[x]} ${x.toUpperCase()}</a>`).join(' ');
    sw.addEventListener('click', ev => {
      const a = ev.target.closest && ev.target.closest('[data-lang]'), x = a && a.dataset.lang;
      if (!x) return;
      ev.preventDefault();
      try { localStorage.setItem('otrava-lang', x); } catch (e) {}
      const u = new URL(location.href); u.searchParams.delete('lang'); location.href = u.href;
    });
    document.body.appendChild(sw);
  };
})();
