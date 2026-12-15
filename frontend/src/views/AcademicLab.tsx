import { Results } from "../components/Results";
import { Flow } from "../components/Flow";
import { algorithms, names } from "../utils/format";
import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { Network } from "../components/Network";
import {
  ExplorerInsight,
  ExplorerLegend,
} from "../components/AlgorithmExplorer";
import { explorationState } from "../utils/exploration";
import { csv, download, report, WARNING } from "../services/export";
import type { Algorithm, Comparison, Scenario, Simulation } from "../model/types";
function describeEvent(
  event: { type: string; node_id: string; edge_id: string | null } | undefined,
) {
  if (!event) return "";
  return event.type === "expand"
    ? `Expandir nodo ${event.node_id}`
    : event.type === "relax"
      ? `Relajar arista ${event.edge_id} hacia ${event.node_id}`
      : `Finalizar búsqueda en ${event.node_id}`;
}
export default function App() {
  const [catalog, setCatalog] = useState<
    { id: string; title: string; source_type?: string }[]
  >([]);
  const [id, setId] = useState("congestion_norte");
  const [scenario, setScenario] = useState<Scenario>();
  const [start, setStart] = useState("S0"),
    [end, setEnd] = useState("S11");
  const [nodeMode, setNodeMode] = useState("origin");
  const [algorithm, setAlgorithm] = useState<Algorithm>("dijkstra");
  const [seed, setSeed] = useState(42),
    [duration, setDuration] = useState(120);
  const [comparison, setComparison] = useState<Comparison>(),
    [simulation, setSimulation] = useState<Simulation>();
  const [trace, setTrace] = useState(0),
    [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(false),
    [searchPlaying, setSearchPlaying] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const c = new AbortController();
    api<typeof catalog>("scenarios", undefined, c.signal)
      .then((data) =>
        setCatalog(
          data.filter((s) => (s.source_type ?? "synthetic") === "synthetic"),
        ),
      )
      .catch((e) => {
        if (!c.signal.aborted)
          setError("No se pudo conectar con la API. " + e.message);
      });
    return () => c.abort();
  }, [reload]);
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setError("");
    setScenario(undefined);
    setComparison(undefined);
    setSimulation(undefined);
    setPlaying(false);
    setSearchPlaying(false);
    setTrace(0);
    setTick(0);
    api<Scenario>(`scenarios/${id}`, undefined, c.signal)
      .then((s) => {
        setScenario(s);
        setSeed(s.simulation_params.default_seed);
        setDuration(s.simulation_params.default_duration_ticks);
        setStart("S0");
        setEnd("S11");
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError("No se pudo cargar el escenario. " + e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [id, reload]);
  const selected = comparison?.results[algorithm];
  const maxTrace = selected?.search_trace.length ?? 0;
  useEffect(() => {
    if (!playing || !simulation) return;
    const timer = setInterval(
      () =>
        setTick((t) => {
          if (t >= simulation.snapshots.length - 1) {
            setPlaying(false);
            return t;
          }
          return t + 1;
        }),
      200,
    );
    return () => clearInterval(timer);
  }, [playing, simulation]);
  useEffect(() => {
    if (!searchPlaying) return;
    const timer = setInterval(
      () =>
        setTrace((t) => {
          if (t >= maxTrace) {
            setSearchPlaying(false);
            return t;
          }
          return t + 1;
        }),
      220,
    );
    return () => clearInterval(timer);
  }, [searchPlaying, maxTrace]);
  function invalidate() {
    setComparison(undefined);
    setSimulation(undefined);
    setPlaying(false);
    setSearchPlaying(false);
    setTrace(0);
    setTick(0);
    setError("");
  }
  function edit(next: Scenario) {
    invalidate();
    setScenario(next);
  }
  function toggle(edgeId: string) {
    if (scenario)
      edit({
        ...scenario,
        edges: scenario.edges.map((e) =>
          e.id === edgeId ? { ...e, enabled: !e.enabled } : e,
        ),
      });
  }
  async function execute(kind: "routes" | "simulation") {
    if (!scenario || !form.current?.reportValidity()) return;
    setBusy(true);
    setError("");
    setPlaying(false);
    setSearchPlaying(false);
    const edits = {
      scenario_id: id,
      enabled_overrides: Object.fromEntries(
        scenario.edges.map((e) => [e.id, e.enabled]),
      ),
      occupancy_overrides: Object.fromEntries(
        scenario.edges.map((e) => [e.id, e.background_occupancy_units]),
      ),
    };
    try {
      if (kind === "routes") {
        const result = await api<Comparison>("routes/compare", {
          ...edits,
          start_node_id: start,
          end_node_id: end,
        });
        setComparison(result);
        setTrace(0);
      } else {
        const result = await api<Simulation>("simulations/run", {
          ...edits,
          algorithm,
          seed,
          duration_ticks: duration,
          demand_waves: scenario.demand_waves,
        });
        setSimulation(result);
        setTick(0);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "API sin responder");
    } finally {
      setBusy(false);
    }
  }
  function exportData(format: "json" | "csv") {
    if (!scenario) return;
    const data = report(scenario, comparison, simulation, seed, algorithm);
    download(
      format === "json" ? JSON.stringify(data, null, 2) : csv(data),
      format === "json" ? "application/json" : "text/csv;charset=utf-8",
      `candelarialab-${id}.${format}`,
    );
  }
  const snapshot = simulation?.snapshots[tick];
  const visited =
    selected?.search_trace
      .slice(0, trace)
      .filter((e) => e.type === "expand")
      .map((e) => e.node_id) ?? [];
  // Mismo estado reconstruido desde la traza que en el mapa de Puno.
  const exploration = explorationState(selected, trace);
  const relaxed =
    selected?.search_trace
      .slice(0, trace)
      .filter((e) => e.type === "relax")
      .map((e) => e.edge_id!)
      .filter(Boolean) ?? [];
  return (
    <>
      <div className="warning" role="note">
        <span aria-hidden="true">ⓘ</span> {WARNING}
      </div>
      <main>
        <div className="page-title">
          <div>
            <p className="eyebrow">
              LABORATORIO DE GRAFOS · 5 ESCENARIOS SINTÉTICOS
            </p>
            <h1>Una red. Tres formas de explorar.</h1>
            <p>
              Modifica el grafo, observa las colas y compara las decisiones de
              cada algoritmo.
            </p>
          </div>
          <span className="local-badge">● Entorno local</span>
        </div>
        {error && (
          <div role="alert" className="error">
            {error}{" "}
            <button onClick={() => setReload((r) => r + 1)}>
              Reintentar carga
            </button>
          </div>
        )}
        <div className="workspace">
          <aside className="panel controls">
            <div className="panel-heading">
              <span className="index">01</span>
              <h2>Configura el experimento</h2>
            </div>
            <form
              ref={form}
              onSubmit={(e) => {
                e.preventDefault();
                void execute("routes");
              }}
            >
              <fieldset disabled={busy}>
                <label>
                  Escenario
                  <select value={id} onChange={(e) => setId(e.target.value)}>
                    {catalog.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>
                {scenario && (
                  <>
                    <p className="description">{scenario.description}</p>
                    <div className="two-cols">
                      <label>
                        Origen
                        <select
                          value={start}
                          onChange={(e) => {
                            invalidate();
                            setStart(e.target.value);
                          }}
                        >
                          {scenario.nodes.map((n) => (
                            <option key={n.id}>{n.id}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Destino
                        <select
                          value={end}
                          onChange={(e) => {
                            invalidate();
                            setEnd(e.target.value);
                          }}
                        >
                          {scenario.nodes.map((n) => (
                            <option key={n.id}>{n.id}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      Al seleccionar un nodo
                      <select
                        value={nodeMode}
                        onChange={(e) => setNodeMode(e.target.value)}
                      >
                        <option value="origin">Cambiar origen</option>
                        <option value="destination">Cambiar destino</option>
                      </select>
                    </label>
                    <label>
                      Algoritmo para visualizar
                      <select
                        value={algorithm}
                        onChange={(e) => {
                          setAlgorithm(e.target.value as Algorithm);
                          setSimulation(undefined);
                          setPlaying(false);
                          setSearchPlaying(false);
                          setTrace(0);
                          setTick(0);
                        }}
                      >
                        {algorithms.map((a) => (
                          <option key={a} value={a}>
                            {names[a]} ·{" "}
                            {a === "bfs" ? "menos saltos" : "menor costo"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="primary full" type="submit">
                      Comparar los tres <span>↗</span>
                    </button>
                    <p className="micro">
                      Un mismo snapshot de pesos para las tres búsquedas.
                    </p>
                    <div className="rule" />
                    <h3>Reloj y demanda</h3>
                    <div className="two-cols">
                      <label>
                        Semilla
                        <input
                          required
                          type="number"
                          min="0"
                          max="4294967295"
                          step="1"
                          value={seed}
                          onChange={(e) => {
                            invalidate();
                            setSeed(Number(e.target.value));
                          }}
                        />
                      </label>
                      <label>
                        Duración (ticks)
                        <input
                          required
                          type="number"
                          min="1"
                          max="1200"
                          step="1"
                          value={duration}
                          onChange={(e) => {
                            invalidate();
                            setDuration(Number(e.target.value));
                          }}
                        />
                      </label>
                    </div>
                    <p className="micro">
                      1 tick = 10 s virtuales · 1 unidad ={" "}
                      {scenario.units_per_group} peatones ficticios.
                    </p>
                    <details>
                      <summary>
                        Editar oleadas ({scenario.demand_waves.length})
                      </summary>
                      {scenario.demand_waves.map((w, i) => (
                        <div className="wave" key={i}>
                          <strong>
                            Oleada {i + 1} · {w.origin} → {w.destination}
                          </strong>
                          <div className="two-cols">
                            {(["origin", "destination"] as const).map((key) => (
                              <label key={key}>
                                {key === "origin"
                                  ? "Origen de oleada"
                                  : "Destino de oleada"}
                                <select
                                  aria-label={`${key} oleada ${i + 1}`}
                                  value={w[key]}
                                  onChange={(e) =>
                                    edit({
                                      ...scenario,
                                      demand_waves: scenario.demand_waves.map(
                                        (wave, j) =>
                                          j === i
                                            ? { ...wave, [key]: e.target.value }
                                            : wave,
                                      ),
                                    })
                                  }
                                >
                                  {scenario.nodes.map((n) => (
                                    <option key={n.id}>{n.id}</option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </div>
                          <div className="two-cols">
                            {(["tick", "units"] as const).map((key) => (
                              <label key={key}>
                                {key === "tick"
                                  ? "Tick de emisión"
                                  : "Unidades"}
                                <input
                                  aria-label={`${key} oleada ${i + 1}`}
                                  required
                                  type="number"
                                  min={key === "tick" ? 0 : 1}
                                  max={key === "tick" ? 1200 : 10000}
                                  step="1"
                                  value={w[key]}
                                  onChange={(e) =>
                                    edit({
                                      ...scenario,
                                      demand_waves: scenario.demand_waves.map(
                                        (wave, j) =>
                                          j === i
                                            ? {
                                                ...wave,
                                                [key]: Number(e.target.value),
                                              }
                                            : wave,
                                      ),
                                    })
                                  }
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </details>
                    <button
                      type="button"
                      className="secondary full"
                      onClick={() => void execute("simulation")}
                    >
                      Ejecutar simulación <span>▷</span>
                    </button>
                    <button
                      type="button"
                      className="ghost full"
                      onClick={() => setReload((r) => r + 1)}
                    >
                      ↺ Restaurar escenario original
                    </button>
                  </>
                )}
              </fieldset>
            </form>
          </aside>
          <section className="canvas-column">
            <div className="panel map-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">02 / RED DIRIGIDA</span>
                  <h2>Plano experimental</h2>
                </div>
                <span className="data-tag">DATOS SIMULADOS</span>
              </div>
              {scenario ? (
                <>
                  <div className="map-meta">
                    <span>
                      {scenario.nodes.length} nodos / {scenario.edges.length}{" "}
                      aristas
                    </span>
                    <span>
                      {scenario.edges.filter((e) => !e.enabled).length} cierres
                      iniciales
                    </span>
                  </div>
                  <Network
                    scenario={scenario}
                    route={trace > 0 ? relaxed : (selected?.edge_ids ?? [])}
                    visited={visited}
                    frontier={trace > 0 ? [...exploration.frontier] : []}
                    current={exploration.current}
                    start={start}
                    end={end}
                    snapshot={snapshot}
                    disabled={busy}
                    onNode={(n) => {
                      invalidate();
                      if (nodeMode === "origin") setStart(n);
                      else setEnd(n);
                    }}
                    onEdge={toggle}
                  />
                  <div className="legend">
                    <span>
                      <i className="neutral" />
                      Abierta →
                    </span>
                    <span>
                      <i className="loaded" />
                      Carga externa
                    </span>
                    <span>
                      <i className="closed" />
                      Cerrada - -
                    </span>
                    <span>
                      <i className="route" />
                      Ruta / exploración
                    </span>
                    <span>■ Unidades agregadas</span>
                  </div>
                </>
              ) : (
                <div className="empty">
                  {busy ? "Cargando red…" : "Conecta la API para comenzar."}
                </div>
              )}
            </div>
            <div className="panel timeline">
              <div className="panel-heading">
                <h2>Exploración de {names[algorithm]}</h2>
                <span className="mono">
                  {trace} / {maxTrace} eventos
                </span>
              </div>
              <div className="playback">
                <button
                  disabled={!selected || trace >= maxTrace || busy}
                  onClick={() => setSearchPlaying(!searchPlaying)}
                >
                  {searchPlaying ? "Pausar búsqueda" : "Reproducir búsqueda"}
                </button>
                <button
                  disabled={!selected || trace >= maxTrace || busy}
                  onClick={() => {
                    setSearchPlaying(false);
                    setTrace((t) => Math.min(maxTrace, t + 1));
                  }}
                >
                  Paso de búsqueda
                </button>
                <button
                  disabled={!selected || trace === 0 || busy}
                  onClick={() => {
                    setSearchPlaying(false);
                    setTrace((t) => Math.max(0, t - 1));
                  }}
                >
                  Retroceder paso
                </button>
                <button
                  onClick={() => {
                    setSearchPlaying(false);
                    setTrace(0);
                  }}
                >
                  Reiniciar búsqueda
                </button>
              </div>
              <input
                aria-label="Paso de exploración"
                type="range"
                min="0"
                max={maxTrace}
                value={trace}
                onChange={(e) => {
                  setSearchPlaying(false);
                  setTrace(Number(e.target.value));
                }}
              />
              <p className="micro" aria-live="polite">
                {trace
                  ? describeEvent(selected?.search_trace[trace - 1])
                  : "Calcula las rutas para inspeccionar extracciones, relajaciones y finalización."}
              </p>
              {selected && (
                <details className="synthetic-insight" open>
                  <summary>Panel educativo de {names[algorithm]}</summary>
                  <ExplorerInsight
                    algorithm={algorithm}
                    route={selected}
                    state={exploration}
                  />
                  <ExplorerLegend />
                </details>
              )}
            </div>
          </section>
        </div>
        <Results
          comparison={comparison}
          simulation={simulation}
          algorithm={algorithm}
          exportData={exportData}
        />
        <Flow
          simulation={simulation}
          tick={tick}
          duration={duration}
          busy={busy}
          playing={playing}
          setPlaying={setPlaying}
          setTick={setTick}
        />
        {scenario && (
          <section className="panel editor">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">05 / EDITOR DE PROPIEDADES</span>
                <h2>Tramos y cargas iniciales</h2>
              </div>
              <span className="micro">Cada sentido es independiente</span>
            </div>
            <details>
              <summary>
                Editar {scenario.edges.length} aristas dirigidas
              </summary>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tramo</th>
                      <th>Dirección</th>
                      <th>Longitud ficticia</th>
                      <th>Capacidad simultánea</th>
                      <th>Entrada / tick</th>
                      <th>Admisión</th>
                      <th>Carga de fondo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scenario.edges.map((e) => (
                      <tr key={e.id}>
                        <th>{e.id}</th>
                        <td>
                          {e.from} → {e.to}
                        </td>
                        <td>{e.length_m} m</td>
                        <td>{e.occupancy_capacity_units} u.</td>
                        <td>{e.throughput_units_per_tick} u.</td>
                        <td>
                          <button
                            disabled={busy}
                            aria-label={`Cambiar cierre ${e.id}`}
                            aria-pressed={!e.enabled}
                            className={!e.enabled ? "closed-button" : ""}
                            onClick={() => toggle(e.id)}
                          >
                            {e.enabled ? "Abierta" : "Cerrada"}
                          </button>
                        </td>
                        <td>
                          <input
                            aria-label={`Carga ${e.id}`}
                            disabled={busy}
                            type="number"
                            min="0"
                            max={e.occupancy_capacity_units}
                            step="1"
                            value={e.background_occupancy_units}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              if (
                                !Number.isInteger(value) ||
                                value < 0 ||
                                value > e.occupancy_capacity_units
                              ) {
                                setError(
                                  `Carga ${e.id}: entero entre 0 y ${e.occupancy_capacity_units}`,
                                );
                                return;
                              }
                              edit({
                                ...scenario,
                                edges: scenario.edges.map((edge) =>
                                  edge.id === e.id
                                    ? {
                                        ...edge,
                                        background_occupancy_units: value,
                                      }
                                    : edge,
                                ),
                              });
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <details>
              <summary>Tabla de nodos y coordenadas ficticias</summary>
              <table>
                <thead>
                  <tr>
                    <th>Nodo</th>
                    <th>Descripción</th>
                    <th>X (m)</th>
                    <th>Y (m)</th>
                  </tr>
                </thead>
                <tbody>
                  {scenario.nodes.map((n) => (
                    <tr key={n.id}>
                      <th>{n.id}</th>
                      <td>{n.label}</td>
                      <td>{n.x_m}</td>
                      <td>{n.y_m}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
        )}
        <footer>
          <b>CandelariaLab</b>
          <span>
            Modelo educativo sin calibración empírica · Sin datos personales ·
            Red sintética
          </span>
          <span>V1 / 2026</span>
        </footer>
      </main>
    </>
  );
}
