import { segmentKey, intersections, editsFor, setSegment } from "../utils/street";
import { Findings } from "../components/Findings";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../services/api";
import { CityMap, type Tool } from "../components/CityMap";
import { csv, download, report, WARNING } from "../services/export";
import { algorithms, names, number } from "../utils/format";
import type { Algorithm, Comparison, Scenario, Simulation } from "../model/types";
import "../styles/city.css";
import { Icon } from "../components/Icon";
import { ChangesPanel } from "../components/ChangesPanel";
import { AlgorithmExplorer } from "../components/AlgorithmExplorer";
import { CompareView } from "../components/CompareView";
import { PresentationHud } from "../components/PresentationHud";
import { explorationState } from "../utils/exploration";
const toolNames: Record<Tool, string> = {
  origin: "Elegir origen",
  destination: "Elegir destino",
  close: "Cerrar tramo",
  closeNode: "Cerrar cruce",
  demand: "Añadir grupos",
  inspect: "Inspeccionar",
};
const help: Record<Tool, string> = {
  origin: "Pulsa una intersección para ubicar el punto de salida A.",
  destination: "Pulsa una intersección para elegir el destino B.",
  close:
    "Pulsa un tramo para cerrarlo o reabrirlo; también se bloquean sus cruces.",
  closeNode:
    "Pulsa una intersección para cerrarla o reabrirla: ninguna ruta podrá cruzarla.",
  demand: "Pulsa una intersección para añadir una oleada ficticia hacia B.",
  inspect:
    "Pulsa una calle para conocer su geometría y modificar su carga ficticia.",
};
export default function MapLab() {
  const [scenario, setScenario] = useState<Scenario>(),
    [original, setOriginal] = useState<Scenario>();
  const [start, setStart] = useState(""),
    [end, setEnd] = useState("");
  const [algorithm, setAlgorithm] = useState<Algorithm>("dijkstra");
  const [tool, setTool] = useState<Tool>("inspect"),
    [comparison, setComparison] = useState<Comparison>();
  const [simulation, setSimulation] = useState<Simulation>(),
    [baseline, setBaseline] = useState<{
      simulation: Simulation;
      comparison?: Comparison;
      scenario: Scenario;
      // V1.2: lo necesario para dibujar la referencia en la comparación visual.
      algorithm?: Algorithm;
      start?: string;
      end?: string;
      blockedNodes?: Set<string>;
    }>();
  const [view, setView] = useState<"map" | "compare">("map"),
    [presenting, setPresenting] = useState(false),
    [focusKey, setFocusKey] = useState(0),
    [heat, setHeat] = useState(false);
  const [busy, setBusy] = useState(false),
    [comparing, setComparing] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(
      "La línea muestra la ruta inicial. Los grupos pueden desviarse.",
    );
  const [cursor, setCursor] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(2);
  const [duration, setDuration] = useState(180),
    [seed, setSeed] = useState(42),
    [amount, setAmount] = useState(30);
  const [showAll, setShowAll] = useState(false),
    [selectedEdge, setSelectedEdge] = useState<string>();
  const [trace, setTrace] = useState(0),
    [, setTour] = useState(0),
    [reload, setReload] = useState(0);
  const [history, setHistory] = useState<
    {
      scenario: Scenario;
      start: string;
      end: string;
      description: string;
      seed: number;
      duration: number;
      amount: number;
    }[]
  >([]);
  const [dock, setDock] = useState<
    "findings" | "changes" | "street" | "explore" | "compare" | "help"
  >("findings");
  const [search, setSearch] = useState("");
  const manualCompare = useRef(0);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    setBusy(true);
    api<Scenario>("scenarios/puno_centro", undefined, c.signal)
      .then((s) => {
        setOriginal(s);
        setScenario(s);
        setStart(s.default_origin!);
        setEnd(s.default_destination!);
        setDuration(s.simulation_params.default_duration_ticks);
        setSeed(s.simulation_params.default_seed);
      })
      .catch((e) => {
        if (!c.signal.aborted)
          setError(
            "No se pudo cargar Puno. Comprueba que el backend esté encendido. " +
              e.message,
          );
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [reload]);
  // Crossings blocked in the model: those closed by hand plus both corners of
  // every closed street, so a closed street cannot be crossed either. The
  // chosen A/B points are not blocked automatically, only by hand.
  const blockedNodes = useMemo(
    () => (scenario ? intersections(scenario, start, end) : new Set<string>()),
    [scenario, start, end],
  );
  const edits = useMemo(
    () => (scenario ? editsFor(scenario, blockedNodes) : undefined),
    [scenario, blockedNodes],
  );
  useEffect(() => {
    if (
      view !== "map" ||
      presenting ||
      window.innerWidth > 1100 ||
      dock === "findings"
    )
      return;
    document
      .getElementById("experiment-dock")
      ?.scrollIntoView?.({ block: "start" });
  }, [view, dock, presenting]);
  useEffect(() => {
    if (!edits || !start || !end) return;
    const c = new AbortController();
    setComparing(true);
    const timer = setTimeout(() => {
      api<Comparison>(
        "routes/compare",
        { ...edits, start_node_id: start, end_node_id: end },
        c.signal,
      )
        .then((data) => {
          if (c.signal.aborted) return;
          setComparison(data);
          setTrace(0);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError("No se pudo comparar: " + e.message);
        })
        .finally(() => {
          if (!c.signal.aborted) setComparing(false);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [edits, start, end, reload, revision]);
  useEffect(() => {
    if (!playing || !simulation) return;
    let frame = 0,
      last = 0;
    const animate = (now: number) => {
      if (last) {
        const elapsed = Math.min(now - last, 150);
        setCursor((t) =>
          Math.min(
            simulation.snapshots.length - 1,
            t + (elapsed * speed) / 360,
          ),
        );
      }
      last = now;
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [playing, simulation, speed]);
  useEffect(() => {
    if (simulation && cursor >= simulation.snapshots.length - 1)
      setPlaying(false);
  }, [cursor, simulation]);
  const route = comparison?.results[algorithm];
  // Estado reconstruido desde la traza real; retroceder solo cambia el índice.
  const exploration = useMemo(
    () => explorationState(route, trace),
    [route, trace],
  );
  function invalidate() {
    setPlaying(false);
    setSimulation(undefined);
    setCursor(0);
    setTrace(0);
    setComparison(undefined);
    setError("");
    manualCompare.current++;
    setRevision((n) => n + 1);
  }
  function edit(s: Scenario, description = "Cambio del experimento") {
    if (scenario)
      setHistory((h) => [
        ...h.slice(-29),
        { scenario, start, end, description, seed, duration, amount },
      ]);
    invalidate();
    setScenario(s);
  }
  function chooseNode(id: string) {
    if (!scenario || busy) return;
    const node = scenario.nodes.find((n) => n.id === id)!;
    if (tool === "origin") {
      setStart(id);
      edit(
        {
          ...scenario,
          demand_waves: scenario.demand_waves.map((w, i) =>
            i === 0 ? { ...w, origin: id } : w,
          ),
        },
        "Cambiar origen",
      );
      setTool("destination");
      setNotice("Origen A seleccionado. Ahora elige un destino B.");
      setTour((t) => Math.max(t, 1));
    } else if (tool === "destination") {
      setEnd(id);
      edit(
        {
          ...scenario,
          demand_waves: scenario.demand_waves.map((w) => ({
            ...w,
            destination: id,
          })),
        },
        "Cambiar destino",
      );
      setTool("inspect");
      setNotice("Recorrido listo. Las rutas se comparan automáticamente.");
      setTour((t) => Math.max(t, 2));
    } else if (tool === "demand") {
      if (
        scenario.demand_waves.reduce((n, w) => n + w.units, 0) + amount >
        10000
      ) {
        setError("El experimento admite hasta 10000 unidades.");
        return;
      }
      edit({
        ...scenario,
        demand_waves: [
          ...scenario.demand_waves,
          { tick: 0, origin: id, destination: end, units: amount },
        ],
      });
      setNotice(
        `Añadidas ${amount} unidades ficticias en ${node.label}. Vuelve a simular para verlas.`,
      );
    } else if (tool === "closeNode") setNodeEnabled(id, node.enabled === false);
    else if (tool === "inspect")
      setNotice(`${node.label} · nodo cartográfico OSM ${node.osm_id}`);
  }
  function setNodeEnabled(id: string, enabled: boolean) {
    if (!scenario || busy) return;
    const node = scenario.nodes.find((n) => n.id === id)!;
    edit(
      {
        ...scenario,
        nodes: scenario.nodes.map((n) => (n.id === id ? { ...n, enabled } : n)),
      },
      `${enabled ? "Reabrir" : "Cerrar"} cruce ${node.label}`,
    );
    setDock("changes");
    setNotice(
      `${node.label}: cruce ${enabled ? "reabierto" : "cerrado"} en el experimento. ${enabled ? "Se recalculan las rutas." : "Ninguna ruta puede atravesarlo; reábrelo desde Cierres activos o usa Deshacer."}`,
    );
    setTour((t) => Math.max(t, 3));
  }
  function setStreetEnabled(id: string, enabled: boolean) {
    if (!scenario || busy) return;
    const edge = scenario.edges.find((e) => e.id === id)!;
    edit(
      setSegment(scenario, edge, enabled),
      (enabled ? "Reabrir " : "Cerrar ") + edge.name,
    );
    setSelectedEdge(id);
    setDock("changes");
    setNotice(
      `${edge.name}: tramo ${enabled ? "reabierto" : "cerrado"} en el experimento. ${enabled ? "Se recalculan las rutas." : "Sus cruces quedan bloqueados: ninguna ruta puede atravesar la calle. Puedes reabrirlo desde Cierres activos o usar Deshacer."}`,
    );
    setTour((t) => Math.max(t, 3));
  }
  function toggleEdge(id: string) {
    if (!scenario) return;
    const edge = scenario.edges.find((e) => e.id === id)!;
    const anyClosed = scenario.edges.some(
      (e) => segmentKey(e) === segmentKey(edge) && !e.enabled,
    );
    setStreetEnabled(id, anyClosed);
  }
  function reopenAll() {
    if (!scenario || busy) return;
    edit(
      {
        ...scenario,
        edges: scenario.edges.map((e) => ({ ...e, enabled: true })),
        nodes: scenario.nodes.map((n) =>
          n.enabled === false ? { ...n, enabled: true } : n,
        ),
      },
      "Reabrir todos los tramos y cruces",
    );
    setNotice(
      "Todos los tramos y cruces están abiertos. Se conservaron la demanda y los puntos elegidos.",
    );
  }
  function undo() {
    const previous = history.at(-1);
    if (!previous || busy) return;
    invalidate();
    setScenario(previous.scenario);
    setStart(previous.start);
    setEnd(previous.end);
    setSeed(previous.seed);
    setDuration(previous.duration);
    setAmount(previous.amount);
    setHistory((h) => h.slice(0, -1));
    setNotice(`Deshecho: ${previous.description}.`);
  }
  function edgeAction(id: string) {
    setSelectedEdge(id);
    if (tool !== "close") setDock("street");
    if (tool === "close") toggleEdge(id);
    else setNotice("Inspecciona la calle y ajusta sus supuestos en el panel.");
  }
  async function run() {
    if (!scenario || !edits || busy) return;
    if (
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 1200 ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 4294967295
    ) {
      setError(
        "Duración entre 1 y 1200 ticks; semilla entera entre 0 y 4294967295.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setPlaying(false);
    const revision = manualCompare.current;
    try {
      const data = await api<Simulation>("simulations/run", {
        ...edits,
        algorithm,
        seed,
        duration_ticks: duration,
        demand_waves: scenario.demand_waves,
      });
      if (revision !== manualCompare.current) return;
      setSimulation(data);
      if (dock !== "compare") setDock("findings");
      if (window.innerWidth <= 1100 && !presenting)
        document
          .querySelector(".map-viewport")
          ?.scrollIntoView?.({ block: "center" });
      setCursor(0);
      setPlaying(true);
      setNotice(
        "Los puntos naranjas representan grupos ficticios en movimiento.",
      );
      setTour(4);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo simular");
    } finally {
      setBusy(false);
    }
  }
  async function compareClosure() {
    if (
      !scenario ||
      !edits ||
      busy ||
      comparing ||
      !route?.edge_ids.length ||
      !comparison
    )
      return;
    if (
      !Number.isInteger(duration) ||
      duration < 1 ||
      duration > 1200 ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 4294967295
    ) {
      setError("Revisa la duración y la semilla en Ajustes y oleadas.");
      return;
    }
    const id = route.edge_ids[Math.floor(route.edge_ids.length / 2)];
    const street = scenario.edges.find((e) => e.id === id);
    if (!street) return;
    const after = setSegment(scenario, street, false);
    const changed = editsFor(after, intersections(after, start, end));
    const rev = manualCompare.current;
    const params = {
      algorithm,
      seed,
      duration_ticks: duration,
      demand_waves: scenario.demand_waves,
    };
    setBusy(true);
    setPlaying(false);
    setError("");
    try {
      const initial =
        simulation ??
        (await api<Simulation>("simulations/run", { ...edits, ...params }));
      const next = await api<Simulation>("simulations/run", {
        ...changed,
        ...params,
      });
      if (rev !== manualCompare.current) return;
      setBaseline({
        scenario,
        simulation: initial,
        comparison,
        start,
        end,
        blockedNodes,
        algorithm,
      });
      edit(after, "Cerrar " + street.name);
      setSelectedEdge(id);
      setSimulation(next);
      setDock("compare");
      setView("compare");
      setTool("inspect");
      if (window.innerWidth <= 1100) window.scrollTo(0, 0);
      setNotice(
        "Ensayo guiado · " +
          street.name +
          " se cerró en el escenario B. Puedes deshacer el cambio.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo comparar.");
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    if (!original) return;
    invalidate();
    setScenario(original);
    setStart(original.default_origin!);
    setEnd(original.default_destination!);
    setAmount(30);
    setSeed(42);
    setDuration(180);
    setSelectedEdge(undefined);
    setBaseline(undefined);
    setHistory([]);
    setDock("findings");
    setSearch("");
    setTour(0);
    setNotice("Experimento restaurado. Conserva el mismo mapa real de Puno.");
  }
  function closeRoute() {
    const id =
      comparison?.results[algorithm].edge_ids[
        Math.floor((comparison?.results[algorithm].edge_ids.length ?? 0) / 2)
      ];
    if (id) {
      toggleEdge(id);
      setTool("close");
    }
  }
  function isolate() {
    if (!scenario) return;
    edit({
      ...scenario,
      edges: scenario.edges.map((e) =>
        e.to === end ? { ...e, enabled: false } : e,
      ),
    });
    setNotice(
      "Cerraste todas las entradas al destino B. Los algoritmos deben informar que no hay camino.",
    );
    setTool("inspect");
    setTour(3);
  }
  function chooseAlgorithm(a: Algorithm) {
    if (a === algorithm || busy) return;
    // Cambiar de algoritmo no modifica la red; solo descarta la corrida previa
    // (otra regla de ruteo) y reinicia la exploración.
    setAlgorithm(a);
    setPlaying(false);
    setSimulation(undefined);
    setCursor(0);
    setTrace(0);
  }
  function openCompare() {
    setPlaying(false);
    setView("compare");
  }
  async function enterPresentation() {
    setPresenting(true);
    setFocusKey((k) => k + 1);
    setView("map");
    try {
      if (document.fullscreenEnabled && !document.fullscreenElement)
        await document.documentElement.requestFullscreen();
    } catch {
      // Pantalla completa rechazada o no disponible: el modo sigue en ventana.
    }
  }
  function exitPresentation() {
    setPresenting(false);
    if (document.fullscreenElement)
      void document.exitFullscreen?.().catch(() => {});
  }
  useEffect(() => {
    if (!presenting) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && view === "map") exitPresentation();
    };
    const fs = () => {
      if (!document.fullscreenElement) setPresenting(false);
    };
    let entered = Boolean(document.fullscreenElement);
    const onFs = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) fs();
    };
    window.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [presenting, view]);
  function exportData(kind: "json" | "csv") {
    if (!scenario) return;
    const data = {
      ...report(scenario, comparison, simulation, seed, algorithm),
      baseline,
    };
    download(
      kind === "json" ? JSON.stringify(data, null, 2) : csv(data),
      kind === "json" ? "application/json" : "text/csv;charset=utf-8",
      `puno-experimento.${kind}`,
    );
  }
  const tick = Math.floor(cursor),
    snapshot = simulation?.snapshots[tick],
    metrics = snapshot?.metrics;
  const total = scenario?.demand_waves.reduce((n, w) => n + w.units, 0) ?? 0;
  const closed = scenario
    ? new Set(
        scenario.edges.filter((e) => !e.enabled).map((e) => segmentKey(e)),
      ).size
    : 0;
  const closedNodes = scenario?.nodes.filter((n) => n.enabled === false) ?? [];
  const closures = closed + closedNodes.length;
  const blockedCount = blockedNodes.size;
  const edge = scenario?.edges.find((e) => e.id === selectedEdge);
  const physicalEdges = useMemo(() => {
    const seen = new Set<string>();
    return (
      scenario?.edges.filter((e) => {
        const key = segmentKey(e);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }) ?? []
    );
  }, [scenario]);
  const closedEdges = useMemo(
    () =>
      Array.from(
        new Map(
          (scenario?.edges ?? [])
            .filter((e) => !e.enabled)
            .reverse()
            .map((e) => [segmentKey(e), e]),
        ).values(),
      ),
    [scenario],
  );
  const searchResults =
    search.trim().length > 1
      ? physicalEdges
          .filter((e) =>
            e.name
              ?.toLocaleLowerCase("es")
              .includes(search.trim().toLocaleLowerCase("es")),
          )
          .slice(0, 6)
      : [];
  const selectedClosed =
    !!edge && closedEdges.some((e) => segmentKey(e) === segmentKey(edge));
  const label = (id: string) =>
    scenario?.nodes.find((n) => n.id === id)?.label ?? id;
  const currentSide = scenario && {
    scenario,
    comparison,
    simulation,
    algorithm,
    start,
    end,
    blockedNodes,
  };
  return (
    <div
      className={`urban dashboard${presenting ? " presenting" : ""}${view === "compare" ? " comparing" : ""}`}
    >
      <div className="warning urban-warning" role="note">
        ⓘ {WARNING}
      </div>
      <div className="dashboard-heading">
        <div className="location-title">
          <span>FESTIVIDAD DE LA CANDELARIA</span>
          <h1>Puno, en movimiento</h1>
        </div>
        <div className="street-search">
          <Icon name="search" size={18} />
          <input
            aria-label="Buscar calle"
            placeholder="Buscar una calle de Puno…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button aria-label="Limpiar búsqueda" onClick={() => setSearch("")}>
              <Icon name="close" size={15} />
            </button>
          )}
          {search.trim().length > 1 && (
            <ul className="street-search-results">
              {searchResults.length ? (
                searchResults.map((e) => (
                  <li key={e.id}>
                    <button
                      onClick={() => {
                        setSelectedEdge(e.id);
                        setDock("street");
                        setSearch("");
                        setTool("inspect");
                      }}
                    >
                      <Icon name="street" size={16} />
                      <span>
                        {e.name}
                        <small>Tramo de {Math.round(e.length_m)} m</small>
                      </span>
                      <Icon name="arrow" size={14} />
                    </button>
                  </li>
                ))
              ) : (
                <li className="empty-search">
                  No se encontraron calles con ese nombre.
                </li>
              )}
            </ul>
          )}
        </div>
        <nav className="lab-actions" aria-label="Acciones del laboratorio">
          <button
            aria-label="Explorar algoritmo"
            onClick={() => {
              setDock("explore");
              setView("map");
            }}
          >
            <Icon name="explore" size={17} />
            Explorar
          </button>
          <button
            aria-label="Comparación visual"
            onClick={() =>
              view === "compare" ? setView("map") : openCompare()
            }
            aria-pressed={view === "compare"}
          >
            <Icon name="split" size={17} />
            Dos mapas
          </button>
          <button
            className="present-action"
            aria-label="Modo exposición"
            disabled={!scenario || busy}
            onClick={() => void enterPresentation()}
          >
            <Icon name="present" size={17} />
            Exponer
          </button>
          <button
            aria-label="Ayuda de uso"
            title="Ayuda"
            onClick={() => {
              setDock("help");
              setView("map");
            }}
          >
            <Icon name="help" size={17} />
          </button>
        </nav>
      </div>
      {error && (
        <div role="alert" className="error">
          {error}
          <button onClick={() => setReload((r) => r + 1)}>Reintentar</button>
        </div>
      )}
      <div className="dashboard-workspace">
        <aside className="experiment-panel" id="configurar">
          <div className="experiment-heading">
            <span>01 / RECORRIDO</span>
            <button disabled={busy || !scenario} onClick={reset}>
              ↺ Reiniciar
            </button>
          </div>
          <h2>Traza tu ruta</h2>
          <p className="experiment-intro">
            Elige A y B en el mapa o prueba el recorrido propuesto.
          </p>
          <div className="journey">
            <button
              className={tool === "origin" ? "active" : ""}
              disabled={busy}
              onClick={() => setTool("origin")}
            >
              <i>A</i>
              <span>
                <small>ORIGEN</small>
                {start ? label(start) : "Cargando calles…"}
              </span>
            </button>
            <div className="journey-line" />
            <button
              className={tool === "destination" ? "active" : ""}
              disabled={busy}
              onClick={() => setTool("destination")}
            >
              <i>B</i>
              <span>
                <small>DESTINO</small>
                {end ? label(end) : "Elige en el mapa"}
              </span>
            </button>
          </div>
          <details className="point-selectors">
            <summary>Elegir puntos desde una lista</summary>
            <label>
              Origen de experimento
              <select
                aria-label="Origen de experimento"
                value={start}
                disabled={busy}
                onChange={(e) => {
                  if (scenario) {
                    edit(
                      {
                        ...scenario,
                        demand_waves: scenario.demand_waves.map((w, i) =>
                          i === 0 ? { ...w, origin: e.target.value } : w,
                        ),
                      },
                      "Cambiar origen",
                    );
                    setStart(e.target.value);
                  }
                }}
              >
                {scenario?.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label} · {n.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Destino de experimento
              <select
                aria-label="Destino de experimento"
                value={end}
                disabled={busy}
                onChange={(e) => {
                  if (scenario) {
                    edit(
                      {
                        ...scenario,
                        demand_waves: scenario.demand_waves.map((w) => ({
                          ...w,
                          destination: e.target.value,
                        })),
                      },
                      "Cambiar destino",
                    );
                    setEnd(e.target.value);
                  }
                }}
              >
                {scenario?.nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label} · {n.id}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <div className="demand-control">
            <div>
              <h3>Demanda simulada</h3>
              <strong>
                {total}
                <small> unidades</small>
              </strong>
            </div>
            <label>
              Unidades de la oleada inicial
              <input
                aria-label="Unidades iniciales"
                type="range"
                min="1"
                max="120"
                value={scenario?.demand_waves[0]?.units ?? 30}
                disabled={!scenario || busy}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setAmount(n);
                  if (scenario)
                    edit(
                      {
                        ...scenario,
                        demand_waves: scenario.demand_waves.map((w, i) =>
                          i === 0 ? { ...w, units: n } : w,
                        ),
                      },
                      "Cambiar demanda",
                    );
                }}
              />
            </label>
            <p>
              {total} unidades representan{" "}
              <b>{total * 10} peatones ficticios</b>.
            </p>
          </div>
          <div className="experiment-primary">
            <button
              className="start-experiment"
              disabled={!scenario || busy}
              onClick={() => void run()}
            >
              <Icon name="play" size={17} />
              {busy ? "Calculando…" : "Ver grupos en movimiento"}
            </button>
            <button
              className="save-baseline"
              disabled={!simulation || busy}
              onClick={() => {
                if (simulation && scenario) {
                  setBaseline({
                    simulation,
                    comparison,
                    scenario,
                    algorithm,
                    start,
                    end,
                    blockedNodes,
                  });
                  setDock("compare");
                  setNotice(
                    "Referencia guardada. Cambia un tramo y vuelve a simular.",
                  );
                }
              }}
            >
              <Icon name="layers" size={15} />
              Guardar corrida como referencia
            </button>
          </div>
          <div className="quick-experiments">
            <span>02 / MODIFICA LA RED</span>
            <button
              disabled={!comparison || comparing || busy}
              onClick={closeRoute}
            >
              <Icon name="street" size={16} />
              Cerrar un tramo de mi ruta
            </button>
            <button
              disabled={!scenario || busy}
              onClick={() => {
                isolate();
                setDock("changes");
              }}
            >
              <Icon name="close" size={16} />
              Aislar el destino
            </button>
          </div>
          <details className="advanced-settings">
            <summary>Ajustes y oleadas</summary>
            <label>
              Duración en ticks
              <input
                aria-label="Duración de experimento"
                type="number"
                min="1"
                max="1200"
                value={duration}
                disabled={busy}
                onChange={(e) => {
                  if (scenario) edit(scenario, "Cambiar duración");
                  setDuration(Number(e.target.value));
                }}
              />
            </label>
            <label>
              Semilla
              <input
                aria-label="Semilla de experimento"
                type="number"
                min="0"
                max="4294967295"
                value={seed}
                disabled={busy}
                onChange={(e) => {
                  if (scenario) edit(scenario, "Cambiar semilla");
                  setSeed(Number(e.target.value));
                }}
              />
            </label>
            <p>
              10 s virtuales por tick. La semilla se guarda; este modelo no usa
              aleatoriedad.
            </p>
            {scenario?.demand_waves.map((w, i) => (
              <div className="wave-entry" key={i}>
                <b>
                  Oleada {i + 1} · {w.units} unidades
                </b>
                <p>
                  {label(w.origin)} → {label(w.destination)}
                </p>
                {i > 0 && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      edit(
                        {
                          ...scenario,
                          demand_waves: scenario.demand_waves.filter(
                            (_, j) => i !== j,
                          ),
                        },
                        "Quitar oleada",
                      )
                    }
                  >
                    Quitar oleada {i + 1}
                  </button>
                )}
              </div>
            ))}
          </details>
          <div className="sidebar-academic">
            <Icon name="inspect" size={15} />
            <p>
              Calles reales. Demanda y capacidades ficticias. Sin uso operativo.
            </p>
          </div>
        </aside>
        {view === "compare" && scenario ? (
          <section className="map-stage compare-stage">
            <CompareView
              reference={
                baseline
                  ? {
                      scenario: baseline.scenario,
                      comparison: baseline.comparison,
                      simulation: baseline.simulation,
                      algorithm:
                        baseline.algorithm ?? baseline.simulation.algorithm,
                      start:
                        baseline.start ??
                        baseline.comparison?.start_node_id ??
                        start,
                      end:
                        baseline.end ?? baseline.comparison?.end_node_id ?? end,
                      blockedNodes: baseline.blockedNodes ?? new Set(),
                    }
                  : undefined
              }
              current={currentSide!}
              heat={heat}
              onHeatChange={setHeat}
              computing={comparing}
              onClose={() => setView("map")}
            />
          </section>
        ) : (
          <section className="map-stage">
            {presenting && (
              <PresentationHud
                algorithm={algorithm}
                onAlgorithm={chooseAlgorithm}
                route={route}
                snapshot={snapshot}
                tick={tick}
                lastTick={(simulation?.snapshots.length ?? 1) - 1}
                hasSimulation={Boolean(simulation)}
                playing={playing}
                busy={busy}
                originLabel={label(start)}
                destinationLabel={label(end)}
                onPlay={() => {
                  if (simulation && tick >= simulation.snapshots.length - 1)
                    setCursor(0);
                  setPlaying((v) => !v);
                }}
                onStep={() => {
                  setPlaying(false);
                  setCursor(tick + 1);
                }}
                onRestart={() => {
                  setPlaying(false);
                  setCursor(0);
                }}
                onRun={() => void run()}
                onCompare={() => {
                  exitPresentation();
                  openCompare();
                }}
                onExit={exitPresentation}
                heat={heat}
                onHeatChange={setHeat}
                closures={{
                  editing: tool === "close",
                  onToggleEditing: () =>
                    setTool((t) => (t === "close" ? "inspect" : "close")),
                  closedStreets: closed,
                  blockedCrossings: blockedCount,
                  canUndo: history.length > 0,
                  onUndo: undo,
                  onReopenAll: reopenAll,
                  notice,
                }}
              />
            )}
            <div
              className="map-toolbar"
              role="toolbar"
              aria-label="Herramientas del mapa"
            >
              {(Object.keys(toolNames) as Tool[]).map((t) => (
                <button
                  key={t}
                  aria-label={toolNames[t]}
                  aria-pressed={tool === t}
                  disabled={busy}
                  className={tool === t ? "active" : ""}
                  onClick={() => setTool(t)}
                >
                  {t === "origin" || t === "destination" ? (
                    <b>{t === "origin" ? "A" : "B"}</b>
                  ) : (
                    <Icon
                      name={
                        t === "close"
                          ? "street"
                          : t === "closeNode"
                            ? "crossing"
                            : t === "demand"
                              ? "plus"
                              : "inspect"
                      }
                      size={16}
                    />
                  )}
                  <span>{toolNames[t]}</span>
                </button>
              ))}
              <button
                className="toolbar-undo"
                disabled={busy || !history.length}
                onClick={undo}
                aria-label="Deshacer último cambio"
                title="Deshacer último cambio"
              >
                <Icon name="undo" size={17} />
              </button>
            </div>
            <div className="tool-instruction">
              <span className="instruction-dot" />
              {help[tool]}
            </div>
            <div className="mobile-jumps">
              <button
                onClick={() =>
                  document.getElementById("configurar")?.scrollIntoView?.()
                }
              >
                Configurar viaje ↓
              </button>
              <button
                onClick={() => {
                  setDock("findings");
                  document
                    .getElementById("experiment-dock")
                    ?.scrollIntoView?.();
                }}
              >
                Ver análisis ↓
              </button>
            </div>
            <div className="map-viewport">
              {scenario ? (
                <CityMap
                  scenario={scenario}
                  start={start}
                  end={end}
                  tool={tool}
                  comparison={comparison}
                  algorithm={algorithm}
                  showAll={showAll}
                  exploration={trace > 0 ? exploration : undefined}
                  heat={heat}
                  onHeatChange={setHeat}
                  focus={{
                    key: focusKey,
                    nodeIds: route?.reachable ? route.node_ids : [start, end],
                  }}
                  snapshot={snapshot}
                  fraction={cursor - tick}
                  selectedEdge={selectedEdge}
                  blockedNodes={blockedNodes}
                  disabled={busy}
                  onNode={chooseNode}
                  onEdge={edgeAction}
                />
              ) : (
                <div className="city-map-loading">
                  {busy
                    ? "Cargando las calles de Puno…"
                    : "Conecta el servidor local para continuar."}
                </div>
              )}
              <div className="map-corner-tag">
                <span />
                {scenario?.nodes.length ?? 0} NODOS · {physicalEdges.length}{" "}
                TRAMOS
              </div>
            </div>
            <div className="live-status" role="status">
              <span className="status-dot" />
              <span>{notice}</span>
              <button
                onClick={() => setDock("changes")}
                className={closures ? "has-closures" : ""}
              >
                {closed} {closed === 1 ? "tramo cerrado" : "tramos cerrados"}
                {blockedCount > 0 &&
                  ` · ${blockedCount} ${blockedCount === 1 ? "cruce bloqueado" : "cruces bloqueados"}`}
              </button>
            </div>
            <div className="city-playback">
              <button
                className="round-play"
                aria-label={
                  playing ? "Pausar movimiento" : "Reanudar movimiento"
                }
                disabled={!simulation}
                onClick={() => {
                  if (simulation && tick >= simulation.snapshots.length - 1)
                    setCursor(0);
                  setPlaying((v) => !v);
                }}
              >
                <Icon name={playing ? "pause" : "play"} size={17} />
              </button>
              <button
                aria-label="Avanzar un tick"
                disabled={
                  !simulation ||
                  busy ||
                  tick >= (simulation?.snapshots.length ?? 0) - 1
                }
                onClick={() => {
                  setPlaying(false);
                  setCursor(tick + 1);
                }}
              >
                ▹│
              </button>
              <input
                aria-label="Reloj del mapa"
                type="range"
                min="0"
                max={(simulation?.snapshots.length ?? 1) - 1}
                step="1"
                value={tick}
                disabled={!simulation}
                onChange={(e) => {
                  setPlaying(false);
                  setCursor(Number(e.target.value));
                }}
              />
              <span className="clock">
                {number((tick * 10) / 60)}
                <small> min virtuales</small>
              </span>
              <select
                aria-label="Velocidad de reproducción"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[1, 2, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </div>
            <div className="city-counters">
              {(
                [
                  ["waiting", "En espera"],
                  ["in_transit", "En movimiento"],
                  ["arrived", "Llegaron"],
                  ["unreachable", "Sin camino"],
                ] as const
              ).map(([key, name]) => (
                <div key={key}>
                  <i className={key} />
                  <span>{name}</span>
                  <strong>{metrics?.[key] ?? "—"}</strong>
                </div>
              ))}
            </div>
            <section
              className="route-lab"
              aria-label="Comparación de algoritmos"
            >
              <div className="section-line">
                <span>
                  {comparing ? "Recalculando…" : "Comparación automática"}
                </span>
                <label className="all-routes">
                  <input
                    type="checkbox"
                    checked={showAll}
                    onChange={(e) => setShowAll(e.target.checked)}
                  />
                  Superponer rutas
                </label>
              </div>
              <div className="algorithm-cards">
                {algorithms.map((a) => {
                  const r = comparison?.results[a];
                  return (
                    <button
                      key={a}
                      disabled={busy}
                      aria-pressed={a === algorithm}
                      className={`algorithm-card ${a} ${a === algorithm ? "active" : ""}`}
                      onClick={() => chooseAlgorithm(a)}
                    >
                      <div>
                        <i />
                        {names[a]}
                        <small>
                          {a === "bfs" ? "Menos tramos" : "Menor costo"}
                        </small>
                      </div>
                      <strong>
                        {r
                          ? r.reachable
                            ? number(r.cost_seconds)
                            : "Sin camino"
                          : "…"}
                        {r?.reachable && <small> s virtuales</small>}
                      </strong>
                      <p>
                        {r?.reachable
                          ? `${r.hops} tramos · ${r.expanded_count} expansiones`
                          : "Cierres excluidos del recorrido"}
                      </p>
                    </button>
                  );
                })}
              </div>
              <div className="trace-details">
                <button
                  className="open-explorer"
                  disabled={!route}
                  onClick={() => {
                    setDock("explore");
                    setView("map");
                  }}
                >
                  <Icon name="explore" size={15} />
                  Ver cómo piensa {names[algorithm]} paso a paso
                </button>
                {trace > 0 && (
                  <span className="trace-progress">
                    {exploration.step}/{exploration.total} eventos
                  </span>
                )}
              </div>
            </section>
          </section>
        )}
        <aside className="experiment-dock" id="experiment-dock">
          <div
            className="dock-tabs"
            role="tablist"
            aria-label="Detalles del experimento"
          >
            {(
              [
                {
                  id: "findings",
                  name: "Análisis",
                },
                {
                  id: "changes",
                  name: `Cierres${closures ? " " + closures : ""}`,
                },
                { id: "street", name: "Calle" },
                { id: "explore", name: "Explorar" },
                { id: "compare", name: "Comparar" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={dock === t.id}
                onClick={() => setDock(t.id)}
              >
                {t.name}
              </button>
            ))}
          </div>
          <div className="dock-content" key={dock}>
            {dock === "findings" && (
              <Findings
                data={comparison}
                algorithm={algorithm}
                sim={simulation}
                snap={snapshot}
                busy={busy}
                onChoose={chooseAlgorithm}
                onCase={() => void compareClosure()}
                canCompare={!!route?.edge_ids.length && !comparing}
              />
            )}
            {dock === "changes" && (
              <ChangesPanel
                closed={closedEdges}
                closedNodes={closedNodes}
                onReopenNode={(id) => setNodeEnabled(id, true)}
                disabled={busy}
                canUndo={history.length > 0}
                onUndo={undo}
                onReopen={(id) => setStreetEnabled(id, true)}
                onReopenAll={reopenAll}
                onSelect={(id) => {
                  setSelectedEdge(id);
                  setDock("street");
                  setTool("inspect");
                }}
              />
            )}
            {dock === "explore" && (
              <AlgorithmExplorer
                algorithm={algorithm}
                onAlgorithm={chooseAlgorithm}
                route={route}
                state={exploration}
                onStep={setTrace}
                label={label}
                disabled={busy}
                loading={comparing && !route}
              />
            )}
            {dock === "street" && (
              <section className="street-inspector">
                <div className="dock-title">
                  <div>
                    <span className="dock-eyebrow">TRAMO SELECCIONADO</span>
                    <h2>{edge?.name ?? "Inspecciona una calle"}</h2>
                  </div>
                  <Icon name="street" />
                </div>
                {edge && scenario ? (
                  <>
                    <span
                      className={`street-state ${selectedClosed ? "is-closed" : ""}`}
                    >
                      {selectedClosed
                        ? "CERRADO EN EL EXPERIMENTO"
                        : "ABIERTO EN EL EXPERIMENTO"}
                    </span>
                    <p className="dock-copy">
                      {Math.round(edge.length_m)} m de geometría OSM · ID{" "}
                      {edge.osm_way_id}
                    </p>
                    <button
                      className={`street-state-action ${selectedClosed ? "reopen-action" : ""}`}
                      disabled={busy}
                      onClick={() => setStreetEnabled(edge.id, selectedClosed)}
                    >
                      <Icon
                        name={selectedClosed ? "undo" : "close"}
                        size={17}
                      />
                      {selectedClosed
                        ? "Reabrir este tramo"
                        : "Cerrar este tramo"}
                    </button>
                    <p className="reversible-note">
                      Afecta a ambos sentidos peatonales existentes. Puedes
                      deshacerlo.
                    </p>
                    <div className="street-properties">
                      <div>
                        <span>Capacidad simultánea</span>
                        <b>{edge.occupancy_capacity_units} u.</b>
                      </div>
                      <div>
                        <span>Admisión por tick</span>
                        <b>{edge.throughput_units_per_tick} u.</b>
                      </div>
                    </div>
                    <label>
                      Sentido de la carga fija
                      <select
                        value={edge.id}
                        disabled={busy}
                        onChange={(ev) => setSelectedEdge(ev.target.value)}
                      >
                        {scenario.edges
                          .filter((v) => segmentKey(v) === segmentKey(edge))
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.id} · hacia {label(v.to)}
                            </option>
                          ))}
                      </select>
                    </label>
                    {edge.background_occupancy_units ===
                      edge.occupancy_capacity_units && (
                      <p className="saturation">
                        Carga fija completa. Este sentido queda excluido hasta
                        reducir la carga.
                      </p>
                    )}
                    <label>
                      Carga externa ficticia: {edge.background_occupancy_units}
                      <input
                        aria-label="Carga externa del tramo"
                        type="range"
                        min="0"
                        max={edge.occupancy_capacity_units}
                        value={edge.background_occupancy_units}
                        disabled={busy}
                        onChange={(e) =>
                          edit(
                            {
                              ...scenario,
                              edges: scenario.edges.map((v) =>
                                v.id === edge.id
                                  ? {
                                      ...v,
                                      background_occupancy_units: Number(
                                        e.target.value,
                                      ),
                                    }
                                  : v,
                              ),
                            },
                            `Cambiar carga de ${edge.name}`,
                          )
                        }
                      />
                    </label>
                    <p className="dock-copy">
                      La carga afecta solo al sentido seleccionado. Capacidad y
                      demanda son supuestos, no medidas de esta calle.
                    </p>
                  </>
                ) : (
                  <div className="dock-empty">
                    <Icon name="inspect" size={35} />
                    <p>
                      Activa «Inspeccionar» y pulsa una calle del mapa, o
                      búscala por su nombre.
                    </p>
                  </div>
                )}
                <label>
                  Seleccionar tramo por nombre
                  <select
                    aria-label="Seleccionar tramo"
                    value={
                      physicalEdges.find(
                        (v) => edge && segmentKey(v) === segmentKey(edge),
                      )?.id ?? ""
                    }
                    disabled={busy}
                    onChange={(e) =>
                      setSelectedEdge(e.target.value || undefined)
                    }
                  >
                    <option value="">Elige una calle…</option>
                    {physicalEdges.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} · {Math.round(e.length_m)} m · {e.id}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
            )}
            {dock === "compare" && (
              <section className="experiment-comparison">
                <div className="dock-title">
                  <div>
                    <span className="dock-eyebrow">ANTES Y DESPUÉS</span>
                    <h2>Compara tus cambios</h2>
                  </div>
                  <Icon name="route" />
                </div>
                <p className="dock-copy">
                  Guarda una corrida como referencia, cambia una calle y vuelve
                  a simular.
                </p>
                <button className="open-compare" onClick={openCompare}>
                  <Icon name="split" size={15} />
                  Abrir comparación visual (dos mapas)
                </button>
                {baseline ? (
                  <div className="baseline-result">
                    <p>
                      Referencia: {names[baseline.simulation.algorithm]},
                      semilla {baseline.simulation.seed},{" "}
                      {baseline.simulation.snapshots.length} ticks. Actual:{" "}
                      {names[algorithm]}, {duration} ticks.
                    </p>
                    {(
                      [
                        ["arrived", "Llegadas al final"],
                        ["max_queue", "Cola máxima"],
                        ["scheduled", "Unidades programadas"],
                      ] as const
                    ).map(([key, title]) => (
                      <div key={key}>
                        <span>{title}</span>
                        <b>
                          {baseline.simulation.final_metrics[key]} →{" "}
                          {simulation?.final_metrics[key] ??
                            (key === "scheduled" ? total : "…")}
                        </b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="dock-empty">
                    <Icon name="layers" size={35} />
                    <p>
                      Ejecuta una simulación y pulsa «Guardar corrida como
                      referencia».
                    </p>
                  </div>
                )}
                {simulation && (
                  <p className="dock-copy">
                    Balance al final: {simulation.final_metrics.pending}{" "}
                    pendientes + {simulation.final_metrics.waiting} en espera +{" "}
                    {simulation.final_metrics.in_transit} en tránsito +{" "}
                    {simulation.final_metrics.arrived} llegadas +{" "}
                    {simulation.final_metrics.unreachable} sin camino ={" "}
                    {simulation.final_metrics.scheduled} unidades. Media solo de
                    llegadas:{" "}
                    {number(simulation.final_metrics.mean_travel_seconds)} s
                    virtuales.
                  </p>
                )}
                <div className="experiment-export">
                  <button
                    disabled={!comparison && !simulation}
                    onClick={() => exportData("json")}
                  >
                    <Icon name="download" size={15} />↓ Descargar experimento
                    JSON
                  </button>
                  <button
                    disabled={!comparison && !simulation}
                    onClick={() => exportData("csv")}
                  >
                    ↓ CSV
                  </button>
                </div>
              </section>
            )}
            {dock === "help" && (
              <section className="help-panel">
                <div className="dock-title">
                  <div>
                    <span className="dock-eyebrow">GUÍA RÁPIDA</span>
                    <h2>Prueba. Observa. Deshaz.</h2>
                  </div>
                  <Icon name="help" />
                </div>
                <ol>
                  <li>
                    <b>Elige A y B</b>
                    <p>
                      Pulsa dos intersecciones o utiliza la lista del panel
                      izquierdo.
                    </p>
                  </li>
                  <li>
                    <b>Pon los grupos en movimiento</b>
                    <p>
                      La barra inferior permite pausar, avanzar y cambiar la
                      velocidad visual.
                    </p>
                  </li>
                  <li>
                    <b>Cierra un tramo</b>
                    <p>
                      Activa «Cerrar tramo» y pulsa una calle. Aparecerá en
                      «Cierres» con su botón «Reabrir».
                    </p>
                  </li>
                  <li>
                    <b>Revierte lo que cambiaste</b>
                    <p>
                      «Deshacer» restaura el último cambio. «Reabrir todos»
                      conserva tus puntos y grupos.
                    </p>
                  </li>
                </ol>
                <p className="method-note">
                  BFS busca menos aristas. Dijkstra y A* minimizan el mismo
                  costo ponderado. Las rutas no son recomendaciones de
                  evacuación.
                </p>
                <details>
                  <summary>Procedencia y límites</summary>
                  <p>{scenario?.provenance?.method}</p>
                  <p>{scenario?.provenance?.limitations}</p>
                  <p>
                    Extracción UTC: {scenario?.provenance?.retrieved_at_utc}
                  </p>
                  <a
                    href={
                      scenario?.source_url ?? "https://www.openstreetmap.org"
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Fuente del extracto OSM
                  </a>
                </details>
              </section>
            )}
          </div>
          <div className="dock-footer">
            <span className="status-dot" />
            CAMBIOS SOLO EN LA SIMULACIÓN<span>OSM · ODbL</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
