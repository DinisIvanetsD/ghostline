import type { Point, Run, Sample, Telemetry, Trail } from "../types";
import { cleanTrack } from "./gpsQuality";

const EARTH_RADIUS = 6_371_000;
const finite = (value: number, label: string) => {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite`);
};
const distanceBetween = (
  a: Pick<Point, "lat" | "lon">,
  b: Pick<Point, "lat" | "lon">,
) => {
  const lat1 = (a.lat * Math.PI) / 180,
    lat2 = (b.lat * Math.PI) / 180;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180,
    dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(Math.min(1, h)));
};

/** Times are elapsed seconds; Point.time may be Unix seconds or Unix milliseconds. */
export function analyze(points: Point[]): Telemetry {
  if (points.length < 2) throw new Error("At least two points are required");
  points.forEach((p, i) => {
    finite(p.lat, `Point ${i} latitude`);
    finite(p.lon, `Point ${i} longitude`);
    finite(p.ele, `Point ${i} elevation`);
    finite(p.time, `Point ${i} time`);
    if (p.lat < -90 || p.lat > 90 || p.lon < -180 || p.lon > 180)
      throw new Error(`Point ${i} coordinates are out of range`);
  });
  for (let i = 1; i < points.length; i++)
    if (points[i].time <= points[i - 1].time)
      throw new Error("Point timestamps must be strictly increasing");
  // GPX timestamps are epoch milliseconds; ordinary relative timestamps are seconds.
  // Analyze the cleaned trace so one stray GPS fix cannot inflate distance,
  // speed, sectors or Ghost comparisons. The raw points remain available on
  // the run for future review/export.
  const usablePoints = cleanTrack(points, {
    // Activity exports use epoch timestamps. Enable the conservative fallback
    // for those files so an unresolved GPS teleport cannot inflate telemetry;
    // relative-time fixtures and hand-authored routes keep their raw semantics.
    removeImpossible: points.some((point) => Math.abs(point.time) > 1e11),
  }).points;
  if (usablePoints.length < 2)
    throw new Error("O traçado tem poucos pontos válidos depois da limpeza do GPS");
  const scale =
    usablePoints.map((p) => Math.abs(p.time)).reduce((a, b) => Math.max(a, b), 0) >
    1e11
      ? 1000
      : 1;
  const start = usablePoints[0].time / scale;
  const duration = usablePoints[usablePoints.length - 1].time / scale - start;
  if (!(duration > 0))
    throw new Error("A duração do traçado tem de ser maior que zero");
  let distance = 0,
    ascent = 0,
    descent = 0;
  const samples: Sample[] = usablePoints.map((p, i) => {
    if (i) {
      const d = distanceBetween(usablePoints[i - 1], p);
      distance += d;
      const de = p.ele - usablePoints[i - 1].ele;
      if (de > 0) ascent += de;
      else descent -= de;
    }
    const time = p.time / scale - start;
    return {
      distance,
      fraction: 0,
      time,
      speed: 0,
      elevation: p.ele,
      lat: p.lat,
      lon: p.lon,
    };
  });
  if (!(distance > 0))
    throw new Error("A distância do traçado tem de ser maior que zero");
  samples.forEach((s) => {
    s.fraction = s.distance / distance;
  });
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].time - samples[i - 1].time;
    samples[i].speed =
      ((samples[i].distance - samples[i - 1].distance) / dt) * 3.6;
  }
  samples[0].speed = samples[1].speed;
  let maxSpeed = 0;
  for (const sample of samples) maxSpeed = Math.max(maxSpeed, sample.speed);
  return {
    samples,
    duration,
    distance,
    avgSpeed: (distance / duration) * 3.6,
    maxSpeed,
    descent,
    ascent,
  };
}

export function timeAt(telemetry: Telemetry, fraction: number): number {
  if (!telemetry.samples.length) return 0;
  const f = Math.max(0, Math.min(1, fraction));
  const samples = telemetry.samples;
  if (f >= 1) return telemetry.duration;
  if (f <= samples[0].fraction) return samples[0].time;
  for (let i = 1; i < samples.length; i++)
    if (f <= samples[i].fraction) {
      const a = samples[i - 1],
        b = samples[i],
        span = b.fraction - a.fraction;
      return span > 0
        ? a.time + ((b.time - a.time) * (f - a.fraction)) / span
        : b.time;
    }
  return telemetry.duration;
}

/**
 * Time gap to the Ghost at each sample of the current run, aligned by
 * normalized distance: positive means behind the Ghost, negative ahead.
 * Both sample lists are ordered by fraction, so one forward pass is enough.
 */
export function ghostGap(current: Telemetry, ghost: Telemetry): number[] {
  const g = ghost.samples;
  let j = 1;
  return current.samples.map((s) => {
    while (j < g.length - 1 && g[j].fraction < s.fraction) j += 1;
    const a = g[j - 1] ?? g[0];
    const b = g[j] ?? a;
    const span = b.fraction - a.fraction;
    const ghostTime =
      s.fraction <= a.fraction
        ? a.time
        : s.fraction >= b.fraction
          ? b.time
          : a.time + ((b.time - a.time) * (s.fraction - a.fraction)) / span;
    return s.time - ghostTime;
  });
}

const LEAD_IN_GATE_METERS = 80;

/**
 * Split a run that dropped in from one of the trail's alternate start gates
 * (e.g. Bonus Spot above Secret Spot). The part before the trail's own start
 * gate becomes an optional "sector 0" so course times stay comparable with
 * runs that started at the main gate.
 */
export function splitLeadIn(run: Run, trail: Trail): { course: Run; leadIn: number | null } {
  const gate = trail.points[0];
  if (!trail.startPoints?.length || !gate || run.points.length < 4)
    return { course: run, leadIn: null };
  const first = run.points[0];
  const fromGate = distanceBetween(first, gate);
  const fromAlternate = Math.min(...trail.startPoints.map((p) => distanceBetween(first, p)));
  if (fromGate <= LEAD_IN_GATE_METERS || fromAlternate >= fromGate) return { course: run, leadIn: null };
  let index = -1;
  let best = LEAD_IN_GATE_METERS;
  run.points.forEach((point, i) => {
    const gap = distanceBetween(point, gate);
    if (gap < best) {
      best = gap;
      index = i;
    }
  });
  if (index < 1 || run.points.length - index < 2) return { course: run, leadIn: null };
  const lead = analyze(run.points.slice(0, index + 1)).duration;
  return { course: { ...run, points: run.points.slice(index) }, leadIn: lead };
}

/** Course time from the trail's own start gate; lead-ins are excluded. */
export function courseDuration(run: Run, trail?: Trail): number {
  return analyze((trail ? splitLeadIn(run, trail).course : run).points).duration;
}

export function sectorTimes(run: Run, trail: Trail): number[] {
  if (run.trailId !== trail.id) return [];
  const telemetry = analyze(splitLeadIn(run, trail).course.points);
  const boundaries = [0, ...interiorBoundaries(trail.boundaries), 1];
  if (trail.points.length < 2)
    return boundaries
      .slice(1)
      .map(
        (end, i) =>
          timeAt(telemetry, end) - timeAt(telemetry, boundaries[i]),
      );

  // Sector gates belong to the trail's physical route. Looking them up on
  // each run's own normalized distance would move a gate when a rider takes
  // a wider line or records a GPS detour before the split.
  const gates = boundaries.map((fraction) => routePositionAt(trail.points, fraction));
  const gateTimes = gates.map((gate, index) => {
    if (index === 0) return 0;
    if (index === gates.length - 1) return telemetry.duration;
    return timeAtNearestPosition(telemetry, gate.lat, gate.lon);
  });
  for (let i = 1; i < gateTimes.length; i += 1)
    gateTimes[i] = Math.max(
      gateTimes[i - 1],
      Math.min(telemetry.duration, gateTimes[i]),
    );
  return gateTimes.slice(1).map((end, i) => end - gateTimes[i]);
}

/** Return the geographic position at a fraction of a route's traveled distance. */
export function routePositionAt(
  points: Array<Pick<Point, "lat" | "lon">>,
  fraction: number,
): Pick<Point, "lat" | "lon"> {
  if (!points.length) return { lat: 0, lon: 0 };
  if (points.length === 1) return { lat: points[0].lat, lon: points[0].lon };
  const distances = [0];
  for (let i = 1; i < points.length; i += 1)
    distances.push(distances[i - 1] + distanceBetween(points[i - 1], points[i]));
  const total = distances[distances.length - 1];
  const target = Math.max(0, Math.min(1, fraction)) * total;
  for (let i = 1; i < distances.length; i += 1) {
    if (target <= distances[i]) {
      const span = distances[i] - distances[i - 1];
      const local = span > 0 ? (target - distances[i - 1]) / span : 0;
      return {
        lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * local,
        lon: points[i - 1].lon + (points[i].lon - points[i - 1].lon) * local,
      };
    }
  }
  return { lat: points[points.length - 1].lat, lon: points[points.length - 1].lon };
}

function timeAtNearestPosition(
  telemetry: Telemetry,
  lat: number,
  lon: number,
): number {
  let bestDistance = Infinity;
  let bestTime = 0;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const project = (sample: Sample) => ({
    x: (sample.lon - lon) * cosLat,
    y: sample.lat - lat,
  });
  for (let i = 1; i < telemetry.samples.length; i += 1) {
    const a = telemetry.samples[i - 1];
    const b = telemetry.samples[i];
    const pa = project(a);
    const pb = project(b);
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const span = dx * dx + dy * dy;
    const local = span > 0 ? Math.max(0, Math.min(1, -(pa.x * dx + pa.y * dy) / span)) : 0;
    const x = pa.x + dx * local;
    const y = pa.y + dy * local;
    const distance = x * x + y * y;
    if (distance < bestDistance) {
      bestDistance = distance;
      bestTime = a.time + (b.time - a.time) * local;
    }
  }
  return bestTime;
}

/** Newest first. Runs keep only a day as date, so GPS time orders the same day. */
export function newestFirst(runs: Run[]): Run[] {
  return runs
    .map((run, order) => ({ run, order }))
    .sort(
      (a, b) =>
        b.run.date.localeCompare(a.run.date) ||
        (b.run.points[0]?.time ?? 0) - (a.run.points[0]?.time ?? 0) ||
        b.order - a.order,
    )
    .map(({ run }) => run);
}

export function personalBest(runs: Run[], trailId: string, trail?: Trail): Run | undefined {
  const timed = runs
    .filter((r) => r.trailId === trailId)
    .map((run) => ({ run, time: courseDuration(run, trail) }));
  return timed.reduce<(typeof timed)[number] | undefined>(
    (best, item) => (!best || item.time < best.time ? item : best),
    undefined,
  )?.run;
}

export function theoreticalBest(
  runs: Run[],
  trail: Trail,
): { total: number; sectors: { time: number; runId: string }[] } {
  const matching = runs.filter((r) => r.trailId === trail.id);
  const all = matching.map((run) => ({ run, times: sectorTimes(run, trail) }));
  const count = interiorBoundaries(trail.boundaries).length + 1;
  const sectors = Array.from({ length: count }, (_, i) => {
    const winner = all
      .filter((x) => x.times.length === count)
      .sort((a, b) => a.times[i] - b.times[i])[0];
    return winner
      ? { time: winner.times[i], runId: winner.run.id }
      : { time: 0, runId: "" };
  });
  return { total: sectors.reduce((sum, s) => sum + s.time, 0), sectors };
}

function interiorBoundaries(boundaries: number[]): number[] {
  return [
    ...new Set(boundaries.filter((b) => Number.isFinite(b) && b > 0 && b < 1)),
  ].sort((a, b) => a - b);
}

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const rounded = Math.round(safe * 100) / 100;
  const minutes = Math.floor(rounded / 60),
    remainder = (rounded - minutes * 60).toFixed(2).padStart(5, "0");
  return `${minutes}:${remainder}`;
}

export function formatDelta(seconds: number): string {
  const sign = seconds > 0 ? "+" : seconds < 0 ? "-" : "";
  return `${sign}${Math.abs(seconds).toFixed(2)}s`;
}
