import type { Algorithm, Comparison, Simulation } from "../model/types";
import { algorithms, names, number } from "../utils/format";
type Props = {
  comparison?: Comparison;
  simulation?: Simulation;
  algorithm: Algorithm;
  exportData: (format: "json" | "csv") => void;
};
export function Results({
  comparison,
  simulation,
  algorithm,
  exportData,
}: Props) {
  return (
    <section className="panel results">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">03 / RESULTADOS REPRODUCIBLES</span>
          <h2>Compara decisiones, no solo distancias</h2>
        </div>
        <div className="export">
          <button
            disabled={!comparison && !simulation}
            onClick={() => exportData("json")}
          >
            ↓ JSON
          </button>
          <button
            disabled={!comparison && !simulation}
            onClick={() => exportData("csv")}
          >
            ↓ CSV
          </button>
        </div>
      </div>
      <p className="micro">
        BFS minimiza aristas. Dijkstra y A* minimizan el mismo costo ponderado.
        Los segundos de costo son virtuales; los ms miden tiempo real de
        cálculo.
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Algoritmo / objetivo</th>
              <th>Camino</th>
              <th>Saltos</th>
              <th>Costo (s virtuales)</th>
              <th>Expansiones</th>
              <th>Cálculo (ms)</th>
            </tr>
          </thead>
          <tbody>
            {algorithms.map((a) => {
              const r = comparison?.results[a];
              return (
                <tr key={a} className={a === algorithm ? "selected" : ""}>
                  <th>
                    {names[a]}
                    <small>
                      {a === "bfs"
                        ? "Mínimo de aristas"
                        : "Mínimo costo ponderado"}
                    </small>
                  </th>
                  <td className="route-path">
                    {r
                      ? r.reachable
                        ? r.node_ids.join(" → ")
                        : "Sin camino disponible"
                      : "Pendiente de cálculo"}
                  </td>
                  <td>{number(r?.hops, 0)}</td>
                  <td>{number(r?.cost_seconds, 3)}</td>
                  <td>{number(r?.expanded_count, 0)}</td>
                  <td>{number(r?.elapsed_ms, 3)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
