import { useEffect, useRef, useState } from "react";
import {
  algorithmExplanation,
  describeTraceEvent,
  priorityRule,
  type ExplorationState,
} from "../utils/exploration";
import { algorithms, names, number } from "../utils/format";
import type { Algorithm, Route } from "../model/types";
import { Icon } from "./Icon";

const SPEEDS = [
  { label: "Lenta", eventsPerSecond: 4 },
  { label: "Normal", eventsPerSecond: 12 },
  { label: "Rápida", eventsPerSecond: 40 },
];

/** Reproduce la traza a un ritmo visual: avanza `onStep(step + 1)` mientras
 * `playing`. Solo cambia el índice; nunca recalcula el algoritmo. */
export function useTracePlayer(
  step: number,
  total: number,
  onStep: (n: number) => void,
) {
  const [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1);
  const latest = useRef({ step, total, onStep });
  latest.current = { step, total, onStep };
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const { step, total, onStep } = latest.current;
      if (step >= total) setPlaying(false);
      else onStep(step + 1);
    }, 1000 / SPEEDS[speed].eventsPerSecond);
    return () => clearInterval(timer);
  }, [playing, speed]);
  useEffect(() => {
    if (step >= total) setPlaying(false);
  }, [step, total]);
  return { playing, setPlaying, speed, setSpeed };
}

export function ExplorerLegend() {
  return (
    <ul className="explorer-legend" aria-label="Leyenda de exploración">
      <li>
        <i className="sym origin" aria-hidden="true">
          A
        </i>
        Origen
      </li>
      <li>
        <i className="sym destination" aria-hidden="true">
          B
        </i>
        Destino
      </li>
      <li>
        <i className="sym current" aria-hidden="true" />
        Expandiendo ahora (anillo grueso)
      </li>
      <li>
        <i className="sym frontier" aria-hidden="true" />
        Frontera: descubierto, sin expandir (anillo punteado)
      </li>
      <li>
        <i className="sym expanded" aria-hidden="true" />
        Ya expandido (punto tenue)
      </li>
      <li>
        <i className="sym considered" aria-hidden="true" />
        Tramo que mejoró un camino (línea punteada)
      </li>
      <li>
        <i className="sym final" aria-hidden="true" />
        Ruta final (al terminar la traza)
      </li>
      <li>
        <i className="sym closed" aria-hidden="true" />
        Tramo cerrado (rojo discontinuo)
      </li>
    </ul>
  );
}

/** Indicadores educativos: todos provienen de la traza o del resultado del
 * backend; si un dato no existe se muestra «No disponible». */
export function ExplorerInsight({
  algorithm,
  route,
  state,
  label = (id) => id,
}: {
  algorithm: Algorithm;
  route?: Route;
  state: ExplorationState;
  label?: (id: string) => string;
}) {
  const na = "No disponible";
  const value = (n: number | undefined, unit = "") =>
    n == null ? na : `${number(n, 1)}${unit}`;
  const stats: [string, string][] = [
    ["Paso", `${state.step} de ${state.total}`],
    ["Nodo actual", state.current ? label(state.current) : "—"],
    ["Nodos expandidos", String(state.expandedCount)],
    [
      "Frontera",
      state.step === 0
        ? "—"
        : state.frontierSize == null
          ? na
          : `${state.frontierSize} nodos`,
    ],
    algorithm === "bfs"
      ? ["Nivel (tramos desde A)", state.step ? value(state.depth) : "—"]
      : ["g(n) costo acumulado", state.step ? value(state.g, " s") : "—"],
  ];
  if (algorithm === "astar")
    stats.push(
      ["h(n) estimación restante", state.step ? value(state.h, " s") : "—"],
      ["f(n) = g + h", state.step ? value(state.f, " s") : "—"],
    );
  stats.push(
    [
      "Costo final",
      route
        ? route.reachable
          ? `${number(route.cost_seconds)} s virtuales`
          : "Sin camino"
        : na,
    ],
    [
      "Tramos de la ruta",
      route ? (route.reachable ? String(route.hops) : "—") : na,
    ],
    ["Tiempo computacional", route ? `${number(route.elapsed_ms, 2)} ms` : na],
  );
  return (
    <div className="explorer-insight">
      <div className={`formula ${algorithm}`}>
        <span>{names[algorithm]}</span>
        <code>{priorityRule[algorithm]}</code>
      </div>
      <p className="explorer-copy">{algorithmExplanation[algorithm]}</p>
      <dl className="explorer-stats">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="explorer-event" aria-live="polite">
        {describeTraceEvent(state.event, label)}
      </p>
      {state.done && route && !route.reachable && (
        <p className="explorer-unreachable" role="status">
          La frontera se vació sin alcanzar B: el destino es inalcanzable con
          los cierres actuales.
        </p>
      )}
      {route?.heuristic_warning && (
        <p className="explorer-warning">{route.heuristic_warning}</p>
      )}
      {algorithm === "bfs" && (
        <p className="explorer-note">
          En BFS, g(n) no decide el orden; el costo final se mide sobre el
          camino de menos tramos.
        </p>
      )}
    </div>
  );
}

