import type { Point, Trail } from "../types";
import { distance, locateOnRoute } from "./routeMatch";

type Place = Pick<Point, "lat" | "lon">;

const GATE_RADIUS = 25;
/** Beyond this the rider has left the start area without riding the trail. */
const DEPARTURE_LIMIT = 100;
const ROUTE_CORRIDOR = 30;
const START_LINE_METERS = 8;
/** Standing this long after the closest fix to the finish ends the run. */
const FINISH_SETTLE_MS = 4_000;
const MAX_WAITING_POINTS = 3_600;

interface Gates {
  /** The trail's own start first, then any alternate starts. */
  starts: Place[];
  finish: Place;
  /** First stretch of the route, to tell riding off from walking away. */
  opening: Place[];
  length: number;
}

export interface LiveRun {
  phase: "waiting" | "running" | "finished";
  points: Point[];
  /** Index of the first timed fix; null until the run starts. */
  start: number | null;
  /** Which start gate set the clock; null for a manual start. */
  startGate: number | null;
  finish: number | null;
  travelled: number;
  /** Per start gate: index of the first fix of the current visit. */
  visits: Array<number | null>;
}

export const idleRun = (): LiveRun => ({
  phase: "waiting",
  points: [],
  start: null,
  startGate: null,
  finish: null,
  travelled: 0,
  visits: [],
});

export function createGates(trail: Trail | undefined): Gates | null {
  if (!trail || trail.points.length < 2) return null;
  const [main] = trail.points;
  const opening: Place[] = [main];
  let length = 0;
  for (let i = 1; i < trail.points.length; i += 1) {
    if (length < 2 * DEPARTURE_LIMIT) opening.push(trail.points[i]);
    length += distance(trail.points[i - 1], trail.points[i]);
  }
  return {
    starts: [main, ...(trail.startPoints ?? []).filter((p) => distance(p, main) > 2 * GATE_RADIUS)],
    finish: trail.finishPoint ?? trail.points.at(-1)!,
    opening,
    length,
  };
}

/** True once the rider is clearly heading down the trail from this start. */
function hasDeparted(point: Point, gate: number, gates: Gates): boolean {
  if (gate > 0)
    return distance(point, gates.starts[0]) < distance(gates.starts[gate], gates.starts[0]) - 15;
  const onRoute = locateOnRoute(gates.opening, point);
  return onRoute.distance <= ROUTE_CORRIDOR && onRoute.progress >= 15;
}

/**
 * The fix where the rider crossed the start line. Taking the last one near the
 * line leaves out the wait; looking back two seconds recovers the crossing
 * itself for a rider who came through at speed.
 */
function departureIndex(points: Point[], from: number, gate: Place): number {
  const gap = (index: number) => distance(points[index], gate);
  let closest = Infinity;
  for (let i = from; i < points.length; i += 1) closest = Math.min(closest, gap(i));
  const line = Math.max(START_LINE_METERS, closest + 4);
  let last = points.length - 1;
  while (last > from && gap(last) > line) last -= 1;
  let best = last;
  for (let i = last; i >= from && points[last].time - points[i].time <= 2_000; i -= 1)
    if (gap(i) < gap(best)) best = i;
  return best;
}

const lengthFrom = (points: Point[], from: number) => {
  let total = 0;
  for (let i = from + 1; i < points.length; i += 1) total += distance(points[i - 1], points[i]);
  return total;
};

/** Add one GPS fix. Pure, so an interrupted recording can be replayed. */
export function advance(state: LiveRun, point: Point, gates: Gates | null): LiveRun {
  if (state.phase === "finished") return state;
  const previous = state.points.at(-1);
  const next: LiveRun = {
    ...state,
    points: [...state.points, point],
    travelled: state.travelled + (previous && state.start !== null ? distance(previous, point) : 0),
    visits: [...state.visits],
  };
  const last = next.points.length - 1;
  if (!gates) return next;

  if (next.start !== null && next.travelled >= gates.length / 2) {
    const gap = distance(point, gates.finish);
    const best = next.finish === null ? null : distance(next.points[next.finish], gates.finish);
    if (best === null ? gap <= GATE_RADIUS : gap < best) next.finish = last;
    else if (
      best !== null &&
      (gap > best + 5 || point.time - next.points[next.finish!].time >= FINISH_SETTLE_MS)
    )
      return { ...next, phase: "finished" };
  }

  gates.starts.forEach((gate, index) => {
    const gap = distance(point, gate);
    const visit = next.visits[index] ?? null;
    if (gap <= GATE_RADIUS) {
      next.visits[index] = visit ?? last;
      return;
    }
    if (visit === null) return;
    // Passing the main start after an alternate one is the lead-in, not a restart.
    const isLeadIn = index === 0 && (next.startGate ?? 0) > 0;
    if (!isLeadIn && gap <= DEPARTURE_LIMIT && hasDeparted(point, index, gates)) {
      next.start = departureIndex(next.points, visit, gate);
      next.startGate = index;
      next.finish = null;
      next.phase = "running";
      next.travelled = lengthFrom(next.points, next.start);
      next.visits[index] = null;
    } else if (gap > DEPARTURE_LIMIT) next.visits[index] = null;
  });

  // A long wait far from any gate must not grow without limit.
  if (next.start === null && next.points.length > 2 * MAX_WAITING_POINTS && next.visits.every((v) => v === null))
    next.points = next.points.slice(-MAX_WAITING_POINTS);
  return next;
}

/** Start the clock by hand, from the latest fix. */
export function startNow(state: LiveRun): LiveRun {
  return { ...idleRun(), phase: "running", points: state.points.slice(-1), start: 0 };
}

/** The timed part of the recording, or all of it when no gate was seen. */
export function runPoints(state: LiveRun): Point[] {
  return state.points.slice(
    state.start ?? 0,
    state.phase === "finished" && state.finish !== null ? state.finish + 1 : undefined,
  );
}

/** Replay a raw recording against every trail and return the one it rode. */
export function matchLiveRun(points: Point[], trails: Trail[]): { trail: Trail; points: Point[] } | null {
  const replays = trails.flatMap((trail) => {
    const gates = createGates(trail);
    if (!gates) return [];
    const state = points.reduce((run, point) => advance(run, point, gates), idleRun());
    // Reaching the line on the very last fix also counts.
    return state.start !== null && state.finish !== null
      ? [{ trail, points: runPoints({ ...state, phase: "finished" }) }]
      : [];
  });
  return replays[0] ?? null;
}
