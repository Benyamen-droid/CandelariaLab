export type Algorithm = "bfs" | "dijkstra" | "astar";
export type Node = {
  id: string;
  label: string;
  x_m: number;
  y_m: number;
  lat?: number;
  lon?: number;
  osm_id?: number;
  enabled?: boolean;
};
export type Edge = {
  id: string;
  from: string;
  to: string;
  length_m: number;
  enabled: boolean;
  occupancy_capacity_units: number;
  throughput_units_per_tick: number;
  background_occupancy_units: number;
  name?: string;
  osm_way_id?: number;
  geometry?: number[][];
};
export type Wave = {
  tick: number;
  origin: string;
  destination: string;
  units: number;
};
export type Scenario = {
  id: string;
  title: string;
  description: string;
  source_type: "synthetic" | "osm";
  source_url?: string | null;
  provenance?: {
    attribution: string;
    license: string;
    license_url: string;
    crs: string;
    retrieved_at_utc: string;
    source_sha256: string;
    bounds: number[];
    method: string;
    limitations: string;
  } | null;
  default_origin?: string;
  default_destination?: string;
  schema_version: string;
  warning: string;
  units_per_group: number;
  nodes: Node[];
  edges: Edge[];
  demand_waves: Wave[];
  events?: { tick: number; edge_id: string; enabled: boolean }[];
  simulation_params: {
    tick_seconds: number;
    default_duration_ticks: number;
    default_seed: number;
    walking_speed_m_s: number;
    maximum_speed_m_s: number;
    congestion_alpha: number;
    congestion_beta: number;
  };
};
export type Route = {
  algorithm: Algorithm;
  reachable: boolean;
  node_ids: string[];
  edge_ids: string[];
  hops: number | null;
  cost_seconds: number | null;
  expanded_count: number;
  discovered_count: number;
  elapsed_ms: number;
  heuristic_warning: string | null;
  search_trace: TraceEvent[];
};
/** Evento de traza del backend. Los campos numéricos existen desde
 * trace_schema_version 1.1.0; en trazas antiguas pueden faltar. */
export type TraceEvent = {
  type: "expand" | "relax" | "finish" | string;
  node_id: string;
  edge_id: string | null;
  g?: number;
  h?: number;
  f?: number;
  depth?: number;
  frontier_size?: number;
  expanded_count?: number;
};
export type Comparison = {
  results: Record<Algorithm, Route>;
  start_node_id?: string;
  end_node_id?: string;
  warning: string;
  [key: string]: unknown;
};
export type Metrics = {
  pending: number;
  waiting: number;
  in_transit: number;
  arrived: number;
  unreachable: number;
  scheduled: number;
  spawned: number;
  max_queue: number;
  arrival_rate: number;
  mean_travel_seconds: number | null;
  simulated_seconds: number;
};
export type Snapshot = {
  tick: number;
  metrics: Metrics;
  node_waiting: Record<string, number>;
  edges: Record<string, { enabled: boolean; occupancy: number; queue: number }>;
  movements: {
    edge_id: string;
    remaining_seconds: number;
    duration_seconds: number;
    units: number;
  }[];
  admissions?: { unit_id: number; edge_id: string; duration_seconds: number }[];
  completions?: { unit_id: number; edge_id: string }[];
  /** Llegadas registradas en este tick por nodo de destino (motor ≥ 1.2.0). */
  arrivals?: { node_id: string; units: number }[];
};
export type Simulation = {
  snapshots: Snapshot[];
  final_metrics: Metrics;
  algorithm: Algorithm;
  seed: number;
  warning: string;
  duration_ticks?: number;
  units_per_group?: number;
  demand_waves?: Wave[];
  [key: string]: unknown;
};
