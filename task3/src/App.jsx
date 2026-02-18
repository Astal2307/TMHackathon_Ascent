import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Polyline,
  CircleMarker,
  Tooltip,
  Popup,
  useMapEvents,
  useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './App.css';

/* -------------------- Settings -------------------- */

const UI = {
  maxDepotsInList: 20,
  maxBranchesList: 14,
  maxTopLocosList: 20,
  maxLabelStations: 14,

  stationMarkersDefaultMinVisits: 10,
  stationMarkersMaxStations: 800,

  visitsUrlCandidates: ['locomotives_displacement.txt', 'visits.txt'],
  wearUrl: 'wear_data_train.txt',
};

/* -------------------- Palette -------------------- */

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}
function heatColor(ratio) {
  const r = clamp01(ratio);
  const hue = (1 - r) * 120;
  return `hsl(${hue}, 85%, 45%)`;
}

/* -------------------- Helpers -------------------- */

function normalizeId(x) {
  if (x === null || x === undefined) return '';
  return String(x).trim();
}
function safeParseFloat(x) {
  const v = Number.parseFloat(String(x ?? '').trim());
  return Number.isFinite(v) ? v : null;
}
function splitCols(line) {
  const s = String(line ?? '').replace(/^\uFEFF/, '').trim();
  if (!s) return [];
  if (s.includes('\t')) return s.split('\t');
  return s.split(/\s+/);
}
function uniqConsecutive(arr) {
  const out = [];
  let prev = null;
  for (const x of arr) {
    if (x !== prev) out.push(x);
    prev = x;
  }
  return out;
}

function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function findTurnaroundIndex(seq) {
  for (let i = 1; i < seq.length - 1; i++) {
    if (seq[i - 1] === seq[i + 1]) return i;
  }
  return -1;
}

