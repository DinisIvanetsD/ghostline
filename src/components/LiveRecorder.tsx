import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, Square, X } from "lucide-react";
import type { Point, Trail } from "../types";
import { formatTime } from "../lib/analysis";
import { advance, createGates, idleRun, runPoints, startNow, type LiveRun } from "../lib/liveRun";
import { acceptFix, clearRecording, loadRecording, recordingLabel, saveRecording } from "../lib/recorder";
import { distance } from "../lib/routeMatch";

export interface Recording {
  points: Point[];
  label: string;
  /** Set when the rider's gates timed the run; otherwise the trail is detected. */
  trailId?: string;
}

interface Props {
  /** Storage scope of the signed-in rider or guest. */
  scope: string;
  trails: Trail[];
  initialTrailId: string;
  onFinish: (recording: Recording) => void;
  onClose: () => void;
}

const SAVE_EVERY_MS = 5_000;

/** Full-screen recorder for the trailside: big figures, one button. */
export function LiveRecorder({ scope, trails, initialTrailId, onFinish, onClose }: Props) {
  // An interrupted recording is dealt with first; starting would replace it.
  const [recovered, setRecovered] = useState<Point[]>(() => loadRecording(scope));
  const [trailId, setTrailId] = useState(initialTrailId);
  const [run, setRun] = useState<LiveRun>(idleRun);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const trail = trails.find((item) => item.id === trailId);
  const gates = useMemo(() => createGates(trail), [trail]);
  const runRef = useRef(run);
  const gatesRef = useRef(gates);
  const savedAt = useRef(0);
  const discarded = useRef(false);
  const pending = recovered.length > 1;

  useEffect(() => {
    gatesRef.current = gates;
  }, [gates]);

  const apply = (next: LiveRun) => {
    runRef.current = next;
    setRun(next);
  };

  useEffect(() => {
    if (pending) return;
    if (!("geolocation" in navigator)) return;
    let active = true;
    let wakeLock: WakeLockSentinel | null = null;
    const keepAwake = async () => {
      try {
        const lock = await navigator.wakeLock?.request("screen");
        if (active) wakeLock = lock ?? null;
        else void lock?.release();
      } catch {
        // Not every browser allows it; the rider is told to keep the screen on.
      }
    };
    const persist = () => {
      if (discarded.current || runRef.current.points.length < 2) return;
      savedAt.current = Date.now();
      saveRecording(scope, runPoints(runRef.current));
    };
    // The screen lock is dropped when the tab is hidden; take it back on return.
    const onVisibility = () => {
      if (document.visibilityState === "visible") void keepAwake();
      else persist();
    };
    void keepAwake();
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        setError("");
        setAccuracy(position.coords.accuracy);
        const before = runRef.current;
        const point = acceptFix(
          {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            altitude: position.coords.altitude,
            accuracy: position.coords.accuracy,
            timestamp: position.timestamp,
          },
          before.points.at(-1),
        );
        if (!point) return;
        const next = advance(before, point, gatesRef.current);
        runRef.current = next;
        setRun(next);
        if (next.phase !== before.phase) navigator.vibrate?.(next.phase === "finished" ? [200, 100, 200] : 200);
        if (next.phase !== before.phase || Date.now() - savedAt.current >= SAVE_EVERY_MS) persist();
      },
      (failure) =>
        setError(
          failure.code === failure.PERMISSION_DENIED
            ? "Sem permissão para usar a localização. Autoriza-a nas definições do browser."
            : "O GPS não responde. Vai para céu aberto; a gravação continua quando o sinal voltar.",
        ),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    const tick = window.setInterval(() => setNow(Date.now()), 200);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", persist);
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", persist);
      void wakeLock?.release().catch(() => undefined);
    };
  }, [scope, pending]);

  const timed = runPoints(run);
  const riding = run.phase === "running";
  const finished = run.phase === "finished";
  const started = run.start !== null && timed.length > 0;
  const elapsed = started ? Math.max(0, ((finished ? timed.at(-1)!.time : now) - timed[0].time) / 1000) : 0;
  const metres = started ? timed.reduce((sum, p, i) => (i ? sum + distance(timed[i - 1], p) : 0), 0) : 0;

  const review = () => {
    if (timed.length < 2) return setError("A gravação tem poucos pontos de GPS. Espera um pouco e tenta outra vez.");
    // The stored copy stays until the run is saved.
    saveRecording(scope, timed);
    discarded.current = true;
    onFinish({ points: timed, label: recordingLabel(timed), trailId: run.startGate !== null ? trail?.id : undefined });
  };
  const discard = () => {
    if (run.phase !== "waiting" && !window.confirm("Descartar esta gravação?")) return;
    discarded.current = true;
    clearRecording(scope);
    onClose();
  };

  if (pending)
    return (
      <main className="live-recorder">
        <div className="live-recorder-body">
          <h1>Gravação interrompida</h1>
          <p>Há uma gravação por guardar, com {recovered.length} pontos. O que queres fazer com ela?</p>
        </div>
        <div className="live-recorder-actions">
          <button
            className="button primary"
            onClick={() => onFinish({ points: recovered, label: recordingLabel(recovered) })}
          >
            Rever e guardar
          </button>
          <button
            className="button secondary"
            onClick={() => {
              if (!window.confirm("Descartar a gravação interrompida?")) return;
              clearRecording(scope);
              setRecovered([]);
            }}
          >
            Descartar e gravar outra
          </button>
          <button className="text-button" onClick={onClose}>Voltar</button>
        </div>
      </main>
    );

  const status = finished
    ? "Chegaste"
    : riding
      ? "A gravar"
      : !gates
        ? "Pronto a gravar"
        : run.visits.some((visit) => visit != null)
          ? "Na partida"
          : "À espera da partida";
  return (
    <main className="live-recorder">
      <header>
        {run.phase === "waiting" ? (
          <label>
            <span className="visually-hidden">Pista a gravar</span>
            <select value={trailId} onChange={(event) => { setTrailId(event.target.value); apply(idleRun()); }}>
              {!trails.length && <option value="">Sem pistas</option>}
              {trails.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ) : (
          <strong>{trail?.name}</strong>
        )}
        <button className="icon-button" aria-label="Fechar gravador" onClick={discard}><X size={22} /></button>
      </header>
      <div className="live-recorder-body">
        <p className={`live-recorder-status ${run.phase}`} role="status">{status}</p>
        <div className="live-recorder-time">{formatTime(elapsed)}</div>
        {run.phase === "waiting" && (
          <p className="muted">
            {gates
              ? "O tempo arranca quando saíres da partida e para na chegada."
              : "Esta pista ainda não tem traçado. Começa e para à mão."}
          </p>
        )}
        <div className="run-recorder-live">
          <span><b>{(metres / 1000).toFixed(2)}</b>km</span>
          <span><b>{timed.length}</b>pontos</span>
          <span>
            <b className={accuracy !== null && accuracy > 30 ? "lost" : ""}>
              {accuracy === null ? "—" : `±${Math.round(accuracy)} m`}
            </b>
            GPS
          </span>
        </div>
        {!("geolocation" in navigator) && <p className="lost" role="alert">Este browser não dá acesso ao GPS.</p>}
        {error && <p className="lost" role="alert">{error}</p>}
      </div>
      <div className="live-recorder-actions">
        {run.phase === "waiting" ? (
          <button className={`button ${gates ? "secondary" : "primary"}`} onClick={() => apply(startNow(run))}>
            <Circle size={18} /> Começar já
          </button>
        ) : (
          <button className="button primary" onClick={review}>
            {!finished && <Square size={18} />} {finished ? "Rever e guardar" : "Parar e rever"}
          </button>
        )}
        <small className="muted">Mantém o ecrã ligado durante a descida.</small>
      </div>
    </main>
  );
}
