import { algorithms, names, number } from "../utils/format";
import type { Algorithm, Route, Snapshot } from "../model/types";
import { Icon } from "./Icon";

type Props = {
  algorithm: Algorithm;
  onAlgorithm: (a: Algorithm) => void;
  route?: Route;
  snapshot?: Snapshot;
  tick: number;
  lastTick: number;
  hasSimulation: boolean;
  playing: boolean;
  busy: boolean;
  originLabel: string;
  destinationLabel: string;
  onPlay: () => void;
  onStep: () => void;
  onRestart: () => void;
  onRun: () => void;
  onCompare: () => void;
  onExit: () => void;
  heat?: boolean;
  onHeatChange?: (on: boolean) => void;
  /** Edición de cierres durante la exposición (reutiliza los cierres del
   * laboratorio: mismo historial, deshacer y bloqueo de cruces). */
  closures?: {
    editing: boolean;
    onToggleEditing: () => void;
    closedStreets: number;
    blockedCrossings: number;
    canUndo: boolean;
    onUndo: () => void;
    onReopenAll: () => void;
    notice: string;
  };
};

/** Superposición para proyector: pocos controles, cifras grandes y solo
 * métricas disponibles. No modifica datos: reutiliza el estado del laboratorio. */
export function PresentationHud(p: Props) {
  const m = p.snapshot?.metrics;
  const tiles: [string, string][] = [
    ["Algoritmo", names[p.algorithm]],
    [
      "Costo de ruta",
      p.route
        ? p.route.reachable
          ? `${number(p.route.cost_seconds)} s`
          : "Sin camino"
        : "—",
    ],
  ];
  if (m)
    tiles.push(
      ["Llegaron", `${m.arrived} u.`],
      ["Esperando", `${m.waiting} u.`],
      ["Tick", `${p.tick} / ${p.lastTick}`],
    );
  return (
    <div
      className="presentation-hud"
      role="region"
      aria-label="Modo exposición"
    >
      <div className="hud-brand">
        <span className="location-dot" />
        <div>
          <strong>Puno, en movimiento.</strong>
          <small>
            A · {p.originLabel} → B · {p.destinationLabel}
          </small>
        </div>
      </div>
      <dl className="hud-metrics">
        {tiles.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="hud-controls">
        <div role="group" aria-label="Algoritmo activo" className="hud-algos">
          {algorithms.map((a) => (
            <button
              key={a}
              className={a === p.algorithm ? `active ${a}` : a}
              aria-pressed={a === p.algorithm}
              disabled={p.busy}
              onClick={() => p.onAlgorithm(a)}
            >
              {names[a]}
            </button>
          ))}
        </div>
        {p.hasSimulation ? (
          <>
            <button
              className="hud-play"
              aria-label={
                p.playing ? "Pausar movimiento" : "Reproducir movimiento"
              }
              onClick={p.onPlay}
            >
              <Icon name={p.playing ? "pause" : "play"} size={20} />
            </button>
            <button
              aria-label="Avanzar un tick"
              disabled={p.tick >= p.lastTick}
              onClick={p.onStep}
            >
              ▹│
            </button>
            <button aria-label="Reiniciar reproducción" onClick={p.onRestart}>
              <Icon name="reset" size={18} />
            </button>
          </>
        ) : (
          <button className="hud-run" disabled={p.busy} onClick={p.onRun}>
            <Icon name="play" size={18} />
            {p.busy ? "Calculando…" : "Simular con " + names[p.algorithm]}
          </button>
        )}
        {p.onHeatChange && (
          <button
            aria-pressed={Boolean(p.heat)}
            className={p.heat ? "hud-heat active" : "hud-heat"}
            onClick={() => p.onHeatChange?.(!p.heat)}
          >
            Mapa de calor
          </button>
        )}
        <button onClick={p.onCompare}>
          <Icon name="split" size={18} /> Comparación
        </button>
        <button
          className="hud-exit"
          onClick={p.onExit}
          aria-label="Salir del modo exposición"
        >
          <Icon name="close" size={18} /> Salir <kbd>Esc</kbd>
        </button>
      </div>
      {p.closures && (
        <div
          className={`hud-closures${p.closures.editing ? " editing" : ""}`}
          role="group"
          aria-label="Calles cerradas"
        >
          <button
            className="hud-close-tool"
            aria-pressed={p.closures.editing}
            disabled={p.busy}
            onClick={p.closures.onToggleEditing}
          >
            <Icon name="street" size={18} />
            {p.closures.editing ? "Terminar cierres" : "Cerrar o abrir calles"}
          </button>
          <span className="hud-closed-count" aria-live="polite">
            {p.closures.closedStreets}{" "}
            {p.closures.closedStreets === 1
              ? "calle cerrada"
              : "calles cerradas"}
            {p.closures.blockedCrossings > 0 &&
              ` · ${p.closures.blockedCrossings} ${p.closures.blockedCrossings === 1 ? "cruce bloqueado" : "cruces bloqueados"}`}
          </span>
          <button
            disabled={p.busy || !p.closures.canUndo}
            onClick={p.closures.onUndo}
            aria-label="Deshacer último cambio de cierres"
          >
            <Icon name="undo" size={17} /> Deshacer
          </button>
          <button
            disabled={
              p.busy ||
              (p.closures.closedStreets === 0 &&
                p.closures.blockedCrossings === 0)
            }
            onClick={p.closures.onReopenAll}
          >
            Reabrir todas
          </button>
          <p className="hud-closure-hint" aria-live="polite">
            {p.closures.editing
              ? "Pulsa una calle del mapa para cerrarla; pulsa una calle roja para reabrirla."
              : p.closures.notice}
          </p>
        </div>
      )}
    </div>
  );
}
