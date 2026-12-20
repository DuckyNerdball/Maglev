/**
 * Stats store over an injected database. No React and no native imports.
 */
import { type StatsDb } from './schema.ts';
import { dayKey, localParts } from './time.ts';
import type { BestRow, DailyRow, DayCounts, DayExtras, MilestoneRow, MonthlyRow, PartRow, StatsRecord } from './types.ts';
import { planWrites, type Baseline, type StatsItem } from './recorder.ts';
import type { StatsPrefs } from './prefs.ts';
import { toBest, toDaily, toMilestone, toMonthly, toPart, toRecord, type DayRow, type MonRow, type RecRow } from './rows.ts';
import { BEST_KINDS, HOST_PARTS_MAX, bestOfRows, capHosts, partsOfRows } from './parts.ts';
import {
  MILESTONE_BYTES,
  MILESTONE_COUNTS,
  MILESTONE_KEYS,
  NIGHT_LAST_HOUR,
  NIGHT_TARGET,
  checkMilestones,
  heightOf,
  isMilestoneKey,
  type MilestoneInput,
  type MilestoneKey,
} from './milestones.ts';
import { loadSlice, type Slice, type SliceRange } from './slice.ts';

/** Detail rows are kept for the current local month and this many months before it; older whole months are folded. */
export const RETENTION_MONTHS = 12;
/** More detail rows than this fold the oldest whole months, even inside the retention window. */
export const ROW_CAP = 20_000;
/** One rollup call folds at most this many months, so the first run after an update stays short. */
export const MAX_FOLD_MONTHS = 24;
const CHUNK = 300;

/** Set while the baseline is empty on purpose (history forgotten, or Keep stats was off): what moved before the next first look must not be counted. */
const BASELINE_RESUMED_KEY = 'baseline_resumed';

