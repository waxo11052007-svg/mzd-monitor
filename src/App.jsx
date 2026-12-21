import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { loadMzdStations, filterStations } from './stations.js';
import {
  fetchCppkAlerts, loadManualAlerts, addManualAlert, removeManualAlert
} from './alerts.js';

const API_KEY = import.meta.env.VITE_YANDEX_API_KEY || '';
const API = 'https://api.rasp.yandex-net.ru/v3.0';

const trainIcon = new L.DivIcon({
  className: 'train-marker',
  html: `<div style="background:#e63946;width:14px;height:14px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 6px #e63946;"></div>`,
  iconSize: [14, 14], iconAnchor: [7, 7]
});
const selectedIcon = new L.DivIcon({
  className: 'train-marker-selected',
  html: `<div style="background:#4ade80;width:16px;height:16px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 10px #4ade80;"></div>`,
  iconSize: [16, 16], iconAnchor: [8, 8]
});

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length > 1) map.fitBounds(points, { padding: [40, 40] });
  }, [points, map]);
  return null;
}

function StationSelect({ label, stations, value, onChange, placeholder }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const filtered = useMemo(() => filterStations(stations, query), [stations, query]);
  const selected = stations.find(s => s.code === value);

  return (
    <div style={{ position: 'relative' }}>
      <label>{label}</label>
      <input
        value={selected ? selected.title : query}
        onChange={e => { setQuery(e.target.value); onChange(''); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder || 'Поиск станции…'}
      />
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 2000,
          background: '#2a2a3c', border: '1px solid #444', borderRadius: 6,
          maxHeight: 260, overflowY: 'auto', marginTop: 4
        }}>
          {filtered.length === 0 && (
            <div style={{ padding: 8, fontSize: 12, color: '#888' }}>Ничего не найдено</div>
          )}
          {filtered.map(s => (
            <div
              key={s.code}
              onMouseDown={() => { onChange(s.code); setQuery(''); setOpen(false); }}
              style={{ padding: '6px 8px', fontSize: 12, cursor: 'pointer', borderBottom: '1px solid #333' }}
              onMouseEnter={e => e.currentTarget.style.background = '#3a3a55'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
              <div style={{ color: '#fff' }}>{s.title}</div>
              <div style={{ color: '#888', fontSize: 10 }}>{s.code}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [stations, setStations] = useState([]);
  const [stationsLoading, setStationsLoading] = useState(false);
  const [fromCode, setFromCode] = useState('');
  const [toCode, setToCode] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [trains, setTrains] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [stationsCache, setStationsCache] = useState({});
  const [alerts, setAlerts] = useState([]);
  const [manualAlerts, setManualAlerts] = useState(loadManualAlerts());
  const [newAlert, setNewAlert] = useState({ title: '', text: '' });
  const stationsLoaded = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (stationsLoaded.current || !API_KEY) return;
    stationsLoaded.current = true;
    setStationsLoading(true);
    loadMzdStations(API_KEY)
      .then(list => {
        setStations(list);
        const map = {};
        list.forEach(s => { map[s.code] = [s.lat, s.lng]; });
        setStationsCache(map);
      })
      .catch(e => setError('Станции: ' + e.message))
      .finally(() => setStationsLoading(false));
  }, []);

  const loadAlerts = async () => {
    const a = await fetchCppkAlerts();
    setAlerts(a);
  };
  useEffect(() => { loadAlerts(); }, []);

  const search = async () => {
    if (!API_KEY) { setError('Нет API-ключа'); return; }
    if (!fromCode || !toCode) { setError('Выберите станции'); return; }
    setLoading(true); setError('');
    try {
      const url = `${API}/search/?apikey=${API_KEY}&from=${fromCode}&to=${toCode}&transport_types=suburban&date=${date}&format=json&limit=100`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      const segments = data.segments || [];
      const byThread = {};
      segments.forEach(seg => {
        const t = seg.thread;
        if (!t?.uid) return;
        if (!byThread[t.uid]) {
          byThread[t.uid] = {
            uid: t.uid, number: t.number, title: t.title,
            carrier: t.carrier?.title, segments: []
          };
        }
        byThread[t.uid].segments.push(seg);
      });
      Object.values(byThread).forEach(th => {
        th.segments.sort((a, b) => new Date(a.departure) - new Date(b.departure));
      });
      setTrains(Object.values(byThread));
      setSelected(null);
    } catch (e) {
      setError('Ошибка: ' + e.message);
    } finally { setLoading(false); }
  };

  const positionOf = (thread) => {
    const segs = thread.segments;
    if (!segs.length) return null;
    const t = now;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const dep = new Date(s.departure).getTime();
      const arr = new Date(s.arrival).getTime();
      if (t >= dep && t <= arr) {
        const fromCoord = stationsCache[s.from?.codes?.yandex_code] ||
          (s.from?.station?.codes?.yandex_code && stationsCache[s.from.station.codes.yandex_code]);
        const toCoord = stationsCache[s.to?.codes?.yandex_code] ||
          (s.to?.station?.codes?.yandex_code && stationsCache[s.to.station.codes.yandex_code]);
        if (fromCoord && toCoord) {
          const progress = (t - dep) / Math.max(arr - dep, 1);
          return {
            pos: [
              fromCoord[0] + (toCoord[0] - fromCoord[0]) * progress,
              fromCoord[1] + (toCoord[1] - fromCoord[1]) * progress
            ],
            segment: s, progress
          };
        }
        return null;
      }
    }
    return null;
  };

  const selectedPath = useMemo(() => {
    if (!selected) return [];
    const pts = [];
    selected.segments.forEach(s => {
      const f = stationsCache[s.from?.codes?.yandex_code];
      const to = stationsCache[s.to?.codes?.yandex_code];
      if (f && to) { pts.push(f, to); }
    });
    return pts;
  }, [selected, stationsCache]);

  const liveTrains = useMemo(() => {
    return trains.map(th => ({ thread: th, pos: positionOf(th) })).filter(x => x.pos);
  }, [trains, now, stationsCache]);

  useEffect(() => {
    if (!selected && liveTrains.length) setSelected(liveTrains[0].thread);
  }, [liveTrains, selected]);

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>🚆 МЖД Монитор</h1>

        {stationsLoading && <div style={{ fontSize: 12, color: '#888' }}>Загрузка станций МЖД…</div>}
        <StationSelect
          label={`Откуда (станций: ${stations.length})`}
          stations={stations}
          value={fromCode}
          onChange={setFromCode}
          placeholder="Например: Москва"
        />
        <StationSelect
          label="Куда"
          stations={stations}
          value={toCode}
          onChange={setToCode}
          placeholder="Например: Химки"
        />
        <div>
          <label>Дата</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <button onClick={search} disabled={loading}>
          {loading ? 'Загрузка…' : 'Найти электрички'}
        </button>
        {error && <div style={{ color: '#ff6b6b', fontSize: 12 }}>{error}</div>}

        <div className="train-list">
          <label>Найдено: {trains.length} | В пути: {liveTrains.length}</label>
          {liveTrains.map(({ thread, pos }) => (
            <div
              key={thread.uid}
              className={'train-item' + (selected?.uid === thread.uid ? ' selected' : '')}
              onClick={() => setSelected(thread)}
            >
              <div className="num">№ {thread.number} {thread.title}</div>
              <div className="time">{pos.segment.from?.title} → {pos.segment.to?.title}</div>
            </div>
          ))}
          {!liveTrains.length && trains.length > 0 && (
            <div style={{ fontSize: 12, color: '#888' }}>Сейчас нет поездов в пути</div>
          )}
        </div>

        <hr style={{ borderColor: '#333', margin: '8px 0' }} />

        <div>
          <label style={{ fontWeight: 700, color: '#fff' }}>⚠️ Отмены / изменения</label>
          <div style={{ fontSize: 11, color: '#888', marginBottom: 6 }}>
            Парсинг ЦППК (не офиц.) + ручной ввод
          </div>
          <button onClick={loadAlerts} style={{ background: '#555', marginBottom: 6 }}>
            Обновить уведомления ЦППК
          </button>

          {alerts.map((a, i) => (
            <div key={i} style={{
              background: '#3a2020', borderRadius: 6, padding: 6,
              fontSize: 11, marginBottom: 4, borderLeft: '3px solid #f59e0b'
            }}>
              <a href={a.url} target="_blank" rel="noreferrer"
                 style={{ color: '#fbbf24', textDecoration: 'none' }}>
                {a.title}
              </a>
              <div style={{ color: '#888', fontSize: 10 }}>{a.source}</div>
            </div>
          ))}

          <div style={{ marginTop: 8 }}>
            <label>Ручное уведомление</label>
            <input
              placeholder="Заголовок (напр. Отмена №6123)"
              value={newAlert.title}
              onChange={e => setNewAlert({ ...newAlert, title: e.target.value })}
              style={{ marginBottom: 4 }}
            />
            <input
              placeholder="Описание / период"
              value={newAlert.text}
              onChange={e => setNewAlert({ ...newAlert, text: e.target.value })}
              style={{ marginBottom: 4 }}
            />
            <button
              onClick={() => {
                if (!newAlert.title.trim()) return;
                const list = addManualAlert(newAlert);
                setManualAlerts(list);
                setNewAlert({ title: '', text: '' });
              }}
              style={{ background: '#0ea5e9' }}
            >
              Добавить
            </button>
          </div>

          {manualAlerts.map(a => (
            <div key={a.id} style={{
              background: '#202a3a', borderRadius: 6, padding: 6,
              fontSize: 11, marginTop: 4, borderLeft: '3px solid #0ea5e9'
            }}>
              <div style={{ color: '#fff' }}>{a.title}</div>
              {a.text && <div style={{ color: '#aaa', fontSize: 10 }}>{a.text}</div>}
              <button
                onClick={() => setManualAlerts(removeManualAlert(a.id))}
                style={{ background: 'transparent', color: '#ff6b6b', fontSize: 10, padding: 0, marginTop: 2 }}
              >
                Удалить
              </button>
            </div>
          ))}
        </div>
      </aside>

      <div className="map-wrap">
        <MapContainer center={[55.7558, 37.6173]} zoom={9}>
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; OpenStreetMap contributors'
          />
          <TileLayer
            url="https://tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png"
            attribution='&copy; OpenRailwayMap'
            zIndex={2} opacity={0.6}
          />
          {selectedPath.length > 1 && (
            <Polyline positions={selectedPath} pathOptions={{ color: '#4ade80', weight: 3, opacity: 0.8 }} />
          )}
          {liveTrains.map(({ thread, pos }) => (
            <Marker
              key={thread.uid}
              position={pos.pos}
              icon={selected?.uid === thread.uid ? selectedIcon : trainIcon}
            >
              <Popup>
                <b>№ {thread.number}</b><br />
                {thread.title}<br />
                {pos.segment.from?.title} → {pos.segment.to?.title}<br />
                Прогресс: {(pos.progress * 100).toFixed(0)}%
              </Popup>
            </Marker>
          ))}
          {selected && selectedPath.length > 1 && <FitBounds points={selectedPath} />}
        </MapContainer>

        <div className="legend">
          <div><span className="dot" style={{ background: '#e63946' }}></span>Поезд в пути (расчётно)</div>
          <div><span className="dot" style={{ background: '#4ade80' }}></span>Выбранный поезд</div>
          <div style={{ color: '#888', marginTop: 4 }}>Позиция — расчёт по расписанию, не GPS</div>
        </div>

        <div className="status-bar">
          Обновлено: {new Date(now).toLocaleTimeString('ru-RU')} · Расчёт по расписанию
        </div>
      </div>
    </div>
  );
}
