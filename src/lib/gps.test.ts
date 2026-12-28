// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({ addWatcher: vi.fn(), removeWatcher: vi.fn(async () => undefined) }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => plugin,
}));
import { watchGps } from "./gps";

describe("native GPS", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks for background updates and passes fixes on", async () => {
    plugin.addWatcher.mockResolvedValue("w1");
    const onFix = vi.fn();
    const stop = watchGps(onFix, vi.fn());
    const [options, callback] = plugin.addWatcher.mock.calls[0];
    // Without this option iOS stops the updates when the screen locks.
    expect(options.backgroundMessage).toBeTruthy();
    const time = Date.now();
    callback({ latitude: 41.5, longitude: -8.4, altitude: 300, accuracy: 5, time });
    expect(onFix).toHaveBeenCalledWith({ latitude: 41.5, longitude: -8.4, altitude: 300, accuracy: 5, timestamp: time });
    await Promise.resolve();
    stop();
    await vi.waitFor(() => expect(plugin.removeWatcher).toHaveBeenCalledWith({ id: "w1" }));
    callback({ latitude: 41.6, longitude: -8.4, altitude: 300, accuracy: 5, time: time + 1000 });
    expect(onFix).toHaveBeenCalledTimes(1);
  });

  it("uses the position iOS already has, unless it is old", () => {
    plugin.addWatcher.mockResolvedValue("w1");
    const onFix = vi.fn();
    watchGps(onFix, vi.fn());
    const [options, callback] = plugin.addWatcher.mock.calls[0];
    // iOS may deliver a single fix to a rider standing still, taken just before the recorder opened.
    expect(options.stale).toBe(true);
    const fix = { latitude: 41.5, longitude: -8.4, altitude: 300, accuracy: 5 };
    callback({ ...fix, time: Date.now() - 60_000 });
    expect(onFix).not.toHaveBeenCalled();
    callback({ ...fix, time: Date.now() - 1000 });
    expect(onFix).toHaveBeenCalledTimes(1);
  });

  it("stops the GPS even when closed before it finished starting", async () => {
    let ready!: (id: string) => void;
    plugin.addWatcher.mockReturnValue(new Promise((resolve) => { ready = resolve; }));
    watchGps(vi.fn(), vi.fn())();
    ready("late");
    await vi.waitFor(() => expect(plugin.removeWatcher).toHaveBeenCalledWith({ id: "late" }));
  });

  it("tells a refused permission apart from a lost signal", () => {
    plugin.addWatcher.mockResolvedValue("w1");
    const onError = vi.fn();
    watchGps(vi.fn(), onError);
    const callback = plugin.addWatcher.mock.calls[0][1];
    callback(undefined, { code: "NOT_AUTHORIZED" });
    callback(undefined, { message: "other" });
    expect(onError.mock.calls).toEqual([["denied"], ["lost"]]);
  });
});
