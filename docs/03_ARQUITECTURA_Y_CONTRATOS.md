# 03 · Arquitectura, contrato de API y responsabilidades

## Stack propuesto para V1

- **Frontend:** React + TypeScript + Vite, SVG propio para red ficticia (Leaflet se reserva para importación cartográfica posterior).
- **Backend:** Python 3.12+, FastAPI, Pydantic 2, Uvicorn.
- **Pruebas:** pytest para core/API, Vitest + Testing Library para componentes. Playwright es opcional para un recorrido E2E completo cuando el entorno lo permita.
- **Persistencia:** escenarios JSON versionados y exportaciones en navegador; no requiere base de datos. SQLite solo si surge una necesidad sustentada.
- **Objetivo operativo:** ejecución local en Windows/PowerShell y Linux/macOS. No requiere cuenta ni pago.

El stack es una **decisión de proyecto propuesta**, no una exigencia del PDF del profesor.

## Estructura objetivo

```text
CandelariaLab/
  AGENTS.md
  README.md
  docs/
    01_VISION_Y_ALCANCE.md
    02_REQUISITOS_Y_UX.md
    03_ARQUITECTURA_Y_CONTRATOS.md
    04_MODELO_Y_ALGORITMOS.md
    05_DATOS_Y_ESCENARIOS.md
    06_IMPLEMENTACION_POR_FASES.md
    07_PRUEBAS_E_INVESTIGACION.md
    08_RIESGOS_Y_REFERENCIAS.md
    09_PROMPT_UNICO_CODEX.md
  data/
    schema/scenario.schema.json
    scenarios/*.json
  backend/
    pyproject.toml  # o requirements.txt + config tests, decisión razonada
    candelarialab/
      core/
        domain.py
        graph.py
        queue_fifo.py
        min_heap.py
        bfs.py
        dijkstra.py
        astar.py
        routing.py
        simulation.py
        metrics.py
        validation.py
      api/
        app.py
        models.py
        scenarios.py
    tests/
      unit/
      integration/
  frontend/
    package.json
    src/
      api/
      components/
      features/
        scenario/
        routes/
        simulation/
        analytics/
      App.tsx
    tests/
```

Si el repositorio ya contiene módulos equivalentes, **adaptar en lugar de duplicar**. El backend debe poder importarse y probarse sin levantar el servidor.

## Modelo de dominio (contrato lógico)

- **Node:** `id: str`, `x_m: float`, `y_m: float`, `label: str`.
- **Edge (dirigida):** `id: str`, `from: node_id`, `to: node_id`, `length_m: float > 0`, `enabled: bool`, `occupancy_capacity_units: int >= 1`, `throughput_units_per_tick: int >= 1`, `background_occupancy_units: int >= 0` (demanda de fondo ficticia no incluida en las unidades rastreadas).
- **Graph:** nodos indexados por ID (mapa hash), aristas indexadas por ID, `adjacency[node_id] -> list[edge_id]`.
- **Scenario:** identificador, descripción, versión, procedencia, `units_per_group`, parámetros del motor, grafo, oleadas de demanda y configuraciones iniciales.
- **EdgeEvent:** `tick`, `edge_id`, `enabled`; cambia admisión desde el inicio de un tick, sin expulsar unidades que ya estaban transitando.
- **DemandWave:** `tick`, `origin`, `destination`, `units` (unidades agregadas ficticias).
- **RouteResult:** algoritmo, camino de `node_ids`, `edge_ids`, `hops`, `cost_seconds`, `expanded_count`, `search_trace`, `reachable`, `elapsed_ms` (medición no determinista por naturaleza).
- **SimulationState:** `tick`, colas FIFO por arista, unidades en tránsito con tiempo restante, llegadas, unidades no asignadas/no alcanzables y estadísticas.

No usar coordenadas geográficas directamente para medir distancias euclidianas: el core recibe `x_m/y_m` **en metros**. Si se importa OSM (lat/lon), convertir primero a un sistema proyectado adecuado. La V1 sintética ya tiene coordenadas métricas.

## API HTTP propuesta (versionable)

| Método | Ruta | Función |
|---|---|---|
| GET | `/api/health` | Estado de API |
| GET | `/api/scenarios` | IDs, nombres y fuentes |
| GET | `/api/scenarios/{id}` | Escenario completo y validado |
| POST | `/api/routes/compare` | BFS/Dijkstra/A* desde estado común |
| POST | `/api/simulations/run` | Simulación por ticks con semilla y algoritmo |

**POST `/api/routes/compare`** (ejemplo de solicitud):

```json
{
  "scenario_id": "congestion_norte",
  "start_node_id": "S0",
  "end_node_id": "S11",
  "closed_edge_ids": ["E01"],
  "occupancy_overrides": {"E02": 4}
}
```

Ejemplo de estructura de respuesta (los números son ilustrativos y deben calcularse, nunca fijarse):

```json
{
  "scenario_id": "congestion_norte",
  "cost_model": "weighted_time_v1",
  "results": {
    "bfs": {"reachable": true, "node_ids": [], "edge_ids": [], "hops": 0, "cost_seconds": 0, "expanded_count": 0, "search_trace": [], "elapsed_ms": 0},
    "dijkstra": {"reachable": true, "node_ids": [], "edge_ids": [], "hops": 0, "cost_seconds": 0, "expanded_count": 0, "search_trace": [], "elapsed_ms": 0},
    "astar": {"reachable": true, "node_ids": [], "edge_ids": [], "hops": 0, "cost_seconds": 0, "expanded_count": 0, "search_trace": [], "elapsed_ms": 0}
  },
  "warning": "Simulación académica con datos ficticios; no es una ruta de evacuación real"
}
```

El fragmento anterior solo muestra **forma de respuesta** y no datos verdaderos de ejecución. Si es más natural, usar modelos con `null` para costo/camino de rutas no alcanzables, pero mantener una semántica única y documentada.

**POST `/api/simulations/run`:**

```json
{
  "scenario_id": "congestion_norte",
  "algorithm": "dijkstra",
  "seed": 42,
  "duration_ticks": 120,
  "closed_edge_ids": [],
  "occupancy_overrides": {}
}
```

Respuesta: `scenario_id`, `algorithm`, `seed`, `tick_seconds`, `final_metrics`, `snapshots[]` (con métricas y estado gráfico por tick), `warning`, `engine_version`.

### Errores API

- `400/422`: escenario, IDs, parámetros o magnitudes inválidos, con mensaje por campo.
- `404`: ID de escenario inexistente.
- `413/422`: petición por encima de límites de recursos.
- `500`: error inesperado registrado en servidor, respuesta no sensible al cliente.
- CORS restringido al origen de desarrollo; mantener configuración centralizada.

## Decisiones para preservar coherencia

1. Los endpoints llaman al core y **no reimplementan algoritmos**.
2. `search_trace` y `snapshots` tienen esquema versionado para frontend/exportación.
3. Al abrir/cerrar una arista se recalcula sobre copia inmutable o snapshot del escenario.
4. La API devuelve datos; frontend controla reproducción visual, no la física/contabilidad.
5. Un grafo sintético se muestra con SVG; para mapas reales, Leaflet solo visualiza el mismo modelo lógico.
6. Los tests comprueban interfaces y semánticas, no detalles accidentales de implementación.