const ROW_SQL = `INSERT OR IGNORE INTO stats (id, kind, name, size, category, source, active_secs, session_bytes, uploaded, bytes_wifi, bytes_mobile, added_at, finished_at, retries,
  via, host, media, format, duration_secs, batch, boost_mobile_bytes, no_site) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const rowParams = (r: StatsRecord) => [
  r.id, r.kind, r.name, r.size, r.category, r.source, r.activeSecs, r.sessionBytes, r.uploaded, r.bytesWifi, r.bytesMobile, r.addedAt, r.finishedAt, r.retries,
  r.via ?? null, r.host ?? null, r.media ?? null, r.format ?? null, r.durationSecs ?? null, r.batch ?? null, r.boostMobileBytes ?? 0, r.noSite ?? 0,
];

/** One day's additions: the day counts plus the extras that only the recorder writes. */
type DayAdd = Partial<DayCounts & DayExtras>;

/** Adds to one day's row inside whatever transaction `db` is. */
async function addDailyIn(db: StatsDb, day: string, d: DayAdd): Promise<void> {
  const v = { downloaded: 0, uploaded: 0, mobile: 0, wifi: 0, finished: 0, failed: 0, cancelled: 0, activeSecs: 0, torrentDownloaded: 0, blocked: 0, ...d };
  await db.run(
    `INSERT INTO stats_daily (day, downloaded, uploaded, mobile, wifi, finished, failed, cancelled, active_secs, torrent_downloaded, blocked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(day) DO UPDATE SET downloaded = downloaded + excluded.downloaded, uploaded = uploaded + excluded.uploaded,
       mobile = mobile + excluded.mobile, wifi = wifi + excluded.wifi, finished = finished + excluded.finished,
       failed = failed + excluded.failed, cancelled = cancelled + excluded.cancelled, active_secs = active_secs + excluded.active_secs,
       torrent_downloaded = torrent_downloaded + excluded.torrent_downloaded, blocked = blocked + excluded.blocked`,
    [day, v.downloaded, v.uploaded, v.mobile, v.wifi, v.finished, v.failed, v.cancelled, Math.max(0, Math.floor(v.activeSecs)), v.torrentDownloaded, v.blocked],
  );
}

/** Inserts the row once per id; the day's finished +1 is added only when the insert changed a row. Returns true when it did. */
async function insertFinishedIn(db: StatsDb, r: StatsRecord, tz?: number): Promise<boolean> {
  const res = await db.run(ROW_SQL, rowParams(r));
  if (res.changes === 0) return false;
  await addDailyIn(db, dayKey(r.finishedAt * 1000, tz), { finished: 1 });
  return true;
}

/** Everything one finish write puts in the database. `gen` is the recorder's generation when the plan was made. */
export interface CommitPlan {
  gen: number;
  tz?: number;
  /** Milliseconds. Only used to check the retention cap after the write. Omitted: now. */
  now?: number;
  finished: readonly StatsRecord[];
  days: readonly { day: string; counts: DayAdd }[];
  baseline: Baseline | null;
}

/** What a backup carries for stats. Version 1 sections (before the revamp) are read into this shape with the new lists empty. */
export interface StatsSection {
  v: 2;
  records: StatsRecord[];
  daily: DailyRow[];
  monthly: MonthlyRow[];
  parts: PartRow[];
  best: BestRow[];
  milestones: MilestoneRow[];
  meta: { blocked_since: string | null };
}

export interface ImportResult {
  records: number;
  daily: number;
  monthly: number;
  parts: number;
  best: number;
  milestones: number;
}

const DAY_COLS = ['downloaded', 'uploaded', 'mobile', 'wifi', 'finished', 'failed', 'cancelled', 'active_secs', 'torrent_downloaded', 'blocked', 'blocked_trackers', 'cookies_hidden'] as const;

/** The month `delta` months after `month` (YYYY-MM). */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export function createStatsStore(db: StatsDb, _prefs: () => StatsPrefs) {
  const listeners = new Set<() => void>();
  let version = 0;
  const notify = () => {
    version++;
    listeners.forEach((l) => l());
  };

  // One queue for every write and every multi-query read. An exclusive transaction fails with "database is locked" instead of
  // waiting, so two of them must never overlap; the queue makes them take turns.
  let chain: Promise<unknown> = Promise.resolve();
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = chain.then(fn);
    chain = run.then(() => undefined, () => undefined);
    return run;
  }

  // Raised by Forget history. A plan made under an older number is dropped instead of written.
  let generation = 0;

  async function writeMeta(t: StatsDb, key: string, value: string | null): Promise<void> {
    if (value === null) await t.run('DELETE FROM stats_meta WHERE key = ?', [key]);
    else await t.run('INSERT INTO stats_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]);
  }

  async function writeBaselineIn(t: StatsDb, b: Baseline | null): Promise<void> {
    await writeMeta(t, 'baseline', b ? JSON.stringify(b) : null);
    await writeMeta(t, BASELINE_RESUMED_KEY, b === null ? '1' : null);
  }

  /* ---------------------------------------------------------------- milestones */

  interface MilestoneCache {
    /** Explicit tz argument (or undefined for phone local zone). */
    tz: number | undefined;
    /** Effective offset (minutes east of UTC) at the time the cache was built/updated. */
    tzOffset: number;
    /** Resolved IANA timezone ID when `tz === undefined` (null if explicit `tz` or unavailable). */
    tzId: string | null;
    /** Keys currently known to be stamped in stats_milestones. */
    stamped: Set<string>;
    /** Cumulative downloaded bytes across stats_daily. */
    downloaded: number;
    /** Cumulative finished count across stats_daily. */
    finished: number;
    /** Count of night finishes (hour <= NIGHT_LAST_HOUR) across folded parts and stats rows. */
    nightCount: number;
    /** Largest finished_at (unix sec) among night finishes seen while night50 is unstamped. */
    maxNightAt: number;
  }

  let milestoneCache: MilestoneCache | null = null;
  const effectiveTz = (nowMs: number, tz?: number): number => (typeof tz === 'number' ? tz : -new Date(nowMs).getTimezoneOffset());
  // Building an Intl.DateTimeFormat to read the zone name is slow on Hermes, so the name is read at most once a minute
  // (wall clock), and at once when the offset moves. A zone switch that keeps the offset is seen within that minute.
  const ZONE_READ_MS = 60_000;
  let zoneRead: { atMs: number; offset: number; id: string | null } | null = null;
  const resolveTzId = (nowMs: number, tz?: number): string | null => {
    if (tz !== undefined) return null;
    const offset = effectiveTz(nowMs);
    const wall = Date.now();
    if (zoneRead && zoneRead.offset === offset && wall >= zoneRead.atMs && wall - zoneRead.atMs < ZONE_READ_MS) return zoneRead.id;
    let id: string | null;
    try {
      id = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {
      id = null;
    }
    zoneRead = { atMs: wall, offset, id };
    return id;
  };
  const tzMatches = (cache: MilestoneCache, nowMs: number, tz?: number): boolean => {
    if (cache.tz !== tz) return false;
    if (cache.tzOffset !== effectiveTz(nowMs, tz)) return false;
    if (tz === undefined) {
      const currentTzId = resolveTzId(nowMs, tz);
      if (currentTzId === null || cache.tzId !== currentTzId) return false;
    }
    return true;
  };

  /** Cold-start check: reads only what unstamped milestones need, using ordered/aggregated queries, and returns the cache snapshot to commit after tx succeeds. */
  async function stampMilestonesIn(t: StatsDb, nowSec: number, tz?: number): Promise<{ count: number; nextCache: MilestoneCache }> {
    const tzOffset = effectiveTz(nowSec * 1000, tz);
    const tzId = resolveTzId(nowSec * 1000, tz);
    const stamped = new Set((await t.all<{ key: string }>('SELECT key FROM stats_milestones')).map((r) => String(r.key)));
    const todo = MILESTONE_KEYS.filter((k) => !stamped.has(k));
    if (todo.length === 0) {
      return { count: 0, nextCache: { tz, tzOffset, tzId, stamped, downloaded: 0, finished: 0, nightCount: 0, maxNightAt: -Infinity } };
    }
    const has = (...ks: MilestoneKey[]) => ks.some((k) => todo.includes(k));
    const needDaily = has('gb100', 'dl1000', 'tb1', 'dl5000');
    const need4k = has('first4k');
    const needDebrid = has('firstDebrid');
    const needNight = has('night50');

    const daily = needDaily
      ? (await t.all<{ day: string; downloaded: number; finished: number }>('SELECT day, downloaded, finished FROM stats_daily ORDER BY day')).map((d) => ({
          day: String(d.day),
          downloaded: Number(d.downloaded),
          finished: Number(d.finished),
        }))
      : [];
    let downloaded = 0;
    let finished = 0;
    for (const d of daily) {
      downloaded += d.downloaded;
      finished += d.finished;
    }

    const rows: { finishedAt: number; format: string | null; via: string | null }[] = [];
    if (need4k && needDebrid) {
      const aggRows = await t.all<{ format: string | null; via: string | null; finished_at: number }>(
        "SELECT format, via, MIN(finished_at) AS finished_at FROM stats WHERE format IS NOT NULL OR via = 'debrid' GROUP BY format, via",
      );
      for (const r of aggRows) {
        rows.push({
          finishedAt: Number(r.finished_at),
          format: r.format == null ? null : String(r.format),
          via: r.via == null ? null : String(r.via),
        });
      }
    } else if (need4k) {
      const fmtRows = await t.all<{ format: string; finished_at: number }>(
        'SELECT format, MIN(finished_at) AS finished_at FROM stats WHERE format IS NOT NULL GROUP BY format',
      );
      for (const r of fmtRows) rows.push({ finishedAt: Number(r.finished_at), format: String(r.format), via: null });
    } else if (needDebrid) {
      const debRows = await t.all<{ finished_at: number | null }>("SELECT MIN(finished_at) AS finished_at FROM stats WHERE via = 'debrid'");
      if (debRows[0]?.finished_at != null) rows.push({ finishedAt: Number(debRows[0].finished_at), format: null, via: 'debrid' });
    }

    const finishes = needNight
      ? (await t.all<{ finished_at: number }>('SELECT finished_at FROM stats ORDER BY finished_at')).map((r) => Number(r.finished_at))
      : [];

    const dims = [need4k ? 'format' : '', needDebrid ? 'via' : '', needNight ? 'wkhr' : ''].filter(Boolean);
    const parts =
      dims.length > 0
        ? (
            await t.all<{ dim: string; key: string; count: number }>(
              `SELECT dim, key, count FROM stats_monthly_part WHERE dim IN (${dims.map(() => '?').join(',')})`,
              dims,
            )
          ).map((p) => ({ dim: String(p.dim), key: String(p.key), count: Number(p.count) }))
        : [];

    let nightCount = 0;
    let maxNightAt = -Infinity;
    let night50At: number | null = null;
    if (needNight) {
      for (const p of parts) {
        if (p.dim === 'wkhr' && Number(p.key) % 24 <= NIGHT_LAST_HOUR) nightCount += p.count;
      }
      if (nightCount >= NIGHT_TARGET) night50At = nowSec;
      for (const at of finishes) {
        if (localParts(at * 1000, tz).hour <= NIGHT_LAST_HOUR) {
          nightCount++;
          if (night50At === null && nightCount >= NIGHT_TARGET) night50At = at;
          if (at > maxNightAt) maxNightAt = at;
        }
      }
    }

    const checkStamped = needNight ? new Set([...stamped, 'night50']) : stamped;
    const hits = checkMilestones({ daily, rows, finishes: [], parts }, checkStamped, nowSec, tz);
    if (night50At !== null) hits.push({ key: 'night50', at: night50At });
    for (const h of hits) {
      await t.run('INSERT OR IGNORE INTO stats_milestones (key, at, seen) VALUES (?, ?, 0)', [h.key, h.at]);
      stamped.add(h.key);
    }
    return { count: hits.length, nextCache: { tz, tzOffset, tzId, stamped, downloaded, finished, nightCount, maxNightAt } };
  }

  /**
   * Warm-path milestone check inside `commitPlan`: inspects only newly inserted rows and `plan.days` deltas.
   * Queries `stats_daily` or `stats` only when a threshold crosses (or when an out-of-order night finish crosses NIGHT_TARGET).
   * Never mutates `milestoneCache`; returns the updated snapshot for the caller to store only after `db.tx` commits.
   */
  async function stampMilestonesWarmIn(
    t: StatsDb,
    cache: MilestoneCache,
    inserted: readonly StatsRecord[],
    deltaDownloaded: number,
    deltaFinished: number,
    nowSec: number,
    tz?: number,
  ): Promise<{ count: number; nextCache: MilestoneCache }> {
    const stamped = new Set(cache.stamped);
    let downloaded = cache.downloaded + deltaDownloaded;
    let finished = cache.finished + deltaFinished;
    let nightCount = cache.nightCount;
    let maxNightAt = cache.maxNightAt;
    const tzOffset = cache.tzOffset;
    const tzId = cache.tzId;

    if (MILESTONE_KEYS.every((k) => stamped.has(k))) {
      return { count: 0, nextCache: { tz, tzOffset, tzId, stamped, downloaded, finished, nightCount, maxNightAt } };
    }

    const hits: { key: MilestoneKey; at: number }[] = [];
    const needDaily =
      (!stamped.has('gb100') && downloaded >= MILESTONE_BYTES.gb100) ||
      (!stamped.has('tb1') && downloaded >= MILESTONE_BYTES.tb1) ||
      (!stamped.has('dl1000') && finished >= MILESTONE_COUNTS.dl1000) ||
      (!stamped.has('dl5000') && finished >= MILESTONE_COUNTS.dl5000);

    if (needDaily) {
      const daily = (await t.all<{ day: string; downloaded: number; finished: number }>('SELECT day, downloaded, finished FROM stats_daily ORDER BY day')).map((d) => ({
        day: String(d.day),
        downloaded: Number(d.downloaded),
        finished: Number(d.finished),
      }));
      downloaded = 0;
      finished = 0;
      for (const d of daily) {
        downloaded += d.downloaded;
        finished += d.finished;
      }
      const dailyMask = new Set(stamped);
      dailyMask.add('first4k');
      dailyMask.add('firstDebrid');
      dailyMask.add('night50');
      for (const h of checkMilestones({ daily, rows: [], finishes: [], parts: [] }, dailyMask, nowSec, tz)) hits.push(h);
    }

    if (!stamped.has('first4k') && inserted.length > 0) {
      let min4k = Infinity;
      for (const r of inserted) {
        if (heightOf(r.format ?? null) >= 2160 && r.finishedAt < min4k) min4k = r.finishedAt;
      }
      if (min4k !== Infinity) hits.push({ key: 'first4k', at: min4k });
    }

    if (!stamped.has('firstDebrid') && inserted.length > 0) {
      let minDebrid = Infinity;
      for (const r of inserted) {
        if (r.via === 'debrid' && r.finishedAt < minDebrid) minDebrid = r.finishedAt;
      }
      if (minDebrid !== Infinity) hits.push({ key: 'firstDebrid', at: minDebrid });
    }

    if (!stamped.has('night50') && inserted.length > 0) {
      const newNights: number[] = [];
      for (const r of inserted) {
        if (localParts(r.finishedAt * 1000, tz).hour <= NIGHT_LAST_HOUR) newNights.push(r.finishedAt);
      }
      if (newNights.length > 0) {
        if (newNights.length > 1) newNights.sort((a, b) => a - b);
        const prevCount = nightCount;
        const prevMax = maxNightAt;
        nightCount = prevCount + newNights.length;
        const batchMax = newNights[newNights.length - 1];
        if (batchMax > maxNightAt) maxNightAt = batchMax;
        if (nightCount >= NIGHT_TARGET) {
          if (newNights[0] >= prevMax) {
            hits.push({ key: 'night50', at: newNights[NIGHT_TARGET - prevCount - 1] });
          } else {
            // An out-of-order night finish arrived as we crossed the target: fall back to the sorted query once so the timestamp matches checkMilestones exactly.
            const finishes = (await t.all<{ finished_at: number }>('SELECT finished_at FROM stats ORDER BY finished_at')).map((r) => Number(r.finished_at));
            const parts = (await t.all<{ dim: string; key: string; count: number }>("SELECT dim, key, count FROM stats_monthly_part WHERE dim = 'wkhr'")).map((p) => ({
              dim: String(p.dim),
              key: String(p.key),
              count: Number(p.count),
            }));
            const nightMask = new Set(stamped);
            for (const k of MILESTONE_KEYS) if (k !== 'night50') nightMask.add(k);
            for (const h of checkMilestones({ daily: [], rows: [], finishes, parts }, nightMask, nowSec, tz)) hits.push(h);
          }
        }
      }
    }

    for (const h of hits) {
      await t.run('INSERT OR IGNORE INTO stats_milestones (key, at, seen) VALUES (?, ?, 0)', [h.key, h.at]);
      stamped.add(h.key);
    }
    return { count: hits.length, nextCache: { tz, tzOffset, tzId, stamped, downloaded, finished, nightCount, maxNightAt } };
  }

  /* ---------------------------------------------------------------- rollup */

  /** Folds one whole local month, in the transaction `t`: totals, parts and best are added, the rows are deleted. Returns the row count. */
  async function foldMonthIn(t: StatsDb, month: string, nowMonth: string, tz?: number): Promise<number> {
    const [y, m] = month.split('-').map(Number);
    // A day of slack on both sides: the zone may differ from UTC, so the month is decided in JS below.
    const lo = Math.floor(Date.UTC(y, m - 1, 1) / 1000) - 86_400;
    const hi = Math.floor(Date.UTC(y, m, 1) / 1000) + 86_400;
    const rows = (await t.all<RecRow>('SELECT * FROM stats WHERE finished_at >= ? AND finished_at < ? ORDER BY finished_at, id', [lo, hi]))
      .map(toRecord)
      .filter((r) => dayKey(r.finishedAt * 1000, tz).slice(0, 7) === month);
    if (rows.length === 0) return 0;
    const tot = { downloaded: 0, uploaded: 0, wifi: 0, mobile: 0, active: 0, retried: 0 };
    for (const r of rows) {
      tot.downloaded += r.sessionBytes;
      tot.uploaded += r.uploaded;
      tot.wifi += r.bytesWifi;
      tot.mobile += r.bytesMobile;
      tot.active += r.activeSecs;
      if (r.retries > 0) tot.retried += 1;
    }
    await t.run(
      `INSERT INTO stats_monthly (month, downloaded, uploaded, wifi, mobile, finished, active_secs, retried) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(month) DO UPDATE SET downloaded = downloaded + excluded.downloaded, uploaded = uploaded + excluded.uploaded,
         wifi = wifi + excluded.wifi, mobile = mobile + excluded.mobile, finished = finished + excluded.finished,
         active_secs = active_secs + excluded.active_secs, retried = retried + excluded.retried`,
      [month, tot.downloaded, tot.uploaded, tot.wifi, tot.mobile, rows.length, tot.active, tot.retried],
    );
    for (const p of capHosts(partsOfRows(rows, tz), HOST_PARTS_MAX)) {
      await t.run(
        `INSERT INTO stats_monthly_part (month, dim, key, count, bytes, secs) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(month, dim, key) DO UPDATE SET count = count + excluded.count, bytes = bytes + excluded.bytes, secs = secs + excluded.secs`,
        [month, p.dim, p.key, p.count, p.bytes, p.secs],
      );
    }
    const best = bestOfRows(rows);
    for (const kind of BEST_KINDS) {
      const b = best[kind];
      if (!b) continue;
      await t.run(
        `INSERT INTO stats_monthly_best (month, what, value, via, host, at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(month, what) DO UPDATE SET value = excluded.value, via = excluded.via, host = excluded.host, at = excluded.at WHERE excluded.value > value`,
        [month, kind, b.value, b.via, b.host, b.at],
      );
    }
    for (let i = 0; i < rows.length; i += CHUNK) {
      const ids = rows.slice(i, i + CHUNK).map((r) => r.id);
      await t.run(`DELETE FROM stats WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    }
    await writeMeta(t, 'last_fold', nowMonth);
    return rows.length;
  }

  /**
   * The rollup, one month per transaction, oldest first: months older than the retention window, then (while there are still more
   * than ROW_CAP rows) the oldest month left. A crash loses at most the month in flight, which folds again from its rows next time.
   * Not queued: callers hold the queue.
   */
  async function foldCore(now: number, tz?: number): Promise<number> {
    const nowMonth = dayKey(now, tz).slice(0, 7);
    const cutoff = addMonths(nowMonth, -RETENTION_MONTHS);
    let folded = 0;
    for (let months = 0; months < MAX_FOLD_MONTHS; months++) {
      const rows = await db.all<{ m: number | null; n: number }>('SELECT MIN(finished_at) AS m, COUNT(*) AS n FROM stats');
      const first = rows[0];
      if (!first || first.m == null) break;
      const month = dayKey(Number(first.m) * 1000, tz).slice(0, 7);
      if (month >= cutoff && Number(first.n) <= ROW_CAP) break;
      const n = await db.tx((t) => foldMonthIn(t, month, nowMonth, tz));
      if (n === 0) break;
      milestoneCache = null;
      folded += n;
    }
    // A run that folded nothing still notes the month, so the foreground check fires once a month.
    if (folded === 0) await db.tx((t) => writeMeta(t, 'last_fold', nowMonth));
    return folded;
  }

  /* ---------------------------------------------------------------- writes */

  const addDaily = (day: string, d: DayAdd): Promise<void> =>
    serial(async () => {
      await db.tx((t) => addDailyIn(t, day, d));
      milestoneCache = null;
      notify();
    });

  /** Inserts the record once per id, and its day's +1 in the same transaction. Returns true when it was new. */
  const recordFinished = (r: StatsRecord, tz?: number): Promise<boolean> =>
    serial(async () => {
      const fresh = await db.tx((t) => insertFinishedIn(t, r, tz));
      if (fresh) {
        milestoneCache = null;
        notify();
      }
      return fresh;
    });

  /**
   * The finish write: rows, their days' +1, the day counts, the milestones and the baseline in one exclusive transaction. Returns
   * false and writes nothing when the plan's generation is old. A write that leaves more than ROW_CAP rows is followed by a rollup.
   */
  const commitPlan = (plan: CommitPlan): Promise<boolean> =>
    serial(async () => {
      if (plan.gen !== generation) return false;
      const now = plan.now ?? Date.now();
      const nowSec = Math.floor(now / 1000);
      const warmCache = milestoneCache && tzMatches(milestoneCache, now, plan.tz) ? milestoneCache : null;
      const { over, nextCache } = await db.tx(async (t) => {
        const inserted: StatsRecord[] = [];
        for (const r of plan.finished) {
          if (await insertFinishedIn(t, r, plan.tz)) inserted.push(r);
        }
        let deltaDownloaded = 0;
        let deltaFinished = inserted.length;
        for (const w of plan.days) {
          await addDailyIn(t, w.day, w.counts);
          deltaDownloaded += w.counts.downloaded ?? 0;
          deltaFinished += w.counts.finished ?? 0;
        }
        let next: MilestoneCache | null = warmCache;
        if (plan.finished.length > 0) {
          const res = warmCache
            ? await stampMilestonesWarmIn(t, warmCache, inserted, deltaDownloaded, deltaFinished, nowSec, plan.tz)
            : await stampMilestonesIn(t, nowSec, plan.tz);
          next = res.nextCache;
        } else if (warmCache && (deltaDownloaded !== 0 || deltaFinished !== 0)) {
          next = {
            ...warmCache,
            downloaded: warmCache.downloaded + deltaDownloaded,
            finished: warmCache.finished + deltaFinished,
          };
        }
        await writeBaselineIn(t, plan.baseline);
        return {
          over: Number((await t.all<{ n: number }>('SELECT COUNT(*) AS n FROM stats'))[0]?.n ?? 0) > ROW_CAP,
          nextCache: next,
        };
      });
      milestoneCache = nextCache;
      if (over) await foldCore(now, plan.tz);
      notify();
      return true;
    });

  const getMeta = async (key: string): Promise<string | null> => {
    const rows = await db.all<{ value: string }>('SELECT value FROM stats_meta WHERE key = ?', [key]);
    return rows.length ? String(rows[0].value) : null;
  };
  const setMeta = (key: string, value: string | null): Promise<void> => serial(() => db.tx((t) => writeMeta(t, key, value)));

  async function getBaseline(): Promise<Baseline | null> {
    try {
      const raw = await getMeta('baseline');
      const v = raw ? JSON.parse(raw) : null;
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Baseline) : null;
    } catch {
      return null;
    }
  }
  const setBaseline = (b: Baseline | null): Promise<void> => serial(() => db.tx((t) => writeBaselineIn(t, b)));
  const isBaselineResumed = async (): Promise<boolean> => (await getMeta(BASELINE_RESUMED_KEY)) === '1';

  const listRecords = async (): Promise<StatsRecord[]> => (await db.all<RecRow>('SELECT * FROM stats ORDER BY finished_at, id')).map(toRecord);
  const listDaily = async (): Promise<DailyRow[]> => (await db.all<DayRow>('SELECT * FROM stats_daily ORDER BY day')).map(toDaily);
  const listMonthly = async (): Promise<MonthlyRow[]> => (await db.all<MonRow>('SELECT * FROM stats_monthly ORDER BY month')).map(toMonthly);
  const listMilestones = async (): Promise<MilestoneRow[]> => (await db.all<{ key: string; at: number; seen: number }>('SELECT * FROM stats_milestones ORDER BY key')).map(toMilestone);

  /** The rollup: folds whole months older than the retention window, and more while over ROW_CAP. Returns how many rows it folded. */
  const foldOld = (now: number, tz?: number): Promise<number> =>
    serial(async () => {
      const n = await foldCore(now, tz);
      if (n > 0) notify();
      return n;
    });

  /** True when the rollup has not run in the current local month. The foreground check calls this. */
  const foldDue = async (now: number, tz?: number): Promise<boolean> => (await getMeta('last_fold')) !== dayKey(now, tz).slice(0, 7);

  /** Stamps milestones the data now reaches (after a start or a restore). Returns how many were new. */
  const checkMilestonesNow = (now: number, tz?: number): Promise<number> =>
    serial(async () => {
      const { count, nextCache } = await db.tx((t) => stampMilestonesIn(t, Math.floor(now / 1000), tz));
      milestoneCache = nextCache;
      if (count > 0) notify();
      return count;
    });

  /** Turns `seen` on for these milestones (Records has drawn them). */
  const markMilestonesSeen = (keys: readonly string[]): Promise<void> =>
    serial(async () => {
      const ks = keys.filter(isMilestoneKey);
      if (ks.length === 0) return;
      await db.tx((t) => t.run(`UPDATE stats_milestones SET seen = 1 WHERE seen = 0 AND key IN (${ks.map(() => '?').join(',')})`, ks).then(() => undefined));
      notify();
    });

  /**
   * Forget history: every row, day, month, part, record and milestone goes, and so does every meta value except the baseline, which
   * becomes "everything listed now is already seen" (what `planWrites(null, items)` gives, with `resumed` on so bytes moved before the wipe stay uncounted at the finish) so nothing that was running is counted
   * again. `items` null means the engine's lists were never seen: the baseline is then cleared and the first look sets it.
   * The recorder raises the generation before calling this.
   */
  const forget = (items: readonly StatsItem[] | null): Promise<void> =>
    serial(async () => {
      const baseline = items === null ? null : planWrites(null, items, { now: Date.now(), resumed: true, origin: () => ({ source: null, category: null }) }).baseline;
      await db.tx(async (t) => {
        for (const tbl of ['stats', 'stats_daily', 'stats_monthly', 'stats_monthly_part', 'stats_monthly_best', 'stats_milestones']) await t.run(`DELETE FROM ${tbl}`);
        await t.run("DELETE FROM stats_meta WHERE key <> 'baseline'");
        await writeBaselineIn(t, baseline);
      });
      milestoneCache = null;
      notify();
    });

  /* ---------------------------------------------------------------- reads, backup */

  /** Everything the Stats screen needs for one range, read in one transaction so a fold can't land between the queries. */
  const slice = (range: SliceRange, tz?: number): Promise<Slice> => serial(() => db.tx((t) => loadSlice(t, range, tz)));

  /** Every table read in one read transaction, so a fold can never land between them. */
  const exportSection = (): Promise<StatsSection> =>
    serial(() =>
      db.tx(async (t) => ({
        v: 2 as const,
        records: (await t.all<RecRow>('SELECT * FROM stats ORDER BY finished_at, id')).map(toRecord),
        daily: (await t.all<DayRow>('SELECT * FROM stats_daily ORDER BY day')).map(toDaily),
        monthly: (await t.all<MonRow>('SELECT * FROM stats_monthly ORDER BY month')).map(toMonthly),
        parts: (await t.all<PartRow>('SELECT * FROM stats_monthly_part ORDER BY month, dim, key')).map(toPart),
        best: (await t.all<BestRow>('SELECT * FROM stats_monthly_best ORDER BY month, what')).map(toBest),
        milestones: (await t.all<{ key: string; at: number; seen: number }>('SELECT * FROM stats_milestones ORDER BY key')).map(toMilestone),
        meta: { blocked_since: ((await t.all<{ value: string }>("SELECT value FROM stats_meta WHERE key = 'blocked_since'"))[0]?.value as string | undefined) ?? null },
      })),
    );

  /**
   * Merges a backup into this phone, in one transaction on the queue.
   * Rows: skipped when the id is here, or the row's month is already folded here. Months (with parts and best): added only when this
   * phone has neither a total nor rows for that month. Days: each column keeps the larger value. Milestones: the earlier date wins,
   * seen stays on. Meta: the earlier blocked_since. Then the milestone check and the rollup run once.
   */
  const importSection = (s: StatsSection, opts: { now?: number; tz?: number } = {}): Promise<ImportResult> =>
    serial(async () => {
      const now = opts.now ?? Date.now();
      const tz = opts.tz;
      const out = await db.tx(async (t) => {
        const o: ImportResult = { records: 0, daily: 0, monthly: 0, parts: 0, best: 0, milestones: 0 };
        const phoneMonths = new Set((await t.all<{ month: string }>('SELECT month FROM stats_monthly')).map((r) => String(r.month)));
        const rowMonths = new Set((await t.all<{ finished_at: number }>('SELECT finished_at FROM stats')).map((r) => dayKey(Number(r.finished_at) * 1000, tz).slice(0, 7)));
        for (const r of s.records) {
          if (phoneMonths.has(dayKey(r.finishedAt * 1000, tz).slice(0, 7))) continue;
          o.records += (await t.run(ROW_SQL, rowParams(r))).changes;
        }
        for (const d of s.daily) {
          const v = [d.downloaded, d.uploaded, d.mobile, d.wifi, d.finished, d.failed, d.cancelled, d.activeSecs ?? 0, d.torrentDownloaded ?? 0, d.blocked ?? 0, d.blockedTrackers ?? 0, d.cookiesHidden ?? 0];
          const before = await t.all('SELECT 1 AS x FROM stats_daily WHERE day = ?', [d.day]);
          await t.run(
            `INSERT INTO stats_daily (day, ${DAY_COLS.join(', ')}) VALUES (?, ${DAY_COLS.map(() => '?').join(', ')})
             ON CONFLICT(day) DO UPDATE SET ${DAY_COLS.map((c) => `${c} = max(${c}, excluded.${c})`).join(', ')}`,
            [d.day, ...v],
          );
          if (before.length === 0) o.daily += 1;
        }
        const accepted = new Set<string>();
        for (const m of s.monthly) {
          if (phoneMonths.has(m.month) || rowMonths.has(m.month)) continue;
          o.monthly += (
            await t.run(
              'INSERT OR IGNORE INTO stats_monthly (month, downloaded, uploaded, wifi, mobile, finished, active_secs, retried) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
              [m.month, m.downloaded, m.uploaded, m.wifi, m.mobile, m.finished, m.activeSecs, m.retried],
            )
          ).changes;
          accepted.add(m.month);
        }
        for (const p of s.parts) {
          if (!accepted.has(p.month)) continue;
          o.parts += (await t.run('INSERT OR IGNORE INTO stats_monthly_part (month, dim, key, count, bytes, secs) VALUES (?, ?, ?, ?, ?, ?)', [p.month, p.dim, p.key, p.count, p.bytes, p.secs])).changes;
        }
        for (const b of s.best) {
          if (!accepted.has(b.month)) continue;
          o.best += (await t.run('INSERT OR IGNORE INTO stats_monthly_best (month, what, value, via, host, at) VALUES (?, ?, ?, ?, ?, ?)', [b.month, b.what, b.value, b.via, b.host, b.at])).changes;
        }
        for (const m of s.milestones) {
          await t.run(
            'INSERT INTO stats_milestones (key, at, seen) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET at = min(at, excluded.at), seen = max(seen, excluded.seen)',
            [m.key, m.at, m.seen],
          );
          o.milestones += 1;
        }
        if (s.meta.blocked_since) {
          await t.run(
            "INSERT INTO stats_meta (key, value) VALUES ('blocked_since', ?) ON CONFLICT(key) DO UPDATE SET value = CASE WHEN excluded.value < value THEN excluded.value ELSE value END",
            [s.meta.blocked_since],
          );
        }
        return o;
      });
      milestoneCache = null;
      // The merged data may reach a milestone, and restored rows older than the window fold at once.
      const { nextCache } = await db.tx((t) => stampMilestonesIn(t, Math.floor(now / 1000), tz));
      milestoneCache = nextCache;
      await foldCore(now, tz);
      notify();
      return out;
    });

  return {
    addDaily,
    recordFinished,
    commitPlan,
    getBaseline,
    setBaseline,
    isBaselineResumed,
    getMeta,
    setMeta,
    serial,
    gen: () => generation,
    bumpGen: () => {
      generation++;
    },
    listRecords,
    listDaily,
    listMonthly,
    listMilestones,
    foldOld,
    foldDue,
    checkMilestones: checkMilestonesNow,
    markMilestonesSeen,
    forget,
    slice,
    exportSection,
    importSection,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getVersion: () => version,
  };
}

export type StatsStore = ReturnType<typeof createStatsStore>;