type Props = {
  algorithm: Algorithm;
  onAlgorithm: (a: Algorithm) => void;
  route?: Route;
  state: ExplorationState;
  onStep: (n: number) => void;
  label?: (id: string) => string;
  disabled?: boolean;
  loading?: boolean;
};

export function AlgorithmExplorer({
  algorithm,
  onAlgorithm,
  route,
  state,
  onStep,
  label,
  disabled,
  loading,
}: Props) {
  const { playing, setPlaying, speed, setSpeed } = useTracePlayer(
    state.step,
    state.total,
    onStep,
  );
  const empty = !route || state.total === 0;
  return (
    <section className="algorithm-explorer" aria-label="Explorar algoritmo">
      <div className="dock-title">
        <div>
          <span className="dock-eyebrow">PASO A PASO · TRAZA DEL BACKEND</span>
          <h2>Explorar algoritmo</h2>
        </div>
        <Icon name="explore" />
      </div>
      <div
        className="explorer-algorithms"
        role="group"
        aria-label="Algoritmo a explorar"
      >
        {algorithms.map((a) => (
          <button
            key={a}
            className={`${a} ${a === algorithm ? "active" : ""}`}
            aria-pressed={a === algorithm}
            disabled={disabled}
            onClick={() => {
              setPlaying(false);
              onAlgorithm(a);
            }}
          >
            {names[a]}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="dock-copy">Calculando la traza…</p>
      ) : empty ? (
        <div className="dock-empty">
          <Icon name="explore" size={35} />
          <p>
            {route
              ? "La traza está vacía: el origen o el destino están cerrados."
              : "Elige A y B para obtener la traza de búsqueda."}
          </p>
        </div>
      ) : null}
      <div className="explorer-controls">
        <button
          className="explorer-play"
          disabled={empty || disabled}
          aria-label={
            playing
              ? "Pausar exploración"
              : state.step === 0
                ? "Iniciar exploración"
                : "Continuar exploración"
          }
          onClick={() => {
            if (state.step >= state.total) onStep(0);
            setPlaying((p) => !p);
          }}
        >
          <Icon name={playing ? "pause" : "play"} size={16} />
          {playing ? "Pausar" : state.step === 0 ? "Iniciar" : "Continuar"}
        </button>
        <button
          aria-label="Retroceder un paso"
          disabled={empty || disabled || state.step === 0}
          onClick={() => {
            setPlaying(false);
            onStep(state.step - 1);
          }}
        >
          ◂ Paso
        </button>
        <button
          aria-label="Avanzar un paso"
          disabled={empty || disabled || state.step >= state.total}
          onClick={() => {
            setPlaying(false);
            onStep(state.step + 1);
          }}
        >
          Paso ▸
        </button>
        <button
          aria-label="Reiniciar exploración"
          disabled={empty || disabled}
          onClick={() => {
            setPlaying(false);
            onStep(0);
          }}
        >
          <Icon name="reset" size={15} />
        </button>
        <select
          aria-label="Velocidad de exploración"
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        >
          {SPEEDS.map((s, i) => (
            <option key={s.label} value={i}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <label className="explorer-timeline">
        <span>
          Línea temporal · paso {state.step}/{state.total}
        </span>
        <input
          aria-label="Línea temporal de exploración"
          type="range"
          min="0"
          max={state.total}
          value={state.step}
          disabled={empty || disabled}
          onChange={(e) => {
            setPlaying(false);
            onStep(Number(e.target.value));
          }}
        />
      </label>
      <ExplorerInsight
        algorithm={algorithm}
        route={route}
        state={state}
        label={label}
      />
      <ExplorerLegend />
    </section>
  );
}
