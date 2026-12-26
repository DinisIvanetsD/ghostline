import { describe, expect, it } from "vitest";
import type { Point, Trail } from "../types";
import { createDemoData } from "./demo";
import { advance, createGates, idleRun, matchLiveRun, runPoints, startNow } from "./liveRun";

const M = 1 / 111_195; // degrees of latitude per metre
/** A straight 400 m trail heading south. */
const at = (metres: number, second: number, eastMetres = 0): Point => ({
  lat: 41.5 - metres * M,
  lon: -8.4 + eastMetres * M * 1.335,
  ele: 400,
  time: 1_000_000 + second * 1000,
});
const trail: Trail = {
  id: "t", name: "T", location: "", difficulty: "blue", boundaries: [], sectorNames: ["S"],
  points: Array.from({ length: 41 }, (_, i) => at(i * 10, i)),
};
const play = (points: Point[], target = trail) => {
  const gates = createGates(target);
  return points.reduce((state, point) => advance(state, point, gates), idleRun());
};
/** Ride from `from` to `to` metres at 8 m/s, first fix at `second`. */
const ride = (from: number, to: number, second: number) =>
  Array.from({ length: Math.floor(Math.abs(to - from) / 8) + 1 }, (_, i) =>
    at(from + Math.sign(to - from) * i * 8, second + i));
const seconds = (points: Point[]) => (points.at(-1)!.time - points[0].time) / 1000;

describe("live run gates", () => {
  it("does not count waiting at the start or standing at the finish", () => {
    const waiting = Array.from({ length: 120 }, (_, i) => at((i % 3) - 1, i));
    const stopped = Array.from({ length: 10 }, (_, i) => at(400, 171 + i));
    const state = play([...waiting, ...ride(0, 400, 120), ...stopped]);
    expect(state.phase).toBe("finished");
    expect(Math.abs(seconds(runPoints(state)) - 50)).toBeLessThanOrEqual(1);
  });

  it("still finds the departure when GPS is offset while waiting", () => {
    const waiting = Array.from({ length: 90 }, (_, i) => at(0, i, 12 + (i % 3)));
    const state = play([...waiting, ...ride(4, 404, 90)]);
    expect(seconds(runPoints(state))).toBeLessThan(53);
  });

  it("ignores walking up through the start and away from the trail", () => {
    expect(play(ride(-10, -90, 0)).phase).toBe("waiting");
    expect(play([...ride(60, -90, 0)]).phase).toBe("waiting");
  });

  it("restarts the clock when the rider goes back to the start", () => {
    const state = play([...ride(0, 80, 0), ...ride(80, 0, 20), ...ride(0, 416, 60)]);
    expect(state.phase).toBe("finished");
    expect(Math.abs(seconds(runPoints(state)) - 50)).toBeLessThanOrEqual(1);
  });

  it("finishes at the line even when recording goes on", () => {
    const state = play(ride(0, 600, 0));
    expect(state.phase).toBe("finished");
    expect(seconds(runPoints(state))).toBe(50);
  });

  it("does not finish a loop at its own start", () => {
    const loop = { ...trail, points: [...ride(0, 200, 0), ...ride(200, 0, 25).map((p) => ({ ...p, lon: p.lon + 40 * M }))] };
    expect(play(ride(0, 64, 0), loop).phase).toBe("running");
  });

  it("supports a manual start and trails without a route", () => {
    expect(createGates({ ...trail, points: [] })).toBeNull();
    let state = advance(idleRun(), at(0, 0), null);
    expect(state.phase).toBe("waiting");
    state = startNow(state);
    state = advance(state, at(8, 5), null);
    expect(state.phase).toBe("running");
    expect(seconds(runPoints(state))).toBe(5);
  });

  it("keeps everything when no gate was detected", () => {
    const points = ride(100, 180, 0);
    expect(runPoints(play(points))).toEqual(points);
  });

  it("recovers a demo descent on its own trail", () => {
    const data = createDemoData();
    for (const target of data.trails) {
      const route = target.points.map((p, i) => ({ ...p, time: 1_000_000 + i * 2000 }));
      const found = matchLiveRun(route, data.trails);
      expect(found?.trail.id).toBe(target.id);
    }
    expect(matchLiveRun(ride(100, 180, 0), data.trails)).toBeNull();
  });

  it("times an alternate start as part of the recording", () => {
    const upper = at(-200, 0);
    const state = play(ride(-200, 408, 0), { ...trail, startPoints: [upper] });
    expect(state.phase).toBe("finished");
    expect(runPoints(state)[0].lat).toBeGreaterThan(41.5 + 185 * M);
  });
});
