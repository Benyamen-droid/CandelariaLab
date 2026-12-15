import type { Dispatch, SetStateAction } from "react";
import type { Simulation } from "../model/types";
import { number } from "../utils/format";
type Props = {
  simulation?: Simulation;
  tick: number;
  duration: number;
  busy: boolean;
  playing: boolean;
  setPlaying: Dispatch<SetStateAction<boolean>>;
  setTick: Dispatch<SetStateAction<number>>;
};
export function Flow({
  simulation,
  tick,
  duration,
  busy,
  playing,
  setPlaying,
  setTick,
}: Props) {
  const snapshot = simulation?.snapshots[tick];
  return (
    <section className="panel flow">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">04 / SIMULACIÓN DISCRETA</span>
          <h2>El flujo a través del tiempo</h2>
        </div>
        <span className="mono">
          Tick {simulation ? tick : "—"} /{" "}
          {simulation ? simulation.snapshots.length - 1 : duration - 1} ·{" "}
          {number((tick * 10) / 60)} min virtuales
        </span>
      </div>
      <div className="playback">
        <button
          disabled={
            !simulation || busy || tick >= simulation.snapshots.length - 1
          }
          onClick={() => setPlaying(!playing)}
        >
          {playing ? "Pausar simulación" : "Reproducir simulación"}
        </button>
        <button
          disabled={
            !simulation || busy || tick >= simulation.snapshots.length - 1
          }
          onClick={() => {
            setPlaying(false);
            setTick((t) => t + 1);
          }}
        >
          Avanzar 1 tick
        </button>
        <button
          disabled={!simulation}
          onClick={() => {
            setPlaying(false);
            setTick(0);
          }}
        >
          Reiniciar reloj
        </button>
      </div>
      <input
        aria-label="Tick de simulación"
        type="range"
        min="0"
        max={simulation ? simulation.snapshots.length - 1 : 0}
        value={tick}
        onChange={(e) => {
          setPlaying(false);
          setTick(Number(e.target.value));
        }}
      />
      <div className="metrics">
        {(
          [
            ["waiting", "En espera"],
            ["in_transit", "En tránsito"],
            ["arrived", "Llegadas"],
            ["unreachable", "Sin camino"],
            ["pending", "Pendientes"],
          ] as const
        ).map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <strong>{number(snapshot?.metrics[key], 0)}</strong>
          </div>
        ))}
      </div>
      {snapshot ? (
        <>
          <p>
            Conservación: {snapshot.metrics.pending} +{" "}
            {snapshot.metrics.waiting} + {snapshot.metrics.in_transit} +{" "}
            {snapshot.metrics.arrived} + {snapshot.metrics.unreachable} ={" "}
            <b>{snapshot.metrics.scheduled} unidades programadas</b>.
          </p>
          <p className="micro">
            Cola máxima: {snapshot.metrics.max_queue} · Tasa de llegada:{" "}
            {number(snapshot.metrics.arrival_rate * 100)}% de emitidas · Viaje
            medio: {number(snapshot.metrics.mean_travel_seconds)} s virtuales
            (solo llegadas; sesgo por no llegadas).
          </p>
          <svg
            className="chart"
            viewBox="0 0 900 120"
            role="img"
            aria-label="Serie de espera y llegadas por tick"
          >
            <title>Espera y llegadas en unidades ficticias</title>
            {(["waiting", "arrived"] as const).map((key) => (
              <polyline
                key={key}
                fill="none"
                stroke={key === "waiting" ? "#b64a2b" : "#17665c"}
                strokeWidth="3"
                points={simulation!.snapshots
                  .map(
                    (s, i) =>
                      `${20 + (i / Math.max(1, simulation!.snapshots.length - 1)) * 860},${105 - (s.metrics[key] / Math.max(1, snapshot.metrics.scheduled)) * 90}`,
                  )
                  .join(" ")}
              />
            ))}
            <text x="20" y="15">
              Espera (naranja) / Llegadas (verde) · ticks →
            </text>
          </svg>
          <details>
            <summary>Tabla de métricas por tick</summary>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tick</th>
                    <th>Pendientes</th>
                    <th>Espera</th>
                    <th>Tránsito</th>
                    <th>Llegadas</th>
                    <th>Sin camino</th>
                  </tr>
                </thead>
                <tbody>
                  {simulation!.snapshots.map((s) => (
                    <tr key={s.tick}>
                      <td>{s.tick}</td>
                      {(
                        [
                          "pending",
                          "waiting",
                          "in_transit",
                          "arrived",
                          "unreachable",
                        ] as const
                      ).map((k) => (
                        <td key={k}>{s.metrics[k]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="empty">
          Ejecuta una simulación para observar las oleadas y colas FIFO.
        </p>
      )}
      <p className="micro">
        Los cierres impiden nuevas admisiones. Las unidades que ya transitan
        terminan su tramo; las colas cerradas se reenrutan al siguiente tick. La
        semilla se conserva como metadato: V1 no usa aleatoriedad.
      </p>
    </section>
  );
}
