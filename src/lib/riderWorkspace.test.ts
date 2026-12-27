import { describe, expect, it } from "vitest";
import { createDemoData } from "./demo";
import { riderWorkspace } from "./riderWorkspace";
import { validateData } from "./storage";

describe("riderWorkspace", () => {
  it("starts an account with the real trails and nothing made up", () => {
    const clean = riderWorkspace(createDemoData());
    expect(clean.runs).toEqual([]);
    expect(clean.trails.map((trail) => trail.id)).toEqual(["mundial", "free-ride", "secret-spot"]);
    expect(clean.bikes.map((bike) => bike.name)).toEqual(["A minha bike"]);
    expect(clean.demo).toBe(false);
    expect(() => validateData(clean)).not.toThrow();
  });

  it("keeps the rider's own runs and the bikes they use or edited", () => {
    const data = createDemoData();
    const [enduro, trailBike] = data.bikes;
    const own = { ...data.runs[0], id: "own", bikeId: enduro.id, synthetic: undefined };
    const clean = riderWorkspace({
      ...data,
      runs: [...data.runs, own],
      bikes: [enduro, { ...trailBike, pressure: "1.6 bar" }],
    });
    expect(clean.runs.map((run) => run.id)).toEqual(["own"]);
    expect(clean.bikes.map((bike) => bike.id)).toEqual([enduro.id, trailBike.id]);
  });

  it("changes nothing the second time, even with an empty garage", () => {
    const once = riderWorkspace(createDemoData());
    expect(riderWorkspace(once)).toEqual(once);
    expect(riderWorkspace({ ...once, bikes: [] }).bikes).toEqual([]);
  });
});
