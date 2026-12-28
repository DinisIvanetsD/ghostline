import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import type { GpsFix } from "./recorder";

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

/** Older positions may be from somewhere else, such as the drive to the trail. */
const MAX_FIX_AGE_MS = 10_000;

/** True in the iPhone app, false in a browser or home-screen web app. */
export const isNativeApp = () => Capacitor.isNativePlatform();

export const gpsAvailable = () => isNativeApp() || (typeof navigator !== "undefined" && "geolocation" in navigator);

/** Follow the rider's position; the iPhone app keeps going with the screen locked. */
export function watchGps(onFix: (fix: GpsFix) => void, onError: (reason: "denied" | "lost") => void): () => void {
  if (!isNativeApp()) {
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) =>
        onFix({
          latitude: coords.latitude,
          longitude: coords.longitude,
          altitude: coords.altitude,
          accuracy: coords.accuracy,
          timestamp,
        }),
      (failure) => onError(failure.code === failure.PERMISSION_DENIED ? "denied" : "lost"),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }
  let active = true;
  const watcher = BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: "Ghostline",
      backgroundMessage: "A gravar a descida.",
      requestPermissions: true,
      // iOS may deliver only one fix to a rider standing still, taken just before
      // this call. Accept it and drop old ones below.
      stale: true,
      distanceFilter: 0,
    },
    (location, error) => {
      if (!active) return;
      if (error) onError(error.code === "NOT_AUTHORIZED" ? "denied" : "lost");
      else if (location && Date.now() - (location.time ?? Date.now()) <= MAX_FIX_AGE_MS)
        onFix({
          latitude: location.latitude,
          longitude: location.longitude,
          altitude: location.altitude,
          accuracy: location.accuracy,
          timestamp: location.time ?? Date.now(),
        });
    },
  );
  watcher.catch(() => active && onError("lost"));
  return () => {
    active = false;
    void watcher.then((id) => BackgroundGeolocation.removeWatcher({ id })).catch(() => undefined);
  };
}
