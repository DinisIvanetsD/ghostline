import { Trophy, X } from "lucide-react";
import type { Run, Trail } from "../types";
import { courseDuration, formatDelta, formatTime, sectorTimes } from "../lib/analysis";

interface Props {
  run: Run;
  trail: Trail;
  /** Best run before this one; undefined on the first run of a trail. */
  previousBest?: Run;
  onClose: () => void;
}

/** What the rider wants to know right after saving a run. */
export function RunResult({ run, trail, previousBest, onClose }: Props) {
  const time = courseDuration(run, trail);
  const delta = previousBest ? time - courseDuration(previousBest, trail) : null;
  const reference = previousBest ? sectorTimes(previousBest, trail) : [];
  const losses = previousBest ? sectorTimes(run, trail).map((value, i) => value - reference[i]) : [];
  const loss = Math.max(0, ...losses);
  const worst = losses.indexOf(loss);
  const isBest = delta !== null && delta < -0.005;
  return (
    <section className="panel run-result" aria-label="Resultado da run">
      <div>
        <span className="run-result-title">
          {isBest && <Trophy size={16} />}
          {delta === null ? "Primeiro tempo nesta pista" : isBest ? "Novo melhor tempo" : "Run guardada"}
        </span>
        <strong className="run-result-time">{formatTime(time)}</strong>
      </div>
      {delta !== null && (
        <p>
          <b className={delta > 0.005 ? "lost" : "gained"}>{formatDelta(delta)}</b> para o melhor tempo anterior
          <br />
          {loss > 0.05
            ? <>Maior perda: S{worst + 1} · {trail.sectorNames[worst] ?? `Setor ${worst + 1}`} <b className="lost">{formatDelta(loss)}</b></>
            : "Sem perdas em nenhum setor."}
        </p>
      )}
      <button className="icon-button" aria-label="Fechar resultado" onClick={onClose}><X size={18} /></button>
    </section>
  );
}
