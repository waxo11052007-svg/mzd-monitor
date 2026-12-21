const API = 'https://api.rasp.yandex-net.ru/v3.0';

export async function loadMzdStations(apiKey) {
  const r = await fetch(`${API}/stations_list/?apikey=${apiKey}&format=json`);
  if (!r.ok) throw new Error(`stations_list HTTP ${r.status}`);
  const data = await r.json();

  const out = [];
  const walk = (obj) => {
    if (!obj) return;
    if (Array.isArray(obj)) { obj.forEach(walk); return; }
    if (typeof obj !== 'object') return;

    if (obj.codes?.yandex_code && obj.title && obj.latitude && obj.longitude) {
      const type = obj.station_type || obj.transport_type || '';
      if (/train|suburban|station|platform/i.test(type) || obj.transport_type === 'train') {
        out.push({
          code: obj.codes.yandex_code,
          title: obj.title,
          lat: obj.latitude,
          lng: obj.longitude,
          type: obj.station_type || ''
        });
      }
    }
    Object.values(obj).forEach(walk);
  };
  walk(data);

  const seen = new Set();
  const unique = out.filter(s => {
    if (seen.has(s.code)) return false;
    seen.add(s.code);
    return true;
  });

  unique.sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  return unique;
}

export function filterStations(stations, query) {
  const q = query.trim().toLowerCase();
  if (!q) return stations.slice(0, 100);
  return stations.filter(s => s.title.toLowerCase().includes(q)).slice(0, 100);
}
