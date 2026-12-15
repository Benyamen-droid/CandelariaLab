import { useState } from "react";
import { names, number, algorithms } from "../utils/format";
import { Icon } from "./Icon";
import type { Algorithm, Comparison, Simulation, Snapshot } from "../model/types";

type Props = {
  data?: Comparison;
  algorithm: Algorithm;
  sim?: Simulation;
  snap?: Snapshot;
  onChoose: (a: Algorithm) => void;
  onCase: () => void;
  busy: boolean;
  canCompare: boolean;
};

export function Findings({
  data,
  algorithm,
  sim,
  snap,
  onChoose,
  onCase,
  busy,
  canCompare,
}: Props) {
  const [measure, setMeasure] = useState<"expanded_count" | "cost_seconds">(
    "expanded_count",
  );
  const result = data?.results,
    route = result?.[algorithm];
  const bfs = result?.bfs,
    dij = result?.dijkstra,
    astar = result?.astar;
  const gap = (bfs?.cost_seconds ?? 0) - (dij?.cost_seconds ?? 0);
  const diff = (dij?.expanded_count ?? 0) - (astar?.expanded_count ?? 0);
  const max = Math.max(1, ...algorithms.map((a) => result?.[a][measure] ?? 0));
  const m = sim?.final_metrics;
  return (
    <section className="findings">
      <div className="section-kicker">Lectura del experimento</div>
      <h2>
        {!route
          ? "Calculando rutas…"
          : !route.reachable
            ? "El destino está aislado"
            : !route.hops
              ? "El viaje termina en el origen"
              : gap > 0.01
                ? "¿Menos tramos o menor costo?"
                : "¿Cuánto explora cada algoritmo?"}
      </h2>
      <p>
        {!route
          ? "Elige un punto de salida y un destino."
          : !route.reachable
            ? "Ninguna ruta conecta A y B con las restricciones actuales. Revisa los cierres y la carga fija."
            : !route.hops
              ? "A y B coinciden. Cambia un punto para comparar recorridos."
              : gap > 0.01
                ? "BFS usa " +
                  bfs?.hops +
                  " tramos. Dijkstra usa " +
                  dij?.hops +
                  " y reduce el costo inicial en " +
                  number(gap) +
                  " s virtuales."
                : "Los tres métodos empatan en costo redondeado. Compara cuántos nodos procesan para llegar a B."}
      </p>
      <div
        className="metric-switch"
        role="group"
        aria-label="Medida de las barras"
      >
        <button
          aria-pressed={measure === "expanded_count"}
          onClick={() => setMeasure("expanded_count")}
        >
          Nodos expandidos
        </button>
        <button
          aria-pressed={measure === "cost_seconds"}
          onClick={() => setMeasure("cost_seconds")}
        >
          Costo inicial
        </button>
      </div>
      <div className="bar-plot">
        {algorithms.map((a) => {
          const n = result?.[a][measure];
          return (
            <button
              key={a}
              className={"reading-bar " + a}
              onClick={() => onChoose(a)}
              disabled={!result || busy}
              aria-pressed={a === algorithm}
              aria-label={
                "Mostrar recorrido de " +
                names[a] +
                ", " +
                (n == null
                  ? "sin dato"
                  : number(n) +
                    (measure === "cost_seconds" ? " segundos" : " nodos"))
              }
            >
              <strong>{names[a]}</strong>
              <span>
                <i style={{ width: String((100 * (n ?? 0)) / max) + "%" }} />
              </span>
              <b>
                {n == null
                  ? "—"
                  : number(n) + (measure === "cost_seconds" ? " s" : "")}
              </b>
            </button>
          );
        })}
      </div>
      {route?.reachable && !!route.hops && (
        <p className="conclusion">
          {diff > 0
            ? "A* alcanza el mismo costo que Dijkstra y expande " +
              diff +
              " nodos menos."
            : diff === 0
              ? "A* y Dijkstra expanden la misma cantidad de nodos."
              : "En esta consulta Dijkstra expande " +
                -diff +
                " nodos menos que A*."}
        </p>
      )}
      {m && snap && (
        <div className="run-summary">
          <div className="section-kicker">
            Resultado final · {names[algorithm]}
          </div>
          <h3>
            {m.arrived} de {m.scheduled} unidades llegaron
          </h3>
          <svg
            viewBox="0 0 248 58"
            role="img"
            aria-label={
              "Llegadas acumuladas hasta el final. El marcador indica el intervalo " +
              snap.tick
            }
          >
            {[5, 28, 52].map((y) => (
              <line
                key={y}
                x1="1"
                x2="247"
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeDasharray="3 4"
                opacity=".3"
              />
            ))}
            <polyline
              points={sim.snapshots
                .map(
                  (s, i) =>
                    1 +
                    (i * 246) / Math.max(1, sim.snapshots.length - 1) +
                    "," +
                    (52 - (47 * s.metrics.arrived) / Math.max(1, m.scheduled)),
                )
                .join(" ")}
              stroke="#46e5bd"
              fill="none"
              strokeWidth="2.2"
            />
            <line
              x1={1 + (246 * snap.tick) / Math.max(1, sim.snapshots.length - 1)}
              x2={1 + (246 * snap.tick) / Math.max(1, sim.snapshots.length - 1)}
              y1={1}
              y2={56}
              stroke="#ffc16d"
              strokeWidth={2}
            />
          </svg>
          <p>
            Viaje medio de quienes llegaron{" "}
            <b>
              {m.mean_travel_seconds == null
                ? "—"
                : number(m.mean_travel_seconds) + " s"}
            </b>
            . Máximo en espera <b>{m.max_queue}</b>.
          </p>
        </div>
      )}
      <div className="guided">
        <div className="section-kicker">Ensayo guiado</div>
        <h3>¿Qué pasa al cerrar una calle?</h3>
        <p>
          Compara el recorrido con el desvío al cerrar el tramo central y sus
          cruces. Se conservan A, B y la demanda.
        </p>
        <button
          className="try-pair"
          disabled={busy || !canCompare}
          onClick={onCase}
        >
          <Icon name="split" size={17} />
          {busy ? "Calculando…" : "Comparar antes y después"}
        </button>
        {!canCompare && !busy && (
          <small>Necesitas una ruta con al menos un tramo.</small>
        )}
      </div>
    </section>
  );
}
