import type { Edge, Snapshot } from "../model/types";

/** Mapa de calor de OCUPACIÓN SIMULADA por tramo: ocupación / capacidad
 * ficticia, tomada del snapshot del motor (o de la carga de fondo si aún no
 * hay corrida). No representa afluencia real de personas.
 *
 * Rampa secuencial de un solo tono (magenta), oscura = poca ocupación y clara =
 * mucha, con luminosidad OKLab monótona (0,43 → 0,82) y ≥ 2:1 sobre el fondo
 * del mapa. Se eligió un tono distinto de las rutas (naranja, verde, violeta),
 * de los cierres (coral discontinuo) y de las calles base (gris azulado). */
export const HEAT_STEPS = [
  { max: 0.2, color: "#7d3069", label: "1–20 %" },
  { max: 0.4, color: "#9a3378", label: "21–40 %" },
  { max: 0.6, color: "#c44892", label: "41–60 %" },
  { max: 0.8, color: "#e273ad", label: "61–80 %" },
  { max: 1, color: "#f6a9cd", label: "81–100 %" },
] as const;

/** Nivel 0 = sin ocupación (se dibuja como calle normal); 1–5 = escalones. */
export function heatLevel(ratio: number) {
  if (!(ratio > 0)) return 0;
  const i = HEAT_STEPS.findIndex((s) => ratio <= s.max + 1e-9);
  return (i === -1 ? HEAT_STEPS.length - 1 : i) + 1;
}

export type EdgeHeat = { ratio: number; occupied: number; capacity: number };

/** Ocupación de un tramo físico: el sentido más cargado de los dos. */
export function edgeHeat(
  edge: Edge,
  reverse: Edge | undefined,
  snapshot: Snapshot | undefined,
): EdgeHeat {
  const one = (e: Edge): EdgeHeat => {
    const occupied =
      snapshot?.edges[e.id]?.occupancy ?? e.background_occupancy_units;
    return {
      occupied,
      capacity: e.occupancy_capacity_units,
      ratio: occupied / e.occupancy_capacity_units,
    };
  };
  const a = one(edge);
  if (!reverse) return a;
  const b = one(reverse);
  return b.ratio > a.ratio ? b : a;
}
