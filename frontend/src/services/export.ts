import type { Comparison, Scenario, Simulation } from "../model/types";
export const WARNING =
  "Simulación académica con datos ficticios. No es una herramienta oficial de evacuación, seguridad pública ni gestión de emergencias.";
export function report(
  scenario: Scenario,
  comparison: Comparison | undefined,
  simulation: Simulation | undefined,
  seed: number,
  algorithm: string,
) {
  return {
    warning: WARNING,
    timestamp_export_utc: new Date().toISOString(),
    scenario_id: scenario.id,
    schema_version: scenario.schema_version,
    source_type: scenario.source_type,
    source_url: scenario.source_url ?? null,
    provenance: scenario.provenance ?? null,
    engine_version: String(
      comparison?.engine_version ?? simulation?.engine_version ?? "1.3.0",
    ),
    seed,
    tick_seconds: 10,
    algorithm,
    parameters: scenario.simulation_params,
    modified_edges:
      comparison?.modified_edges ?? simulation?.modified_edges ?? {},
    scenario,
    comparison,
    simulation,
  };
}
export function csv(
  data: ReturnType<typeof report> & {
    baseline?: { simulation: Simulation; scenario: Scenario };
  },
): string {
  const rows: unknown[][] = [
    ["warning", data.warning],
    ["timestamp_export_utc", data.timestamp_export_utc],
    ["scenario_id", data.scenario_id],
    ["schema_version", data.schema_version],
    ["source_type", data.source_type],
    ["source_url", data.source_url],
    ["provenance", JSON.stringify(data.provenance)],
    [
      "baseline",
      data.baseline
        ? JSON.stringify({
            algorithm: data.baseline.simulation.algorithm,
            seed: data.baseline.simulation.seed,
            duration_ticks: data.baseline.simulation.snapshots.length,
            final_metrics: data.baseline.simulation.final_metrics,
            scenario: data.baseline.scenario,
          })
        : "",
    ],
    ["engine_version", data.engine_version],
    ["seed", data.seed],
    ["tick_seconds", data.tick_seconds],
    ["algorithm", data.algorithm],
    ["parameters", JSON.stringify(data.parameters)],
    [
      "modified_edges",
      JSON.stringify(
        data.comparison?.modified_edges ?? data.simulation?.modified_edges,
      ),
    ],
    ["scenario", JSON.stringify(data.scenario)],
    [],
    [
      "algorithm",
      "reachable",
      "hops",
      "cost_seconds",
      "expanded_count",
      "elapsed_ms",
      "edge_ids",
    ],
  ];
  Object.values(data.comparison?.results ?? {}).forEach((r) =>
    rows.push([
      r.algorithm,
      r.reachable,
      r.hops,
      r.cost_seconds,
      r.expanded_count,
      r.elapsed_ms,
      r.edge_ids.join(" > "),
    ]),
  );
  rows.push(
    [],
    [
      "tick",
      "pending",
      "waiting",
      "in_transit",
      "arrived",
      "unreachable",
      "mean_travel_seconds",
      "max_queue",
      "arrival_rate",
    ],
  );
  data.simulation?.snapshots.forEach((s) =>
    rows.push([
      s.tick,
      s.metrics.pending,
      s.metrics.waiting,
      s.metrics.in_transit,
      s.metrics.arrived,
      s.metrics.unreachable,
      s.metrics.mean_travel_seconds,
      s.metrics.max_queue,
      s.metrics.arrival_rate,
    ]),
  );
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n")
  );
}
export function download(content: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