function extractOutboundPath(seq, depotId, stations) {
  if (!seq || seq.length === 0) return [];

  const t = findTurnaroundIndex(seq);
  if (t >= 0) return seq.slice(0, t + 1);

  const depot = stations[depotId];
  if (depot && Number.isFinite(depot.lat) && Number.isFinite(depot.lng)) {
    let bestIdx = -1;
    let bestD = -1;
    for (let i = 0; i < seq.length; i++) {
      const st = stations[seq[i]];
      if (!st || !Number.isFinite(st.lat) || !Number.isFinite(st.lng)) continue;
      const d = distKm(depot.lat, depot.lng, st.lat, st.lng);
      if (d > bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) return seq.slice(0, bestIdx + 1);
  }

  return seq.slice();
}

function parseVisitDate(dtStr) {
  if (!dtStr) return NaN;
  const s = dtStr.trim();

  if (s.includes('T') && s.includes('-')) {
    const t = Date.parse(s);
    if (Number.isFinite(t)) return t;
  }

  const parts = s.split(/\s+/);
  if (parts.length >= 2) {
    const [datePart, timePart] = parts;
    const [dd, mm, yyyy] = datePart.split('.');
    const [hh, min] = timePart.split(':');
    const day = parseInt(dd, 10);
    const month = parseInt(mm, 10);
    const year = parseInt(yyyy, 10);
    const hour = parseInt(hh, 10);
    const minute = parseInt(min, 10);
    if ([day, month, year, hour, minute].every(Number.isFinite)) {
      return Date.UTC(year, month - 1, day, hour, minute);
    }
  }

  return NaN;
}

/* -------------------- Branch path expansion -------------------- */

/**
 * Для каждой ветки проверяем каждую пару соседних станций в маршруте.
 * Если обе станции встречаются в другой ветке и разделены хотя бы одной
 * промежуточной станцией, заменяем прямой сегмент на развёрнутый путь
 * из той ветки. Повторяем до стабилизации (макс. 5 итераций).
 */
function expandBranchPaths(branches) {
  let changed = true;
  let iter = 0;
  const MAX_ITER = 5;
  const MAX_PATH_LENGTH = 500; // Защита от слишком длинных путей

  while (changed && iter < MAX_ITER) {
    changed = false;
    iter++;

    for (let i = 0; i < branches.length; i++) {
      const path = branches[i].pathStationIds;
      const newPath = [path[0]];
      let modified = false;

      for (let j = 0; j < path.length - 1; j++) {
        const a = path[j];
        const b = path[j + 1];

        // Проверка на превышение лимита
        if (newPath.length >= MAX_PATH_LENGTH) {
          console.warn(`Path too long for branch ${branches[i].branchId}, stopping expansion`);
          newPath.push(...path.slice(j + 1));
          break;
        }

        if (a === b) {
          newPath.push(b);
          continue;
        }

        let bestSub = null;

        for (let k = 0; k < branches.length; k++) {
          if (k === i) continue;
          const otherPath = branches[k].pathStationIds;
          
          const posA = otherPath.indexOf(a);
          if (posA < 0) continue;
          const posB = otherPath.indexOf(b);
          if (posB < 0) continue;
          
          const gap = Math.abs(posB - posA);
          if (gap <= 1) continue;

          const lo = Math.min(posA, posB);
          const hi = Math.max(posA, posB);
          const sub = otherPath.slice(lo, hi + 1);
          if (posA > posB) sub.reverse();

          // Проверка: не создаёт ли подстановка циклы
          const subSet = new Set(sub.slice(1, -1)); // промежуточные станции
          const hasIntersection = newPath.some(stId => subSet.has(stId));
          if (hasIntersection) continue; // Пропускаем, если создаём цикл

          if (!bestSub || sub.length > bestSub.length) {
            bestSub = sub;
          }
        }

        if (bestSub && bestSub.length > 2) {
          // Дополнительная проверка длины
          if (newPath.length + bestSub.length - 1 > MAX_PATH_LENGTH) {
            newPath.push(b);
          } else {
            for (let m = 1; m < bestSub.length; m++) {
              newPath.push(bestSub[m]);
            }
            modified = true;
          }
        } else {
          newPath.push(b);
        }
      }

      if (modified) {
        const uniquePath = uniqConsecutive(newPath);
        branches[i].pathStationIds = uniquePath;
        branches[i].pathStationsSet = new Set(uniquePath);
        changed = true;
      }
    }
  }
}
/* -------------------- Streaming -------------------- */

async function fetchTextChecked(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const text = await res.text();
  const head = text.slice(0, 200).toLowerCase();
  if (head.includes('<!doctype') || head.includes('<html')) {
    throw new Error(`${url}: получен HTML вместо текста.`);
  }
  return text;
}
function validateHeader(url, headerCols, expectedAny) {
  const low = headerCols.map((x) => String(x).toLowerCase());
  const ok = expectedAny.some((need) => low.includes(need));
  if (!ok) {
    throw new Error(
      `${url}: заголовок не распознан.\nОжидалось: ${expectedAny.join(', ')}\nФактически: ${headerCols.join(' | ')}`,
    );
  }
}
async function streamTable(url, { expectedHeader, onRow }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);

  const reader = res.body?.getReader?.();
  if (!reader) {
    const text = await res.text();
    const lines = text.split(/\r?\n/);
    validateHeader(url, splitCols(lines[0] || ''), expectedHeader);
    for (let i = 1; i < lines.length; i++) {
      const ln = lines[i];
      if (!ln || !ln.trim()) continue;
      onRow(splitCols(ln));
      if (i % 20000 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return;
  }

  const decoder = new TextDecoder('utf-8');
  let buf = '';
  let headerDone = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);

      if (!headerDone) {
        validateHeader(url, splitCols(line), expectedHeader);
        headerDone = true;
        continue;
      }

      if (!line.trim()) continue;
      onRow(splitCols(line));
    }
  }

  buf += decoder.decode();
  if (buf.trim()) onRow(splitCols(buf.replace(/\r$/, '')));
}
async function firstAvailableTable(baseUrl, names, args) {
  let last = null;
  for (const name of names) {
    const url = new URL(name, baseUrl).toString();
    try {
      await streamTable(url, args);
      return url;
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('No files found');
}

/* -------------------- Stats -------------------- */

function medianOf(arr) {
  if (!arr || arr.length === 0) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  if (a.length % 2 === 1) return a[mid];
  return (a[mid - 1] + a[mid]) / 2;
}
function weightedMedian(pairs) {
  const a = (pairs || [])
    .filter((p) => Number.isFinite(p.v) && Number.isFinite(p.w) && p.w > 0)
    .slice()
    .sort((p, q) => p.v - q.v);
  if (a.length === 0) return null;

  let total = 0;
  for (const p of a) total += p.w;

  let cum = 0;
  const half = total / 2;
  for (const p of a) {
    cum += p.w;
    if (cum >= half) return p.v;
  }
  return a[a.length - 1].v;
}
function weightedMean(pairs) {
  let sw = 0;
  let sv = 0;
  for (const p of pairs || []) {
    if (!Number.isFinite(p.v) || !Number.isFinite(p.w) || p.w <= 0) continue;
    sw += p.w;
    sv += p.v * p.w;
  }
  if (sw <= 0) return null;
  return sv / sw;
}

function makeRobustScale(values, qLo = 0.05, qHi = 0.95) {
  const v = (values || []).filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (v.length === 0) return null;

  const pick = (p) => v[Math.max(0, Math.min(v.length - 1, Math.floor((v.length - 1) * p)))];
  let lo = pick(qLo);
  let hi = pick(qHi);

  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  if (hi < lo) [lo, hi] = [hi, lo];
  if (Math.abs(hi - lo) < 1e-12) return { lo: lo - 1e-9, hi: hi + 1e-9 };
  return { lo, hi };
}

/* -------------------- App -------------------- */

export default function App() {
  const baseUrl = useMemo(() => new URL(import.meta.env.BASE_URL || '/', window.location.href).toString(), []);

  const [fatal, setFatal] = useState(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [stations, setStations] = useState({});
  const [depots, setDepots] = useState([]);
  const [selectedDepot, setSelectedDepot] = useState('');

  const [showRailLayer, setShowRailLayer] = useState(false);

  const [depotQuery, setDepotQuery] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);

  const [selectedBranchIds, setSelectedBranchIds] = useState(new Set());

  const [mode, setMode] = useState('wear'); // 'wear' | 'pop'

  const [selectedLocoId, setSelectedLocoId] = useState('');
  const [locoQuery, setLocoQuery] = useState('');
  const [focusOnLoco, setFocusOnLoco] = useState(false);

  const [showStationPopularity, setShowStationPopularity] = useState(true);
  const [stationMinVisits, setStationMinVisits] = useState(String(UI.stationMarkersDefaultMinVisits));

  const visitsUrlRef = useRef(null);
  const wearByLocoRef = useRef(new Map());
  const analysisCacheRef = useRef(new Map());

  useEffect(() => {
    setSelectedLocoId('');
    setLocoQuery('');
    setFocusOnLoco(false);
  }, [selectedDepot]);

  /* ---------- Boot ---------- */
  useEffect(() => {
    const run = async () => {
      try {
        setFatal(null);
        setBootLoading(true);

        const stationsUrl = new URL('stations.txt', baseUrl).toString();
        const sText = await fetchTextChecked(stationsUrl);
        const sLines = sText.split(/\r?\n/);
        validateHeader(stationsUrl, splitCols(sLines[0] || ''), ['station', 'station_name']);

        const sMap = {};
        for (let i = 1; i < sLines.length; i++) {
          const ln = sLines[i];
          if (!ln || !ln.trim()) continue;
          const p = splitCols(ln);
          const id = normalizeId(p[0]);
          if (!id) continue;
          sMap[id] = {
            id,
            name: (p[1] ?? id).toString().trim() || id,
            lat: safeParseFloat(p[2]),
            lng: safeParseFloat(p[3]),
          };
        }
        setStations(sMap);

        const depotCounts = new Map();
        const visitsUrl = await firstAvailableTable(baseUrl, UI.visitsUrlCandidates, {
          expectedHeader: ['locomotive_series', 'locomotive_number', 'datetime', 'station', 'depo_station'],
          onRow: (p) => {
            if (p.length < 5) return;
            const depoStation = normalizeId(p[4]);
            if (!depoStation) return;
            depotCounts.set(depoStation, (depotCounts.get(depoStation) || 0) + 1);
          },
        });
        visitsUrlRef.current = visitsUrl;

        const depotsArr = Array.from(depotCounts.entries())
          .map(([id, countVisits]) => ({ id, countVisits, name: sMap[id]?.name || id }))
          .sort((a, b) => b.countVisits - a.countVisits)
          .slice(0, UI.maxDepotsInList);

        if (depotsArr.length === 0) throw new Error('Не найдено ни одного депо.');

        setDepots(depotsArr);
        setSelectedDepot(depotsArr[0]?.id || '');

        const wearUrl = new URL(UI.wearUrl, baseUrl).toString();
        const wearVals = new Map();
        await streamTable(wearUrl, {
          expectedHeader: ['wheel_id', 'locomotive_series', 'locomotive_number', 'depo', 'wear_intensity'],
          onRow: (p) => {
            if (p.length < 7) return;
            const series = (p[1] ?? '').trim();
            const num = (p[2] ?? '').trim();
            const wear = safeParseFloat(p[6]);
            if (!series || !num || wear == null) return;

            const locoId = `${series}_${num}`;
            let arr = wearVals.get(locoId);
            if (!arr) wearVals.set(locoId, (arr = []));
            arr.push(wear);
          },
        });

        const wearByLoco = new Map();
        for (const [locoId, arr] of wearVals.entries()) {
          const med = medianOf(arr);
          if (med == null) continue;
          wearByLoco.set(locoId, { wearMedian: med, wheelsCount: arr.length });
        }
        wearByLocoRef.current = wearByLoco;

        setBootLoading(false);
      } catch (e) {
        console.error(e);
        setFatal(String(e?.message || e));
        setBootLoading(false);
      }
    };
    run();
  }, [baseUrl]);

  /* ---------- Analyze depot ---------- */
  useEffect(() => {
    const run = async () => {
      if (!selectedDepot || !visitsUrlRef.current || bootLoading) return;
      if (!stations || Object.keys(stations).length === 0) return;

      const cached = analysisCacheRef.current.get(selectedDepot);
      if (cached) {
        setAnalysis(cached);
        setSelectedBranchIds(new Set(cached.branches.map((b) => b.branchId)));
        setAnalysisLoading(false);
        return;
      }

      setAnalysisLoading(true);
      try {
        const wearByLoco = wearByLocoRef.current;

        const locoMap = new Map();
        const stationVisitsDepot = new Map();

        await streamTable(visitsUrlRef.current, {
          expectedHeader: ['locomotive_series', 'locomotive_number', 'datetime', 'station', 'depo_station'],
          onRow: (p) => {
            if (p.length < 5) return;
            const series = (p[0] ?? '').trim();
            const num = (p[1] ?? '').trim();
            const dt = (p[2] ?? '').trim();
            const station = normalizeId(p[3]);
            const depo = normalizeId(p[4]);
            if (!series || !num || !dt || !station || !depo) return;
            if (depo !== selectedDepot) return;

            const t = parseVisitDate(dt);
            if (!Number.isFinite(t)) return;

            const locoId = `${series}_${num}`;
            let arr = locoMap.get(locoId);
            if (!arr) locoMap.set(locoId, (arr = []));
            arr.push({ t, station });

            stationVisitsDepot.set(station, (stationVisitsDepot.get(station) || 0) + 1);
          },
        });

        const segmentTraffic = new Map();
        const endStationCounts = new Map();
        const pathFreq = new Map();
        const locoTripsData = [];

        for (const [locoId, visitsArr] of locoMap.entries()) {
          visitsArr.sort((a, b) => a.t - b.t);

          const depotIdx = [];
          for (let i = 0; i < visitsArr.length; i++) if (visitsArr[i].station === selectedDepot) depotIdx.push(i);

          const tripStationSets = [];
          const stationCounts = new Map();

          for (let k = 0; k < depotIdx.length - 1; k++) {
            const a = depotIdx[k];
            const b = depotIdx[k + 1];
            if (b <= a + 1) continue;

            let seq = [];
            for (let i = a + 1; i <= b - 1; i++) seq.push(visitsArr[i].station);
            seq = uniqConsecutive(seq);
            if (seq.length === 0) continue;

            for (const st of seq) stationCounts.set(st, (stationCounts.get(st) || 0) + 1);

            const fullSeq = [selectedDepot, ...seq, selectedDepot];
            for (let i = 0; i < fullSeq.length - 1; i++) {
              const u = fullSeq[i];
              const v = fullSeq[i + 1];
              if (u === v) continue;
              const key = u < v ? `${u}-${v}` : `${v}-${u}`;
              segmentTraffic.set(key, (segmentTraffic.get(key) || 0) + 1);
            }

            const outbound = extractOutboundPath(seq, selectedDepot, stations);
            if (outbound.length === 0) continue;

            const endId = outbound[outbound.length - 1];
            endStationCounts.set(endId, (endStationCounts.get(endId) || 0) + 1);

            const pathKey = outbound.join('-');
            if (!pathFreq.has(endId)) pathFreq.set(endId, new Map());
            pathFreq.get(endId).set(pathKey, (pathFreq.get(endId).get(pathKey) || 0) + 1);

            tripStationSets.push(new Set(seq));
          }

          if (tripStationSets.length > 0) {
            locoTripsData.push({ locoId, tripStationSets, stationCounts, trips: tripStationSets.length });
          }
        }

        const endStations = Array.from(endStationCounts.entries())
          .map(([stationId, count]) => ({ stationId, count, name: stations[stationId]?.name || stationId }))
          .sort((a, b) => b.count - a.count);

        const branches = [];
        for (const t of endStations) {
          const pathsMap = pathFreq.get(t.stationId);
          if (!pathsMap) continue;

          let bestKey = null;
          let bestCount = 0;
          for (const [k, c] of pathsMap.entries()) {
            if (c > bestCount) {
              bestCount = c;
              bestKey = k;
            }
          }
          if (!bestKey) continue;

          const outStations = bestKey.split('-').filter(Boolean);
          const pathStationIds = [selectedDepot, ...outStations];

          let totalTrafficSum = 0;
          let segmentCount = 0;
          for (let i = 0; i < pathStationIds.length - 1; i++) {
            const u = pathStationIds[i];
            const v = pathStationIds[i + 1];
            const key = u < v ? `${u}-${v}` : `${v}-${u}`;
            const segT = segmentTraffic.get(key) || 0;
            totalTrafficSum += segT;
            segmentCount++;
          }
          const avgTraffic = segmentCount > 0 ? totalTrafficSum / segmentCount : 0;

          branches.push({
            branchId: `${selectedDepot}->${t.stationId}`,
            endStationId: t.stationId,
            endStationName: stations[t.stationId]?.name || t.stationId,
            pathStationIds,
            pathStationsSet: new Set(pathStationIds),
            tripsCount: Math.round(avgTraffic),
            endStationTrips: t.count,
          });
        }
        branches.sort((a, b) => b.tripsCount - a.tripsCount);

        /* ── Расширение путей: заполняем пропуски промежуточных станций ── */
        expandBranchPaths(branches);

        const branchWearPairs = new Map();
        const branchLocoSet = new Map();
        const locoStatsById = new Map();

        for (const ld of locoTripsData) {
          const branchTrips = new Map();

          for (const tripStations of ld.tripStationSets) {
            for (const br of branches) {
              let visited = false;
              for (const st of tripStations) {
                if (br.pathStationsSet.has(st)) {
                  visited = true;
                  break;
                }
              }
              if (visited) branchTrips.set(br.branchId, (branchTrips.get(br.branchId) || 0) + 1);
            }
          }

          let popularBranchId = null;
          let maxTrips = -1;
          for (const [bid, cnt] of branchTrips.entries()) {
            if (cnt > maxTrips) {
              maxTrips = cnt;
              popularBranchId = bid;
            }
          }

          const locoWear = wearByLoco.get(ld.locoId)?.wearMedian ?? null;

          if (Number.isFinite(locoWear)) {
            for (const [bid, cnt] of branchTrips.entries()) {
              if (cnt <= 0) continue;
              if (!branchWearPairs.has(bid)) branchWearPairs.set(bid, []);
              branchWearPairs.get(bid).push({ v: locoWear, w: cnt });
              if (!branchLocoSet.has(bid)) branchLocoSet.set(bid, new Set());
              branchLocoSet.get(bid).add(ld.locoId);
            }
          }

          locoStatsById.set(ld.locoId, {
            locoId: ld.locoId,
            trips: ld.trips,
            wearMedian: Number.isFinite(locoWear) ? locoWear : null,
            popularBranchId,
            stationCounts: Object.fromEntries(ld.stationCounts.entries()),
            branchTrips: Object.fromEntries(branchTrips.entries()),
          });
        }

        const branchWearById = {};
        for (const br of branches) {
          const pairs = branchWearPairs.get(br.branchId) || [];
          const locos = branchLocoSet.get(br.branchId) || new Set();
          branchWearById[br.branchId] = {
            wearMedian: weightedMedian(pairs),
            wearMean: weightedMean(pairs),
            locomotivesCount: locos.size,
          };
        }

        const allBranchWearValues = branches.map((br) => branchWearById[br.branchId]?.wearMedian).filter(Number.isFinite);
        const allBranchTrips = branches.map((br) => br.tripsCount).filter(Number.isFinite);

        const locoIndex = Array.from(locoStatsById.values())
          .sort((a, b) => (b.trips || 0) - (a.trips || 0))
          .map((x) => ({ locoId: x.locoId, trips: x.trips }));

        const analysisObj = {
          depotId: selectedDepot,
          depotName: stations[selectedDepot]?.name || selectedDepot,
          branches,
          stationVisitsDepot: Object.fromEntries(stationVisitsDepot.entries()),
          branchWearById,
          allBranchWearValues,
          allBranchTrips,
          locoStatsById: Object.fromEntries(locoStatsById.entries()),
          locoIndex,
        };

        analysisCacheRef.current.set(selectedDepot, analysisObj);
        setAnalysis(analysisObj);
        setSelectedBranchIds(new Set(analysisObj.branches.map((b) => b.branchId)));
        setAnalysisLoading(false);
      } catch (e) {
        console.error(e);
        setFatal(String(e?.message || e));
        setAnalysisLoading(false);
      }
    };
    run();
  }, [selectedDepot, stations, bootLoading]);

  /* ---------- Derived ---------- */

  const filteredDepots = useMemo(() => {
    const q = depotQuery.trim().toLowerCase();
    if (!q) return depots;
    return depots.filter((d) => (d.name || '').toLowerCase().includes(q) || d.id.includes(q));
  }, [depots, depotQuery]);

  const depotCenter = useMemo(() => {
    const s = stations[selectedDepot];
    if (s && Number.isFinite(s.lat) && Number.isFinite(s.lng)) return [s.lat, s.lng];
    return [55.75, 37.61];
  }, [stations, selectedDepot]);

  const locoFocusEnabled = !!selectedLocoId && focusOnLoco;

  const stationCountsSource = useMemo(() => {
    if (!analysis) return null;
    if (locoFocusEnabled && analysis.locoStatsById?.[selectedLocoId]?.stationCounts) {
      return analysis.locoStatsById[selectedLocoId].stationCounts;
    }
    return analysis.stationVisitsDepot;
  }, [analysis, selectedLocoId, locoFocusEnabled]);

  const labelStationsSet = useMemo(() => {
    const src = stationCountsSource;
    if (!src) return new Set();
    const entries = Object.entries(src)
      .map(([id, c]) => ({ id, c: Number(c) || 0 }))
      .sort((a, b) => b.c - a.c)
      .slice(0, UI.maxLabelStations);
    return new Set(entries.map((x) => x.id));
  }, [stationCountsSource]);

  const wearScale = useMemo(() => makeRobustScale(analysis?.allBranchWearValues, 0.05, 0.95), [analysis]);

  const popScaleLog = useMemo(() => {
    const vals = (analysis?.allBranchTrips || []).filter(Number.isFinite).map((x) => Math.log1p(x));
    return makeRobustScale(vals, 0.05, 0.95);
  }, [analysis]);

  const branchColorByMode = useMemo(() => {
    return (branch) => {
      if (!analysis) return '#94a3b8';

      if (locoFocusEnabled) {
        const stats = analysis.locoStatsById?.[selectedLocoId];
        const trips = stats?.branchTrips?.[branch.branchId] || 0;
        if (trips === 0) return '#94a3b8';
        const maxTrips = Math.max(1, ...Object.values(stats.branchTrips || {}));
        const ratio = clamp01(trips / maxTrips);
        return heatColor(ratio);
      }

      if (mode === 'wear') {
        const w = analysis.branchWearById?.[branch.branchId]?.wearMedian;
        if (!Number.isFinite(w) || !wearScale) return '#94a3b8';
        const span = wearScale.hi - wearScale.lo || 1;
        const ratio = clamp01((w - wearScale.lo) / span);
        return heatColor(ratio);
      }

      const c = branch.tripsCount;
      if (!Number.isFinite(c) || !popScaleLog) return '#94a3b8';
      const lc = Math.log1p(c);
      const span = popScaleLog.hi - popScaleLog.lo || 1;
      const ratio = clamp01((lc - popScaleLog.lo) / span);
      return heatColor(ratio);
    };
  }, [mode, analysis, wearScale, popScaleLog, locoFocusEnabled, selectedLocoId]);

  const stationPopularity = useMemo(() => {
    if (!stationCountsSource || !showStationPopularity) return new Map();

    const minV = Math.max(1, parseInt(stationMinVisits, 10) || 1);
    const entries = Object.entries(stationCountsSource)
      .map(([id, c]) => ({ id, c: Number(c) || 0 }))
      .filter((x) => x.c >= minV)
      .sort((a, b) => b.c - a.c)
      .slice(0, UI.stationMarkersMaxStations);

    const maxC = entries[0]?.c || 1;
    const m = new Map();

    for (const x of entries) {
      const st = stations[x.id];
      if (!st || !Number.isFinite(st.lat) || !Number.isFinite(st.lng)) continue;
      const ratio = x.c / maxC;
      m.set(x.id, {
        count: x.c,
        radius: 6,
        color: heatColor(ratio),
      });
    }
    return m;
  }, [stationCountsSource, showStationPopularity, stationMinVisits, stations]);

  const filteredLocos = useMemo(() => {
    const idx = analysis?.locoIndex || [];
    const q = locoQuery.trim().toLowerCase();
    if (!q) return idx;
    return idx.filter((x) => x.locoId.toLowerCase().includes(q));
  }, [analysis, locoQuery]);

  const selectedLocoBranchTrips = useMemo(() => {
    if (!locoFocusEnabled) return null;
    const obj = analysis?.locoStatsById?.[selectedLocoId]?.branchTrips || {};
    const m = new Map();
    for (const [k, v] of Object.entries(obj)) m.set(k, Number(v) || 0);
    return m;
  }, [analysis, selectedLocoId, locoFocusEnabled]);

  const selectedLocoPopularBranchId = useMemo(() => {
    if (!locoFocusEnabled) return null;
    return analysis?.locoStatsById?.[selectedLocoId]?.popularBranchId || null;
  }, [analysis, selectedLocoId, locoFocusEnabled]);

  if (fatal) return <div className="page"><div className="fatal"><div className="fatalTitle">Ошибка</div><div className="fatalText">{fatal}</div></div></div>;
  if (bootLoading) return <div className="loaderOverlay"><div className="loaderCard"><div className="spinner" /><div className="loaderText">Загрузка...</div></div></div>;

  const shownBranches = analysis ? analysis.branches.filter((b) => selectedBranchIds.has(b.branchId)) : [];

  return (
    <div className="page">
      <div className="shell">
        <aside className="sidebar">
          <div className="sideHeader">
            <div className="sideTitle">Депо и ветки</div>
            <div className="sideSubtitle">{analysis?.depotName || '—'}</div>
          </div>

          <div className="sideBody">
            {analysisLoading && <div className="block"><div className="note">Анализ...</div></div>}

            <div className="block">
              <div className="blockTitle">Депо</div>
              <input value={depotQuery} onChange={(e) => setDepotQuery(e.target.value)} placeholder="Поиск депо" className="search" />
              <div className="depotList">
                {filteredDepots.map((d) => (
                  <button key={d.id} onClick={() => setSelectedDepot(d.id)} className={d.id === selectedDepot ? 'depotItem depotItemActive' : 'depotItem'}>
                    <span className="depotItemName">{d.name}</span>
                    <span className="depotItemCount">{d.countVisits.toLocaleString()}</span>
                  </button>
                ))}
              </div>
            </div>

            {analysis && (
              <div className="block">
                <div className="blockTitle">Режим карты</div>
                <div className="modeRow">
                  <button className={mode === 'wear' ? 'modeBtn modeBtnActive' : 'modeBtn'} onClick={() => setMode('wear')}>Износ</button>
                  <button className={mode === 'pop' ? 'modeBtn modeBtnActive' : 'modeBtn'} onClick={() => setMode('pop')}>Посещаемость веток</button>
                </div>
                <div className="note" style={{ marginTop: 8 }}>
                  {mode === 'wear' && wearScale && `Шкала износа: ${wearScale.lo.toFixed(3)} - ${wearScale.hi.toFixed(3)}`}
                  {mode === 'pop' && analysis?.allBranchTrips && `Посещаемость: ${Math.min(...analysis.allBranchTrips)} - ${Math.max(...analysis.allBranchTrips)}`}
                </div>
              </div>
            )}

            {analysis && (
              <div className="block">
                <div className="blockTitle">Локомотив</div>
                <div className="inlineRow" style={{ gap: 8 }}>
                  <input value={locoQuery} onChange={(e) => setLocoQuery(e.target.value)} placeholder="Поиск" className="search" style={{ flex: 1 }} />
                  <button onClick={() => setSelectedLocoId('')} className="btn" disabled={!selectedLocoId}>Сброс</button>
                </div>
                <label className="inlineRow uiToggleRow" style={{ marginTop: 8 }}>
                  <input className="uiCheck" type="checkbox" checked={focusOnLoco} onChange={(e) => setFocusOnLoco(e.target.checked)} />
                  <span className="inlineLabel">Фокус на локомотиве</span>
                </label>
                <div className="depotList" style={{ maxHeight: 200 }}>
                  {filteredLocos.slice(0, UI.maxTopLocosList).map((x) => (
                    <button key={x.locoId} onClick={() => setSelectedLocoId(x.locoId)} className={x.locoId === selectedLocoId ? 'depotItem depotItemActive' : 'depotItem'}>
                      <span className="depotItemName">{x.locoId}</span>
                      <span className="depotItemCount">{x.trips}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {analysis && (
              <div className="block">
                <div className="blockTitle">Станции</div>
                <label className="inlineRow uiToggleRow">
                  <input className="uiCheck" type="checkbox" checked={showStationPopularity} onChange={(e) => setShowStationPopularity(e.target.checked)} />
                  <span className="inlineLabel">Маркеры посещаемости</span>
                </label>
                {showStationPopularity && (
                  <div className="inlineRow">
                    <span className="inlineHint" style={{ minWidth: 160 }}>Мин. посещений:</span>
                    <input type="number" min={1} value={stationMinVisits} onChange={(e) => setStationMinVisits(e.target.value)} className="number" style={{ width: 90 }} />
                  </div>
                )}
              </div>
            )}

            {analysis && (
              <div className="block">
                <div className="blockTitleRow">
                  <div className="blockTitle">Ветки</div>
                  <div className="blockTitleActions">
                    <button className="btnSmall" onClick={() => setSelectedBranchIds(new Set(analysis.branches.map((b) => b.branchId)))}>Все</button>
                    <button className="btnSmall" onClick={() => setSelectedBranchIds(new Set())}>Нет</button>
                  </div>
                </div>
                <div className="branchList">
                  {analysis.branches.slice(0, UI.maxBranchesList).map((b) => {
                    const checked = selectedBranchIds.has(b.branchId);
                    const color = branchColorByMode(b);
                    const wearData = analysis.branchWearById?.[b.branchId];
                    const trips = locoFocusEnabled ? (selectedLocoBranchTrips?.get(b.branchId) || 0) : 0;
                    return (
                      <label key={b.branchId} className="branchRow">
                        <input className="uiCheck" type="checkbox" checked={checked} onChange={(e) => {
                          const next = new Set(selectedBranchIds);
                          if (e.target.checked) next.add(b.branchId); else next.delete(b.branchId);
                          setSelectedBranchIds(next);
                        }} />
                        <span className="branchSwatch" style={{ background: color }} />
                        <span className="branchText">
                          {b.endStationName}
                          <span className="branchMeta">
                            Плотность: {b.tripsCount} | Конечная: {b.endStationTrips}
                            {Number.isFinite(wearData?.wearMedian) ? ` | Износ: ${wearData.wearMedian.toFixed(3)}` : ''}
                            {locoFocusEnabled ? ` | Лок: ${trips}` : ''}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="block">
              <div className="blockTitle">Подложка</div>
              <label className="inlineRow uiToggleRow">
                <input className="uiCheck" type="checkbox" checked={showRailLayer} onChange={(e) => setShowRailLayer(e.target.checked)} />
                <span className="inlineLabel">OpenRailwayMap</span>
              </label>
            </div>
          </div>
        </aside>

        <main className="mapArea">
          <div className="mapHost">
            <RouteMap
              center={depotCenter}
              stations={stations}
              selectedDepot={selectedDepot}
              branches={shownBranches}
              stationPopularity={stationPopularity}
              labelStationsSet={labelStationsSet}
              showRailLayer={showRailLayer}
              analysisReady={!!analysis}
              branchWearById={analysis?.branchWearById || {}}
              branchColorByMode={branchColorByMode}
              mode={mode}
              locoFocus={{
                enabled: locoFocusEnabled,
                branchTrips: selectedLocoBranchTrips,
                popularBranchId: selectedLocoPopularBranchId,
              }}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

/* -------------------- Map -------------------- */

function RouteMap({
  center,
  stations,
  selectedDepot,
  branches,
  stationPopularity,
  labelStationsSet,
  showRailLayer,
  analysisReady,
  branchWearById,
  branchColorByMode,
  mode,
  locoFocus,
}) {
  const [zoom, setZoom] = useState(7);

  const activeStationIds = useMemo(() => {
    const s = new Set();
    if (selectedDepot) s.add(selectedDepot);
    if (!analysisReady) return s;
    for (const b of branches) for (const id of b.pathStationIds) s.add(id);
    for (const id of stationPopularity.keys()) s.add(id);
    return s;
  }, [analysisReady, branches, selectedDepot, stationPopularity]);

  const lineWeight = zoom >= 10 ? 3.0 : zoom >= 8 ? 2.6 : 2.3;
  const outlineWeight = lineWeight + 1.2;

  return (
    <MapContainer
      key={`${selectedDepot}:${center?.[0] ?? ''}:${center?.[1] ?? ''}`}
      center={center}
      zoom={7}
      style={{ height: '100%', width: '100%' }}
      zoomControl
      scrollWheelZoom
      whenReady={(e) => {
        const map = e.target;
        setTimeout(() => map.invalidateSize(), 0);
        setTimeout(() => map.invalidateSize(), 250);
      }}
    >
      <MapSizeFixer />
      <ZoomWatcher onZoom={setZoom} />
      <RecenterOnDepot center={center} />

      <TileLayer url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png" />
      {showRailLayer && <TileLayer url="https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png" opacity={0.5} maxZoom={19} />}

      {analysisReady && branches.map((b) => {
        const positions = [];
        for (const sid of b.pathStationIds) {
          const st = stations[sid];
          if (st && Number.isFinite(st.lat) && Number.isFinite(st.lng)) positions.push([st.lat, st.lng]);
        }
        if (positions.length < 2) return null;

        const color = branchColorByMode(b);
        const wear = branchWearById?.[b.branchId];
        const locoTrips = locoFocus?.enabled ? (locoFocus?.branchTrips?.get?.(b.branchId) || 0) : 0;
        const isPopularLoco = locoFocus?.enabled ? locoFocus?.popularBranchId === b.branchId : false;

        let opacity = 0.92;
        let dashArray;

        if (locoFocus?.enabled && locoTrips === 0) {
          opacity = 0.12;
          dashArray = '6 9';
        }

        return (
          <Fragment key={b.branchId}>
            <Polyline
              positions={positions}
              pathOptions={{
                color: '#000000',
                weight: outlineWeight,
                opacity: 0.8,
                lineCap: 'round',
                lineJoin: 'round',
                smoothFactor: 1.2,
                interactive: false,
                dashArray,
              }}
            />
            <Polyline
              positions={positions}
              pathOptions={{
                color,
                weight: lineWeight,
                opacity,
                lineCap: 'round',
                lineJoin: 'round',
                smoothFactor: 1.2,
                dashArray,
              }}
            >
              <Popup>
                <div style={{ fontSize: 12, minWidth: 240 }}>
                  <div style={{ fontWeight: 800, marginBottom: 6 }}>{b.endStationName}</div>
                  <div>Плотность: {b.tripsCount}</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>До конечной: {b.endStationTrips}</div>
                  <div style={{ marginTop: 6 }}>
                    Износ: {Number.isFinite(wear?.wearMedian) ? wear.wearMedian.toFixed(4) : '—'}
                  </div>
                  <div style={{ marginTop: 6, color: '#64748b' }}>
                    Режим: {mode === 'wear' ? 'Износ' : 'Посещаемость'}
                  </div>
                  {locoFocus?.enabled && (
                    <div style={{ marginTop: 6 }}>
                      Рейсы локомотива: <b>{locoTrips}</b>
                      {isPopularLoco ? ' (популярная)' : ''}
                    </div>
                  )}
                </div>
              </Popup>
            </Polyline>
          </Fragment>
        );
      })}

      {Array.from(activeStationIds).map((id) => {
        const st = stations[id];
        if (!st || !Number.isFinite(st.lat) || !Number.isFinite(st.lng)) return null;
        const pop = stationPopularity.get(id);
        const radius = id === selectedDepot ? 7.0 : pop ? pop.radius : 4;
        const stroke = '#0f172a';
        const strokeW = 2;
        const fillColor = id === selectedDepot ? '#fbbf24' : pop ? pop.color : '#ffffff';
        const fillOpacity = id === selectedDepot ? 1 : pop ? 0.18 : 1;
        const showLabel = id === selectedDepot || labelStationsSet.has(id) || zoom >= 10;

        return (
          <CircleMarker key={id} center={[st.lat, st.lng]} radius={radius} pathOptions={{ color: stroke, weight: strokeW, fillColor, fillOpacity }}>
            {showLabel && <Tooltip permanent direction="top" offset={[0, -10]} className="stationLabel">{st.name || id}</Tooltip>}
            <Popup>
              <div style={{ fontSize: 12 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>{st.name || id}</div>
                {pop ? <div>Посещений: {pop.count}</div> : <div>Посещений: нет данных</div>}
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}

function ZoomWatcher({ onZoom }) {
  useMapEvents({ zoomend: (e) => onZoom(e.target.getZoom()) });
  return null;
}
function RecenterOnDepot({ center }) {
  const map = useMap();
  const last = useRef(null);
  useEffect(() => {
    const key = center.join(',');
    if (last.current === key) return;
    last.current = key;
    map.setView(center, map.getZoom());
  }, [center, map]);
  return null;
}
function MapSizeFixer() {
  const map = useMap();
  useEffect(() => {
    const t1 = setTimeout(() => map.invalidateSize(), 0);
    const t2 = setTimeout(() => map.invalidateSize(), 250);
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    return () => { clearTimeout(t1); clearTimeout(t2); window.removeEventListener('resize', onResize); };
  }, [map]);
  return null;
}