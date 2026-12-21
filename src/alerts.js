const CPPK_NEWS_URL = 'https://www.central-ppk.ru/new/press/news/';

export async function fetchCppkAlerts() {
  try {
    const proxy = 'https://api.allorigins.win/raw?url=';
    const r = await fetch(proxy + encodeURIComponent(CPPK_NEWS_URL));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const html = await r.text();

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const links = Array.from(doc.querySelectorAll('a'));
    const keywords = /отмен|изменен|ремонт|закрыт|ограничен|расписан/i;

    const alerts = [];
    const seen = new Set();
    links.forEach(a => {
      const text = (a.textContent || '').trim();
      const href = a.getAttribute('href') || '';
      if (text.length > 15 && keywords.test(text) && !seen.has(text)) {
        seen.add(text);
        alerts.push({
          title: text,
          url: href.startsWith('http') ? href : `https://www.central-ppk.ru${href}`,
          source: 'ЦППК (парсинг)',
          fetchedAt: new Date().toISOString()
        });
      }
    });
    return alerts.slice(0, 20);
  } catch (e) {
    console.warn('fetchCppkAlerts failed:', e);
    return [];
  }
}

const MANUAL_KEY = 'mzd_manual_alerts';

export function loadManualAlerts() {
  try {
    return JSON.parse(localStorage.getItem(MANUAL_KEY) || '[]');
  } catch { return []; }
}

export function saveManualAlerts(list) {
  localStorage.setItem(MANUAL_KEY, JSON.stringify(list));
}

export function addManualAlert(alert) {
  const list = loadManualAlerts();
  list.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    ...alert,
    source: 'Ручной ввод',
    fetchedAt: new Date().toISOString()
  });
  saveManualAlerts(list);
  return list;
}

export function removeManualAlert(id) {
  const list = loadManualAlerts().filter(a => a.id !== id);
  saveManualAlerts(list);
  return list;
}
