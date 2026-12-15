# 05 · Datos, escenarios de ejemplo y futura cartografía

## Fuentes de información

**1. Documento académico aportado por el usuario:** Mg. Aldo H. Zanabria Gálvez, _Temas de investigación aplicados a la realidad de Puno_, actualización 17-09-2026. Base temática: congestionamiento (tema 5), rutas (tema 7), afluencia en eventos masivos (tema 16); el documento también exige pertinencia territorial, trazabilidad y validación de datasets (sección 5). No contiene un grafo peatonal validado para CandelariaLab ni parámetros reales de tránsito/capacidad.

**2. Documentación técnica de cartografía:**

- OSMnx (importación y simplificación de red, edición consultada): https://osmnx.readthedocs.io/en/stable/getting-started.html
- Datos OpenStreetMap: https://www.openstreetmap.org/
- Geofabrik Perú: https://download.geofabrik.de/south-america/peru.html
- Leaflet (si se activa capa geográfica): https://leafletjs.com/examples/quick-start/
- Política de teselas OSM: https://operations.osmfoundation.org/policies/tiles/

**3. Datos de demostración de V1:** **sintéticos generados para este paquete**. No están georreferenciados a calles reales. Las coordenadas son metros ficticios en una malla; los costos y oleadas son supuestos.

## Esquema de escenario

`data/schema/scenario.schema.json` define los campos. Un escenario tiene:

- `schema_version`, `id`, `title`, `description`, `source_type`, `warning`.
- `simulation_params` (tick, velocidades, parámetros de congestión, semilla y duración).
- `nodes` (`id`, `label`, `x_m`, `y_m`).
- `edges` (IDs de origen/destino, longitud, capacidad ocupacional, throughput, carga inicial, activo).
- `demand_waves` (`tick`, `origin`, `destination`, `units`).
- `events` **opcional**: cierre/reapertura de arista (`tick`, `edge_id`, `enabled`) al comienzo del tick. Por ejemplo, en `demanda_intensa` una vía cierra temporalmente.

Las restricciones dinámicas de usuario se mandan en la petición y **no se guardan alterando los originales**.

## Cinco fixtures incluidos

| ID / Archivo | Descripción | Prueba visual útil |
|---|---|---|
| `normal` / `normal.json` | Red 3 × 4, todas vías abiertas | Equivalencia BFS/Dijkstra/A* cuando todos los costos son iguales |
| `congestion_norte` / `congestion_norte.json` | Saturación ficticia de algunos tramos superiores | BFS (saltos) frente a Dijkstra/A* (costo) |
| `corte_via` / `corte_via.json` | Dos cierres de vías consecutivas | Recalcular rutas sin cruzar tramos cerrados |
| `cierre_critico` / `cierre_critico.json` | Cortes que separan zona de destino | Estado `unreachable`, sin bloqueos ni errores |
| `demanda_intensa` / `demanda_intensa.json` | Oleadas mayores que el throughput y cierre temporal | Colas, reenrutamiento y conservación de unidades |

**Importante:** todos usan nombres S0–S11 y coordenadas sintéticas; no etiquetar como calles reales de Puno.

## Validación de ingreso

- IDs únicos; nodos referenciados existentes; no aceptar `NaN`/infinito.
- `length_m >= Euclidean(from,to)` para habilitar heurística geométrica de A*, salvo fallback `h=0`.
- Capacidad y throughput enteros positivos; carga externa inicial dentro de capacidad.
- Oleadas con `tick >= 0`, origen/destino válidos y unidades enteras positivas. Eventos con `edge_id` existente, `tick` no negativo y orden determinista.
- `simulation_params` consistentes (tick, velocidades, semilla, duración y alfa/beta).
- Límites de tamaño configurables; rechazar archivos enormes con mensaje legible.
- Prohibir ejecución de contenido, rutas de archivos arbitrarias y URLs introducidas por usuario en la V1.

## Proceso opcional de cartografía de Puno (V1.1, no bloquear MVP)

1. Seleccionar una pequeña área alrededor del centro de Puno (polígono/área explícita); no inventar límites geográficos.
2. Descargar una **red peatonal**, no una red exclusivamente de automóviles, con OSMnx (comprobar API instalada antes de ejecutar).
3. Proyectar a CRS métrico apropiado antes de calcular longitudes euclidianas y costos.
4. Simplificar topología y convertir a `Node/Edge` dirigidos; conservar id/geom original y procedencia.
5. Examinar a mano al menos 10 segmentos y 10 intersecciones en un mapa para detectar errores obvios; documentar cobertura incompleta.
6. Asignar capacidades y niveles de congestión **sintéticos** y claramente etiquetados, nunca deducir capacidad real solo del mapa.
7. Conservar aviso OSM, fecha de extracción, consulta, licencia y requisitos de atribución. Para tiles públicas obedecer política de uso o emplear proveedor conforme y autorizado.
8. Guardar dataset convertido versionado y un informe de transformación; no generar datos «realistas» inventando nombres o coordenadas.

## Política de provenance / reproducibilidad

Exportaciones incluyen: `scenario_id`, `schema_version`, `source_type`, `source_url` si aplica, `engine_version`, `seed`, `tick_seconds`, `algorithm`, `parameters`, `modified_edges`, `timestamp_export_utc`, `warning`. Los datos locales añadidos requerirán fecha, versión, licencia y método de obtención. No registrar datos personales ni ubicaciones individuales de participantes.
