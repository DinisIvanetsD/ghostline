import { useState } from "react";
import { Circle } from "lucide-react";
import { gpsAvailable, isNativeApp } from "../lib/gps";
import type { Point } from "../types";
import { clearRecording, loadRecording, recordingLabel } from "../lib/recorder";

interface Props {
  /** Storage scope of the signed-in rider or guest. */
  scope: string;
  disabled: boolean;
  onStart: () => void;
  onRecover: (points: Point[], label: string) => void;
}

/** Entry to the live recorder, plus any recording that was never saved. */
export function RunRecorder({ scope, disabled, onStart, onRecover }: Props) {
  const [recovered, setRecovered] = useState<Point[]>(() => loadRecording(scope));
  if (!gpsAvailable()) return null;
  return (
    <div className="run-recorder">
      <div className="run-recorder-head">
        <strong>Gravar com o telemóvel</strong>
        <button className="button secondary compact" disabled={disabled} onClick={onStart}>
          <Circle size={14} /> Começar a gravar
        </button>
      </div>
      <small className="muted">
        O tempo arranca na partida e para na chegada.{" "}
        {isNativeApp() ? "Podes bloquear o ecrã." : "O ecrã tem de ficar ligado."}
      </small>
      {recovered.length > 1 && (
        <p className="import-trail-note" role="status">
          Há uma gravação interrompida com {recovered.length} pontos.
          <button className="text-button" onClick={() => { onRecover(recovered, recordingLabel(recovered)); setRecovered([]); }}>Recuperar</button>
          <button className="text-button" onClick={() => { clearRecording(scope); setRecovered([]); }}>Descartar</button>
        </p>
      )}
    </div>
  );
}
