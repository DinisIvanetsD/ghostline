import type { AppData, Bike } from "../types";
import { createDemoData } from "./demo";

const FIRST_BIKE: Bike = { id: "bike-first", name: "A minha bike", brand: "", travel: 160, type: "Enduro" };

/**
 * An account holds only the rider's own riding. Sample runs and untouched
 * sample bikes belong to the guest demo; the real trails stay.
 */
export function riderWorkspace(data: AppData): AppData {
  const runs = data.runs.filter((run) => !run.synthetic);
  const samples = createDemoData().bikes;
  const isUntouchedSample = (bike: Bike) =>
    !runs.some((run) => run.bikeId === bike.id) &&
    samples.some(
      (sample) =>
        sample.id === bike.id &&
        // Empty optional fields do not count as an edit.
        Object.entries(bike).every(([key, value]) => {
          const original = sample[key as keyof Bike];
          return value === original || (original === undefined && (!value || (Array.isArray(value) && !value.length)));
        }),
    );
  const kept = data.bikes.filter((bike) => !isUntouchedSample(bike));
  // Saving a run needs a bike, so the first one is ready to rename.
  const bikes = kept.length || !data.bikes.length ? kept : [FIRST_BIKE];
  return { ...data, runs, bikes, demo: false };
}
