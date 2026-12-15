import { segmentKey } from "../utils/street";
import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { ExplorationState } from "../utils/exploration";
import { flowLayout } from "../utils/flowLayout";
import { edgeHeat, HEAT_STEPS, heatLevel } from "../utils/heat";
import { usePrefersReducedMotion } from "../utils/motion";
import type { Algorithm, Comparison, Edge, Scenario, Snapshot } from "../model/types";
export type Tool =
  "origin" | "destination" | "close" | "closeNode" | "demand" | "inspect";
type Props = {
  scenario: Scenario;
  start: string;
  end: string;
  tool: Tool;
  comparison?: Comparison;
  algorithm: Algorithm;
  showAll: boolean;
  snapshot?: Snapshot;
  fraction: number;
  selectedEdge?: string;
  blockedNodes?: Set<string>;
  disabled: boolean;
  onNode: (id: string) => void;
  onEdge: (id: string) => void;
  /** Estado del explorador paso a paso (traza real del backend). */
  exploration?: ExplorationState;
  /** Entrega la instancia Leaflet (para sincronizar dos mapas). */
  onMapReady?: (map: L.Map | null) => void;
  /** Oculta los controles de fondo/centrado (vista comparativa). */
  controls?: boolean;
  label?: string;
  /** Al cambiar `key`, encuadra estos nodos (p. ej. A, B y la ruta). */
  focus?: { key: number; nodeIds: string[] };
  /** Colorea las calles por ocupación simulada (ocupación / capacidad). */
  heat?: boolean;
  /** Si se pasa, el mapa muestra su propio conmutador del mapa de calor. */
  onHeatChange?: (on: boolean) => void;
};
export const ROUTE_COLORS = {
  bfs: "#f2ad56",
  dijkstra: "#21d6a0",
  astar: "#8799ff",
};
const EXPLORE = {
  current: "#34e0ff",
  frontier: "#f2b13a",
  expanded: "#6f8fcf",
  considered: "#5fd6ee",
};
function text(value: string) {
  const el = document.createElement("span");
  el.textContent = value;
  return el;
}
export function position(edge: number[][], progress: number): L.LatLngTuple {
  const lengths = edge
    .slice(1)
    .map((p, i) =>
      L.latLng(edge[i][0], edge[i][1]).distanceTo(L.latLng(p[0], p[1])),
    );
  let distance =
    lengths.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, progress));
  for (let i = 0; i < lengths.length; i++) {
    if (distance <= lengths[i] || i === lengths.length - 1) {
      const f = lengths[i] ? distance / lengths[i] : 0;
      return [
        edge[i][0] + (edge[i + 1][0] - edge[i][0]) * f,
        edge[i][1] + (edge[i + 1][1] - edge[i][1]) * f,
      ];
    }
    distance -= lengths[i];
  }
  return edge[0] as L.LatLngTuple;
}
// Contexto local compartido entre mapas: una sola descarga por sesión.
type ContextData = { features: { kind: string; geometry: number[][] }[] };
let contextRequest: Promise<ContextData> | undefined;
function loadContext() {
  contextRequest ??= fetch("/puno-context.json")
    .then((r) => r.json() as Promise<ContextData>)
    .catch((e) => {
      contextRequest = undefined;
      throw e;
    });
  return contextRequest;
}
const physicalKey = segmentKey;
type StreetRef = {
  edge: Edge;
  reverse?: Edge;
  line: L.Polyline;
  casing: L.Polyline;
  style: string;
};
export function CityMap(props: Props) {
  const root = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    base = useRef<L.LayerGroup | null>(null),
    streets = useRef<L.LayerGroup | null>(null),
    overlay = useRef<L.LayerGroup | null>(null),
    explore = useRef<L.LayerGroup | null>(null),
    flow = useRef<L.LayerGroup | null>(null),
    streetRefs = useRef<Map<string, StreetRef>>(new Map()),
    exploreMarks = useRef<Map<string, L.CircleMarker | L.Polyline>>(new Map()),
    flowPool = useRef<
      { dot: L.Marker; tail: L.Polyline; units: number; tooltip: string }[]
    >([]),
    queuePool = useRef<{ badge: L.Marker; units: number }[]>([]),
    arrivalMarks = useRef<L.Marker[]>([]),
    lastArrivalTick = useRef<number | undefined>(undefined);
  const latest = useRef(props);
  latest.current = props;
  const reducedMotion = usePrefersReducedMotion();
  const [tiles, setTiles] = useState(true),
    [tileError, setTileError] = useState(false),
    [ready, setReady] = useState(0);
  const edgeIndex = useMemo(
    () => new Map(props.scenario.edges.map((e) => [e.id, e])),
    [props.scenario.edges],
  );
  const nodeIndex = useMemo(
    () => new Map(props.scenario.nodes.map((n) => [n.id, n])),
    [props.scenario.nodes],
  );
  useEffect(() => {
    if (!root.current) return;
    const m = L.map(root.current, {
      zoomControl: false,
      zoomSnap: 0.1,
      minZoom: 14,
      maxZoom: 19,
      attributionControl: true,
    });
    map.current = m;
    // The raster map already contains business/street labels. Local footprints
    // provide offline context and must stay UNDER those tiles, not cover them.
    const contextPane = m.createPane("localContext");
    contextPane.style.zIndex = "150";
    contextPane.style.pointerEvents = "none";
    // Capas del experimento por encima de calles: rutas, exploración, estelas
    // de flujo y nodos (orden estable aunque se reconstruya una capa).
    (
      [
        ["routes", 410, false],
        ["explore", 420, false],
        ["flowTrails", 430, false],
        ["nodes", 440, true],
      ] as const
    ).forEach(([name, z, interactive]) => {
      const pane = m.createPane(name);
      pane.style.zIndex = String(z);
      if (!interactive) pane.style.pointerEvents = "none";
    });
    m.attributionControl.setPrefix(false);
    m.attributionControl.addAttribution(
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors · ODbL</a>',
    );
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(m);
    base.current = L.layerGroup().addTo(m);
    streets.current = L.layerGroup().addTo(m);
    overlay.current = L.layerGroup().addTo(m);
    explore.current = L.layerGroup().addTo(m);
    flow.current = L.layerGroup().addTo(m);
    const bounds = L.latLngBounds(
      props.scenario.nodes.map((n) => [n.lat!, n.lon!] as L.LatLngTuple),
    );
    // Vista actual expuesta como atributos (inspección y pruebas de sincronía).
    m.on("zoomend moveend", () => {
      const shell = root.current?.parentElement;
      if (!shell) return;
      const c = m.getCenter();
      shell.dataset.zoom = String(m.getZoom());
      shell.dataset.center = `${c.lat.toFixed(5)},${c.lng.toFixed(5)}`;
    });
    m.fitBounds(bounds.pad(0.04));
    m.setMaxBounds(bounds.pad(0.7));
    m.on("click", (e) => {
      const p = latest.current;
      if (p.disabled || p.tool === "close" || p.tool === "inspect") return;
      const nearest = p.scenario.nodes.reduce((a, b) =>
        e.latlng.distanceTo([a.lat!, a.lon!]) <
        e.latlng.distanceTo([b.lat!, b.lon!])
          ? a
          : b,
      );
      if (e.latlng.distanceTo([nearest.lat!, nearest.lon!]) < 120)
        p.onNode(nearest.id);
    });
    let alive = true;
    loadContext()
      .then((data) => {
        if (!alive) return;
        data.features.forEach((f) =>
          L.polygon(f.geometry as L.LatLngTuple[], {
            pane: "localContext",
            className: "local-context-feature",
            stroke: true,
            color: f.kind === "park" ? "#21483f" : "#274658",
            weight: 1,
            fillColor: f.kind === "park" ? "#1f342f" : "#303c56",
            fillOpacity: 0.9,
            interactive: false,
          }).addTo(base.current!),
        );
      })
      .catch(() => {});
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(root.current);
    const refs = streetRefs.current,
      marks = exploreMarks.current;
    latest.current.onMapReady?.(m);
    setReady((n) => n + 1);
    return () => {
      alive = false;
      resize.disconnect();
      latest.current.onMapReady?.(null);
      refs.clear();
      marks.clear();
      flowPool.current = [];
      queuePool.current = [];
      arrivalMarks.current = [];
      lastArrivalTick.current = undefined;
      m.remove();
      map.current = null;
    };
  }, [props.scenario.id]);
  useEffect(() => {
    if (!tiles) {
      setTileError(false);
      return;
    }
    if (!map.current) return;
    setTileError(false);
    const url =
      import.meta.env.VITE_OSM_TILE_URL ||
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    const layer = L.tileLayer(url, {
      maxZoom: 19,
      updateWhenIdle: true,
      keepBuffer: 1,
    })
      .on("tileerror", () => setTileError(true))
      .addTo(map.current);
    return () => {
      layer.remove();
    };
  }, [tiles, props.scenario.id, ready]);
  useEffect(() => {
    const m = map.current;
    if (!m || !props.focus?.key) return;
    const pts = props.focus.nodeIds
      .map((id) => nodeIndex.get(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .map((n) => [n.lat!, n.lon!] as L.LatLngTuple);
    if (pts.length < 2) return;
    // Espera al cambio de diseño (paneles ocultos) antes de encuadrar.
    const timer = setTimeout(() => {
      m.invalidateSize();
      m.fitBounds(L.latLngBounds(pts).pad(0.25), { animate: false });
    }, 80);
    return () => clearTimeout(timer);
  }, [props.focus?.key, ready]);
  // Calles: se construyen una vez por escenario; luego solo cambia su estilo.
  useEffect(() => {
    const layer = streets.current;
    if (!layer) return;
    layer.clearLayers();
    const refs = streetRefs.current;
    refs.clear();
    const s = props.scenario;
    const byPair = new Map(s.edges.map((e) => [e.id, e]));
    for (const edge of s.edges) {
      const key = physicalKey(edge);
      if (refs.has(key)) continue;
      const reverse = byPair.get(key + (edge.id.endsWith("F") ? "R" : "F"));
      const casing = L.polyline(edge.geometry as L.LatLngTuple[], {
        color: "#142f3f",
        weight: 8,
        interactive: false,
      }).addTo(layer);
      const line = L.polyline(edge.geometry as L.LatLngTuple[], {
        color: "#698898",
        weight: 3,
        opacity: 0.8,
        bubblingMouseEvents: false,
      }).addTo(layer);
      line.bindTooltip(text(edge.name ?? edge.id), { sticky: true });
      line.on("click", (ev: L.LeafletMouseEvent) => {
        const p = latest.current;
        if (p.disabled) return;
        if (p.tool === "close" || p.tool === "inspect") p.onEdge(edge.id);
        else if (p.tool === "closeNode" && ev?.latlng) {
          // Close the street endpoint nearest the click (the intended crossing).
          const [a, b] = [edge.from, edge.to].map((id) =>
            p.scenario.nodes.find((n) => n.id === id)!,
          );
          const near =
            ev.latlng.distanceTo([a.lat!, a.lon!]) <=
            ev.latlng.distanceTo([b.lat!, b.lon!])
              ? a
              : b;
          p.onNode(near.id);
        } else p.onNode(edge.from);
      });
      const element = line.getElement();
      if (element) {
        element.setAttribute("data-edge-id", edge.id);
        element.setAttribute("aria-label", `Tramo ${edge.name}`);
      }
      refs.set(key, { edge, reverse, line, casing, style: "" });
    }
  }, [props.scenario.id, ready]);
  useEffect(() => {
    const snap = props.snapshot;
    for (const ref of streetRefs.current.values()) {
      const edge = edgeIndex.get(ref.edge.id);
      if (!edge) continue;
      const reverse = ref.reverse ? edgeIndex.get(ref.reverse.id) : undefined;
      const enabled = snap
        ? (snap.edges[edge.id]?.enabled ?? edge.enabled) &&
          (reverse
            ? (snap.edges[reverse.id]?.enabled ?? reverse.enabled)
            : true)
        : edge.enabled && (reverse?.enabled ?? true);
      const occupied =
        snap?.edges[edge.id]?.occupancy ?? edge.background_occupancy_units;
      const selected =
        edge.id === props.selectedEdge || reverse?.id === props.selectedEdge;
      // Calor: el sentido más cargado; los cierres conservan su rojo discontinuo.
      const heat = props.heat ? edgeHeat(edge, reverse, snap) : undefined;
      const level = heat && enabled ? heatLevel(heat.ratio) : 0;
      const pct = heat ? Math.round(heat.ratio * 100) : 0;
      const full = [edge, reverse].some(
        (e) => e && e.background_occupancy_units === e.occupancy_capacity_units,
      );
      const style = `${full}|${enabled}|${selected}|${occupied > 0}|${props.heat ? `h${level}:${pct}` : ""}`;
      if (style === ref.style) continue;
      ref.style = style;
      ref.casing.setStyle({ weight: selected ? 12 : level ? 9 : 8 });
      ref.line.setStyle({
        color: !enabled
          ? "#fa7c64"
          : full
            ? "#ffb851"
            : selected
              ? "#9ddfcf"
              : level
                ? HEAT_STEPS[level - 1].color
                : props.heat
                  ? "#274658"
                  : occupied > 0
                    ? "#dd9a54"
                    : "#698898",
        weight: selected ? 6 : level ? 3 + level * 0.6 : 3,
        opacity: !enabled ? 1 : level ? 0.95 : 0.8,
        dashArray: enabled ? "" : "7 5",
      });
      const element = ref.line.getElement();
      if (element) {
        if (level) element.setAttribute("data-heat-level", String(level));
        else element.removeAttribute("data-heat-level");
      }
      ref.line.setTooltipContent(
        text(
          `${edge.name} · ${Math.round(edge.length_m)} m de cartografía · ${enabled ? "abierto" : "cerrado en el experimento"}${
            heat && enabled
              ? ` · ocupación simulada ${heat.occupied}/${heat.capacity} u. (${pct} %)`
              : ""
          }`,
        ),
      );
    }
  }, [edgeIndex, props.snapshot, props.selectedEdge, props.heat, ready]);
  const exploring = Boolean(
    props.exploration && props.exploration.step > 0 && !props.exploration.done,
  );
  useEffect(() => {
    const layer = overlay.current;
    if (!layer) return;
    layer.clearLayers();
    const s = props.scenario;
    if (props.comparison && !exploring) {
      for (const a of (props.showAll
        ? ["bfs", "dijkstra", "astar"]
        : [props.algorithm]) as Algorithm[]) {
        const r = props.comparison.results[a];
        r?.edge_ids.forEach((id) => {
          const e = edgeIndex.get(id);
          if (e)
            L.polyline(e.geometry as L.LatLngTuple[], {
              pane: "routes",
              color: ROUTE_COLORS[a],
              // Con el calor activo la ruta se vuelve un trazo fino punteado
              // para no tapar la ocupación de los tramos que recorre.
              weight: props.heat ? 2 : a === props.algorithm ? 5 : 3,
              opacity: props.heat ? 0.9 : a === props.algorithm ? 0.95 : 0.6,
              dashArray: props.heat
                ? "1 6"
                : a === "bfs"
                  ? "8 5"
                  : a === "astar"
                    ? "3 5"
                    : undefined,
              lineCap: "round",
              interactive: false,
            }).addTo(layer);
        });
      }
    }
    const nameCandidates = new Map<string, Edge>();
    for (const e of s.edges) {
      if (
        e.name &&
        e.name !== "Vía OSM sin nombre" &&
        (!nameCandidates.has(e.name) ||
          nameCandidates.get(e.name)!.length_m < e.length_m)
      )
        nameCandidates.set(e.name, e);
    }
    [...nameCandidates.values()]
      .sort((a, b) => b.length_m - a.length_m)
      .slice(0, 8)
      .forEach((e) => {
        L.marker(position(e.geometry!, 0.5), {
          icon: L.divIcon({
            className: "street-name",
            html: text(e.name!),
            iconSize: [130, 15],
            iconAnchor: [65, 7],
          }),
          interactive: false,
        }).addTo(layer);
      });
    for (const node of s.nodes) {
      const active = node.id === props.start || node.id === props.end;
      const closedNode =
        node.enabled === false || Boolean(props.blockedNodes?.has(node.id));
      const choosing =
        props.tool === "origin" ||
        props.tool === "destination" ||
        props.tool === "closeNode" ||
        props.tool === "demand";
      const visible = active || choosing || closedNode;
      const marker = L.circleMarker([node.lat!, node.lon!], {
        pane: "nodes",
        radius: active ? 9 : closedNode ? 7 : choosing ? 4 : 2.5,
        color: closedNode ? "#fa7c64" : active ? "#cfebdf" : "#637795",
        weight: active || closedNode ? 3 : 1,
        dashArray: closedNode ? "3 3" : undefined,
        fillColor: closedNode
          ? "#5a2620"
          : node.id === props.start
            ? "#1acb9a"
            : node.id === props.end
              ? "#eea057"
              : "#202d44",
        opacity: visible ? 1 : 0,
        fillOpacity: visible ? 1 : 0,
        interactive: visible,
        bubblingMouseEvents: false,
      }).addTo(layer);
      marker.bindTooltip(
        text(closedNode ? `${node.label} · cruce bloqueado` : node.label),
        { direction: "top" },
      );
      marker.on("click", () => {
        if (!latest.current.disabled) latest.current.onNode(node.id);
      });
      const el = marker.getElement();
      if (el) {
        el.setAttribute("data-node-id", node.id);
        el.setAttribute(
          "aria-label",
          closedNode ? `${node.label} (cruce bloqueado)` : node.label,
        );
        if (closedNode) el.setAttribute("data-closed", "true");
      }
      if (active)
        marker
          .bindTooltip(
            text(node.id === props.start ? "A · Origen" : "B · Destino"),
            { permanent: true, direction: "top", className: "place-label" },
          )
          .openTooltip();
    }
    const demand = new Map<string, number>();
    s.demand_waves.forEach((w) =>
      demand.set(w.origin, (demand.get(w.origin) ?? 0) + w.units),
    );
    demand.forEach((count, id) => {
      const node = nodeIndex.get(id);
      if (!node) return;
      L.marker([node.lat!, node.lon!], {
        icon: L.divIcon({
          className: "demand-pin",
          html: `<span>＋ ${count} u.</span>`,
          iconSize: [58, 24],
          iconAnchor: [-12, 12],
        }),
        interactive: false,
      }).addTo(layer);
    });
  }, [
    props.scenario,
    props.start,
    props.end,
    props.tool,
    props.comparison,
    props.algorithm,
    props.showAll,
    props.blockedNodes,
    props.heat,
    exploring,
    edgeIndex,
    nodeIndex,
    ready,
  ]);
  // Exploración: actualización incremental (solo cambian los elementos cuyo
  // estado cambió), para reproducir cientos de pasos sin redibujar la red.
  useEffect(() => {
    const layer = explore.current;
    if (!layer) return;
    const marks = exploreMarks.current;
    const x = props.exploration;
    const wanted = new Map<string, string>();
    if (x && x.step > 0) {
      x.considered.forEach((id) => wanted.set(`e:${id}`, "considered"));
      x.expanded.forEach((id) => wanted.set(`n:${id}`, "expanded"));
      x.frontier.forEach((id) => wanted.set(`n:${id}`, "frontier"));
      if (x.current) wanted.set(`n:${x.current}`, "current");
      const route = props.comparison?.results[props.algorithm];
      if (x.done && route && !route.reachable)
        wanted.set(`n:${props.end}`, "unreachable");
    }
    for (const [key, mark] of marks) {
      if (!wanted.has(key)) {
        mark.remove();
        marks.delete(key);
      }
    }
    for (const [key, status] of wanted) {
      const prev = marks.get(key);
      if (prev && (prev.options as { status?: string }).status === status)
        continue;
      prev?.remove();
      const id = key.slice(2);
      let mark: L.CircleMarker | L.Polyline | undefined;
      if (key.startsWith("e:")) {
        const e = edgeIndex.get(id);
        if (e?.geometry)
          mark = L.polyline(e.geometry as L.LatLngTuple[], {
            pane: "explore",
            color: EXPLORE.considered,
            weight: 2,
            opacity: 0.7,
            dashArray: "2 5",
            interactive: false,
          });
      } else {
        const n = nodeIndex.get(id);
        if (n)
          mark = L.circleMarker([n.lat!, n.lon!], {
            pane: "explore",
            interactive: false,
            ...(status === "current"
              ? {
                  radius: 11,
                  color: EXPLORE.current,
                  weight: 4,
                  fillColor: EXPLORE.current,
                  fillOpacity: 0.35,
                }
              : status === "frontier"
                ? {
                    radius: 6,
                    color: EXPLORE.frontier,
                    weight: 2.5,
                    dashArray: "2 2",
                    fillOpacity: 0,
                  }
                : status === "unreachable"
                  ? {
                      radius: 13,
                      color: "#fa7c64",
                      weight: 3,
                      dashArray: "4 3",
                      fillOpacity: 0,
                    }
                  : {
                      radius: 4,
                      color: EXPLORE.expanded,
                      weight: 1,
                      fillColor: EXPLORE.expanded,
                      fillOpacity: 0.55,
                    }),
          });
      }
      if (!mark) continue;
      (mark.options as { status?: string }).status = status;
      if (status === "current")
        mark.bindTooltip(text("Expandiendo"), {
          permanent: true,
          direction: "right",
          className: "explore-label",
        });
      if (status === "unreachable")
        mark.bindTooltip(text("Destino inalcanzable"), {
          permanent: true,
          direction: "right",
          className: "explore-label unreachable",
        });
      mark.addTo(layer);
      marks.set(key, mark);
    }
  }, [
    props.exploration,
    props.comparison,
    props.algorithm,
    props.end,
    edgeIndex,
    nodeIndex,
    ready,
  ]);
  // Flujo: marcadores reutilizados (pool). Cada fotograma solo mueve
  // posiciones; los conteos solo cambian cuando cambia el snapshot.
  const fraction = reducedMotion ? 0 : props.fraction;
  useEffect(() => {
    const layer = flow.current;
    if (!layer) return;
    const layout = flowLayout(props.snapshot, edgeIndex, fraction);
    const perUnit = props.scenario.units_per_group;
    const pool = flowPool.current;
    layout.groups.forEach((g, i) => {
      const edge = edgeIndex.get(g.edgeId)!;
      const geometry = edge.geometry!;
      const head = position(geometry, g.progress);
      const back = Math.max(0, g.progress - Math.min(0.35, 24 / edge.length_m));
      const tail = position(geometry, back);
      let slot = pool[i];
      if (!slot) {
        slot = {
          dot: L.marker(head, { interactive: false, keyboard: false }),
          tail: L.polyline([tail, head], {
            pane: "flowTrails",
            color: "#ffb08a",
            weight: 4,
            opacity: 0.55,
            lineCap: "round",
            interactive: false,
          }),
          units: -1,
          tooltip: "",
        };
        pool.push(slot);
      }
      if (!layer.hasLayer(slot.dot)) {
        slot.dot.addTo(layer);
        slot.tail.addTo(layer);
      }
      slot.dot.setLatLng(head);
      slot.tail.setLatLngs([tail, head]);
      if (slot.units !== g.units) {
        slot.units = g.units;
        slot.dot.setIcon(
          L.divIcon({
            className: "flow-dot",
            html: `<span>${g.units}</span>`,
            iconSize: g.units > 9 ? [26, 26] : [22, 22],
          }),
        );
        slot.dot
          .getElement()
          ?.setAttribute(
            "aria-label",
            `${g.units} unidades ficticias en tránsito`,
          );
      }
      const tip = `${g.units} u. ficticias en tránsito (${g.units * perUnit} peatones ficticios) · ${edge.name ?? edge.id}`;
      if (slot.tooltip !== tip) {
        slot.tooltip = tip;
        slot.dot.unbindTooltip().bindTooltip(text(tip));
      }
    });
    for (let i = layout.groups.length; i < pool.length; i++) {
      pool[i].dot.remove();
      pool[i].tail.remove();
    }
    const queues = queuePool.current;
    layout.queues.forEach((q, i) => {
      const edge = edgeIndex.get(q.edgeId)!;
      const at = position(edge.geometry!, Math.min(0.18, 14 / edge.length_m));
      let slot = queues[i];
      if (!slot) {
        slot = {
          badge: L.marker(at, { interactive: false, keyboard: false }),
          units: -1,
        };
        queues.push(slot);
      }
      if (!layer.hasLayer(slot.badge)) slot.badge.addTo(layer);
      slot.badge.setLatLng(at);
      if (slot.units !== q.units) {
        slot.units = q.units;
        slot.badge.setIcon(
          L.divIcon({
            className: "queue-badge",
            html: `<span aria-hidden="true">⏸</span><b>${q.units}</b>`,
            iconSize: [38, 20],
            iconAnchor: [19, 26],
          }),
        );
        slot.badge
          .getElement()
          ?.setAttribute(
            "aria-label",
            `${q.units} unidades ficticias en cola para entrar a ${edge.name ?? edge.id}`,
          );
      }
    });
    for (let i = layout.queues.length; i < queues.length; i++)
      queues[i].badge.remove();
    // Llegadas: aviso breve una vez por tick (no por fotograma).
    const tick = props.snapshot?.tick;
    if (tick !== lastArrivalTick.current) {
      lastArrivalTick.current = tick;
      arrivalMarks.current.forEach((m) => m.remove());
      arrivalMarks.current = layout.arrivals.flatMap((a) => {
        const n = nodeIndex.get(a.nodeId);
        if (!n) return [];
        return [
          L.marker([n.lat!, n.lon!], {
            interactive: false,
            keyboard: false,
            icon: L.divIcon({
              className: `arrival-pulse${reducedMotion ? " static" : ""}`,
              html: `<span>+${a.units}</span>`,
              iconSize: [40, 40],
            }),
          }).addTo(layer),
        ];
      });
    }
    const shell = root.current?.parentElement;
    if (shell) {
      shell.dataset.transitUnits = String(layout.inTransit);
      shell.dataset.queuedUnits = String(layout.queued);
      shell.dataset.flowGroups = String(layout.groups.length);
    }
  }, [
    props.snapshot,
    fraction,
    props.scenario.units_per_group,
    edgeIndex,
    nodeIndex,
    reducedMotion,
    ready,
  ]);
  return (
    <div className="city-map-shell">
      <div
        ref={root}
        className={`city-map tool-${props.tool}`}
        role="region"
        aria-label={props.label ?? "Mapa interactivo de calles de Puno"}
      />
      {props.controls !== false && (
        <div className="map-base-controls">
          <button
            onClick={() => {
              if (map.current)
                map.current.fitBounds(
                  L.latLngBounds(
                    props.scenario.nodes.map(
                      (n) => [n.lat!, n.lon!] as L.LatLngTuple,
                    ),
                  ).pad(0.04),
                );
            }}
          >
            ⌖ Centrar Puno
          </button>
          <label>
            <input
              type="checkbox"
              checked={tiles}
              onChange={(e) => setTiles(e.target.checked)}
            />{" "}
            Fondo OSM en línea
          </label>
          {props.onHeatChange && (
            <label>
              <input
                type="checkbox"
                checked={Boolean(props.heat)}
                onChange={(e) => props.onHeatChange?.(e.target.checked)}
              />{" "}
              Mapa de calor
            </label>
          )}
        </div>
      )}
      {props.heat && (
        <div
          className="heat-legend"
          role="group"
          aria-label="Leyenda del mapa de calor: ocupación simulada (ocupación / capacidad ficticia), no afluencia real"
        >
          <b>Ocupación simulada</b>
          <ol>
            <li title="0 %">
              <i className="heat-zero" aria-hidden="true" />
            </li>
            {HEAT_STEPS.map((s) => (
              <li key={s.label} title={s.label}>
                <i style={{ background: s.color }} aria-hidden="true" />
              </li>
            ))}
          </ol>
          <span className="heat-scale" aria-hidden="true">
            <span>0 %</span>
            <span>100 %</span>
          </span>
          <small>
            Ficticia, no afluencia real · rojo discontinuo = cerrado
          </small>
        </div>
      )}
      {tileError && (
        <div className="tile-error" role="status">
          El fondo en línea no respondió. La red local sigue disponible.
        </div>
      )}
      <div className="cartography-label">
        CARTOGRAFÍA OSM REAL · FLUJOS Y CAPACIDADES SIMULADOS
      </div>
    </div>
  );
}
