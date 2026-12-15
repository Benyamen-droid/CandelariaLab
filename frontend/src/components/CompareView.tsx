import { segmentKey } from "../utils/street";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { names, number } from "../utils/format";
import { useNarrow } from "../utils/motion";
import type { Algorithm, Comparison, Scenario, Simulation } from "../model/types";
import { CityMap } from "./CityMap";
import { Icon } from "./Icon";

/** Un lado de la comparación: datos tal como los devolvió el backend. */
export type CompareSide = {
  scenario: Scenario;
  comparison?: Comparison;
  simulation?: Simulation;
  algorithm: Algorithm;
  start: string;
  end: string;
  blockedNodes: Set<string>;
};

type Props = {
  reference?: CompareSide;
  current: CompareSide;
  onClose: () => void;
  computing?: boolean;
  heat?: boolean;
  onHeatChange?: (on: boolean) => void;
};

const closedStreets = (s: Scenario) =>
  new Set(s.edges.filter((e) => !e.enabled).map(segmentKey)).size;

function signed(n: number) {
  return `${n > 0 ? "+" : n < 0 ? "−" : "±"}${number(Math.abs(n))}`;
}

/** Diferencias de configuración que harían engañosa la comparación. Los
 * cierres no se listan: son precisamente lo que se compara. */
export function configDifferences(a: CompareSide, b: CompareSide) {
  const out: string[] = [];
  if (a.algorithm !== b.algorithm)
    out.push(
      `Algoritmo distinto (${names[a.algorithm]} / ${names[b.algorithm]}).`,
    );
  if (a.start !== b.start || a.end !== b.end)
    out.push("Origen o destino distintos.");
  if (
    a.scenario.edges.some(
      (e, i) =>
        e.background_occupancy_units !==
        b.scenario.edges[i]?.background_occupancy_units,
    )
  )
    out.push("Carga de fondo distinta.");
  const sa = a.simulation,
    sb = b.simulation;
  if (sa && sb) {
    if (sa.duration_ticks !== sb.duration_ticks)
      out.push(
        `Horizonte distinto (${sa.duration_ticks} / ${sb.duration_ticks} ticks).`,
      );
    if (sa.seed !== sb.seed) out.push("Semilla distinta.");
    const demand = (s: Simulation) => JSON.stringify(s.demand_waves ?? null);
    if (demand(sa) !== demand(sb)) out.push("Demanda (oleadas) distinta.");
    if (JSON.stringify(sa.parameters) !== JSON.stringify(sb.parameters))
      out.push("Parámetros del modelo distintos.");
  }
  return out;
}

export function compareRows(a: CompareSide, b: CompareSide) {
  const route = (s: CompareSide) => s.comparison?.results[s.algorithm];
  const ra = route(a),
    rb = route(b);
  const rows: [
    string,
    number | null | undefined,
    number | null | undefined,
    string,
  ][] = [
    ["Costo inicial de ruta", ra?.cost_seconds, rb?.cost_seconds, " s"],
    ["Tramos de la ruta", ra?.hops, rb?.hops, ""],
    ["Nodos expandidos", ra?.expanded_count, rb?.expanded_count, ""],
    [
      "Llegadas al final",
      a.simulation?.final_metrics.arrived,
      b.simulation?.final_metrics.arrived,
      " u.",
    ],
    [
      "Cola máxima",
      a.simulation?.final_metrics.max_queue,
      b.simulation?.final_metrics.max_queue,
      " u.",
    ],
  ];
  if (a.simulation && b.simulation)
    rows.push([
      "Viaje medio de las llegadas",
      a.simulation.final_metrics.mean_travel_seconds,
      b.simulation.final_metrics.mean_travel_seconds,
      " s",
    ]);
  return rows.map(([name, va, vb, unit]) => ({
    name,
    a: va == null ? "—" : `${number(va)}${unit}`,
    b: vb == null ? "—" : `${number(vb)}${unit}`,
    delta: va == null || vb == null ? "—" : signed(vb - va),
  }));
}

export function CompareView({
  reference,
  current,
  onClose,
  computing,
  heat,
  onHeatChange,
}: Props) {
  const narrow = useNarrow();
  const [tab, setTab] = useState<"A" | "B">("B");
  const [sync, setSync] = useState(true);
  const maps = useRef<{ A: L.Map | null; B: L.Map | null }>({
    A: null,
    B: null,
  });
  const [mapsVersion, setMapsVersion] = useState(0);
  const lock = useRef(false);
  const [cursor, setCursor] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(2);
  const lenA = reference?.simulation?.snapshots.length ?? 0,
    lenB = current.simulation?.snapshots.length ?? 0;
  const maxTick = Math.max(lenA, lenB) - 1;
  const tick = Math.floor(cursor);
  // Sincronización de vista sin ciclos: el mapa seguidor se mueve con el
  // candado activo, así sus eventos 'move' no rebotan al mapa líder.
  useEffect(() => {
    const a = maps.current.A,
      b = maps.current.B;
    if (!sync || !a || !b) return;
    const follow = (src: L.Map, dst: L.Map) => () => {
      if (lock.current) return;
      lock.current = true;
      try {
        dst.setView(src.getCenter(), src.getZoom(), { animate: false });
      } finally {
        lock.current = false;
      }
    };
    const fa = follow(a, b),
      fb = follow(b, a);
    a.on("move zoomend", fa);
    b.on("move zoomend", fb);
    fa();
    return () => {
      a.off("move zoomend", fa);
      b.off("move zoomend", fb);
    };
  }, [sync, mapsVersion]);
  // Reloj virtual común; cada corrida conserva sus propios snapshots.
  useEffect(() => {
    if (!playing || maxTick < 1) return;
    let frame = 0,
      last = 0;
    const animate = (now: number) => {
      if (last) {
        const elapsed = Math.min(now - last, 150);
        setCursor((t) => Math.min(maxTick, t + (elapsed * speed) / 360));
      }
      last = now;
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [playing, maxTick, speed]);
  useEffect(() => {
    if (cursor >= maxTick) setPlaying(false);
  }, [cursor, maxTick]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const differences = useMemo(
    () => (reference ? configDifferences(reference, current) : []),
    [reference, current],
  );
  const rows = useMemo(
    () => (reference ? compareRows(reference, current) : []),
    [reference, current],
  );
  const center = () => {
    const pts = current.scenario.nodes.map(
      (n) => [n.lat!, n.lon!] as L.LatLngTuple,
    );
    const bounds = L.latLngBounds(pts).pad(0.04);
    maps.current.A?.fitBounds(bounds);
    if (!sync) maps.current.B?.fitBounds(bounds);
  };
  if (!reference)
    return (
      <section className="compare-view empty" aria-label="Comparación visual">
        <header className="compare-header">
          <h2>Comparación visual</h2>
          <button onClick={onClose}>
            <Icon name="map" size={15} /> Volver al mapa
          </button>
        </header>
        <div className="dock-empty">
          <Icon name="split" size={40} />
          <p>
            Aún no hay referencia guardada. Ejecuta «Ver grupos en movimiento»,
            pulsa «Guardar corrida como referencia», cambia un tramo y vuelve
            aquí para ver A y B lado a lado.
          </p>
        </div>
      </section>
    );
  const side = (key: "A" | "B", data: CompareSide) => {
    const sim = data.simulation;
    const len = sim?.snapshots.length ?? 0;
    const snapshot = sim ? sim.snapshots[Math.min(tick, len - 1)] : undefined;
    const finished = sim && tick > len - 1;
    const label = (id: string) =>
      data.scenario.nodes.find((n) => n.id === id)?.label ?? id;
    const r = data.comparison?.results[data.algorithm];
    return (
      <article
        className={`compare-side side-${key} ${narrow && tab !== key ? "hidden" : ""}`}
        aria-label={
          key === "A" ? "Escenario A, referencia" : "Escenario B, actual"
        }
      >
        <header>
          <b className="side-badge">{key}</b>
          <div>
            <h3>
              {key === "A" ? "Referencia guardada" : "Configuración actual"}
            </h3>
            <p>
              {names[data.algorithm]} · {label(data.start)} → {label(data.end)}
            </p>
          </div>
        </header>
        <ul className="side-facts">
          <li>
            {closedStreets(data.scenario)}{" "}
            {closedStreets(data.scenario) === 1
              ? "tramo cerrado"
              : "tramos cerrados"}{" "}
            · {data.blockedNodes.size}{" "}
            {data.blockedNodes.size === 1
              ? "cruce bloqueado"
              : "cruces bloqueados"}
          </li>
          <li>
            Ruta:{" "}
            {r
              ? r.reachable
                ? `${number(r.cost_seconds)} s virtuales · ${r.hops} tramos`
                : "sin camino"
              : computing && key === "B"
                ? "recalculando…"
                : "no disponible"}
          </li>
          <li>
            {sim
              ? `Tick ${Math.min(tick, len - 1)}: ${snapshot?.metrics.in_transit ?? 0} en tránsito · ${snapshot?.metrics.waiting ?? 0} en cola · ${snapshot?.metrics.arrived ?? 0} llegadas`
              : "Sin corrida: solo se muestra la ruta."}
            {finished && (
              <strong className="side-finished">
                {" "}
                · corrida terminada en el tick {len - 1}
              </strong>
            )}
          </li>
        </ul>
        <div className="compare-map">
          <CityMap
            scenario={data.scenario}
            start={data.start}
            end={data.end}
            tool="inspect"
            comparison={data.comparison}
            algorithm={data.algorithm}
            showAll={false}
            snapshot={snapshot}
            fraction={finished ? 0 : cursor - tick}
            blockedNodes={data.blockedNodes}
            heat={heat}
            disabled
            controls={false}
            label={`Mapa ${key}: ${key === "A" ? "referencia" : "actual"}`}
            onNode={() => {}}
            onEdge={() => {}}
            onMapReady={(m) => {
              maps.current[key] = m;
              setMapsVersion((v) => v + 1);
            }}
          />
        </div>
      </article>
    );
  };
  return (
    <section className="compare-view" aria-label="Comparación visual">
      <header className="compare-header">
        <div>
          <span className="dock-eyebrow">
            ANTES Y DESPUÉS · DATOS DEL MOTOR
          </span>
          <h2>Comparación visual</h2>
        </div>
        <div className="compare-tools">
          <label className="sync-toggle">
            <input
              type="checkbox"
              checked={Boolean(heat)}
              onChange={(e) => onHeatChange?.(e.target.checked)}
            />
            Mapa de calor
          </label>
          <label className="sync-toggle">
            <input
              type="checkbox"
              checked={sync}
              onChange={(e) => setSync(e.target.checked)}
            />
            Sincronizar zoom y desplazamiento
          </label>
          <button onClick={center}>⌖ Centrar ambos</button>
          <button onClick={onClose} aria-label="Volver al mapa principal">
            <Icon name="map" size={15} /> Volver al mapa
          </button>
        </div>
      </header>
      {differences.length > 0 && (
        <div className="compare-warning" role="note">
          <b>Configuraciones no equivalentes.</b> {differences.join(" ")} Las
          diferencias pueden no deberse solo a los cierres.
        </div>
      )}
      {narrow && (
        <div
          className="compare-tabs"
          role="tablist"
          aria-label="Escenario visible"
        >
          {(["A", "B"] as const).map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
            >
              {k === "A" ? "A · Referencia" : "B · Actual"}
            </button>
          ))}
        </div>
      )}
      <div className="compare-maps">
        {side("A", reference)}
        {side("B", current)}
      </div>
      <div className="compare-playback">
        <button
          className="round-play"
          aria-label={playing ? "Pausar ambos mapas" : "Reproducir ambos mapas"}
          disabled={maxTick < 1}
          onClick={() => {
            if (cursor >= maxTick) setCursor(0);
            setPlaying((p) => !p);
          }}
        >
          <Icon name={playing ? "pause" : "play"} size={16} />
        </button>
        <input
          aria-label="Reloj común de la comparación"
          type="range"
          min="0"
          max={Math.max(0, maxTick)}
          value={tick}
          disabled={maxTick < 1}
          onChange={(e) => {
            setPlaying(false);
            setCursor(Number(e.target.value));
          }}
        />
        <span className="clock">
          Tick {tick} · {number((tick * 10) / 60)} min virtuales
        </span>
        <select
          aria-label="Velocidad de la comparación"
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
      {current.simulation && reference.simulation && (
        <p className="comparison-takeaway">
          <b>Al terminar la simulación</b> ·{" "}
          {reference.simulation.final_metrics.arrived} de{" "}
          {reference.simulation.final_metrics.scheduled} unidades llegaron en A
          y {current.simulation.final_metrics.arrived} de{" "}
          {current.simulation.final_metrics.scheduled} en B. El costo inicial se
          calcula antes de que se formen colas.
        </p>
      )}
      <table className="compare-table">
        <caption>
          Resultados simulados (B − A). Horizonte A:{" "}
          {reference.simulation?.duration_ticks ?? "—"} ticks · B:{" "}
          {current.simulation?.duration_ticks ?? "—"} ticks.
        </caption>
        <thead>
          <tr>
            <th scope="col">Indicador</th>
            <th scope="col">Escenario A</th>
            <th scope="col">Escenario B</th>
            <th scope="col">Diferencia</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row">{r.name}</th>
              <td>{r.a}</td>
              <td>{r.b}</td>
              <td>{r.delta}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
