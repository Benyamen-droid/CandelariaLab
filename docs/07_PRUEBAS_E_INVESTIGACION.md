# 07 · Pruebas, métricas y diseño de investigación

## 1. Matriz de pruebas obligatorias

| ID | Caso | Resultado esperado |
|---|---|---|
| T01 | Fuente = destino | Ruta de un nodo, 0 saltos, 0 costo |
| T02 | Grafo de costos uniformes | BFS/Dijkstra/A* encuentran costo óptimo y mismo # saltos (rutas pueden diferir) |
| T03 | Grafo ponderado con ruta de más aristas pero menor costo | BFS puede elegir menos saltos; Dijkstra/A* menor costo |
| T04 | Dos segmentos cerrados | Ningún resultado usa arista cerrada |
| T05 | Objetivo desconectado | `reachable=false`, costo nulo, traza válida, UI sin crash |
| T06 | Aristas dirigidas y paralelas | Respeto a dirección y al ID de arista correcto |
| T07 | Costos iguales | Desempate determinista con orden estable |
| T08 | A* en grafo geométrico válido | Mismo costo mínimo que Dijkstra (tolerancia 1e-9) |
| T09 | Longitud menor que distancia geométrica | Rechazo del fixture o fallback `h=0` documentado |
| T10 | Alta demanda frente a throughput limitado | Aparecen colas, sin capacidad excedida |
| T11 | Corrida en 120 ticks con misma seed | Idénticos snapshots y métricas salvo `elapsed_ms` |
| T12 | Oleada origen=destino | Llega inmediatamente en el tick de creación |
| T13 | Cierre en escenario | Nadie entra en una arista cerrada; quienes estaban en tránsito terminan tramo |
| T14 | Conservación por tick | Pendientes + esperando + tránsito + llegados + no alcanzables = demanda total |
| T15 | Escenario inválido | Error de validación explícito, sin corrupción del proceso |
| T16 | Compara rutas tras cambiar ocupación/cierre | Se calcula sobre estado modificado, sin mutar fixture base |
| T17 | UI controles + exportación | Cambios visibles y reporte con aviso académico y semilla |
| T18 | Ejecución con 300 nodos | Termina dentro del límite configurado; sin hacer promesas de FPS absolutos |

## 2. Pruebas de invariantes del motor

Al finalizar **cada tick** ejecutar aserciones en modo prueba:

- ocupación `0 <= O_e <= C_e`;
- todos los IDs de unidades únicos y presentes exactamente una vez;
- una unidad está en un solo estado;
- no hay admisión de unidades a tramos inhabilitados;
- todas las duraciones en tránsito positivas;
- saldo de unidades conservado;
- no existen costos negativos/no finitos;
- las métricas acumulativas `arrived` y `unreachable` no disminuyen.

## 3. Métricas y definiciones

### Ruteo (snapshot)

- **Costo ponderado:** suma de los pesos de la ruta en segundos virtuales (`null` si inalcanzable).
- **Saltos:** número de aristas del camino.
- **Nodos expandidos:** nodos válidos procesados por el algoritmo.
- **Tiempo computacional:** milisegundos reales para resolver, no representa tiempo de marcha.
- **Alcanzabilidad:** fracción de consultas con un camino en un conjunto de pruebas.

### Simulación (dinámica)

- **Unidades llegadas:** conteo total que alcanzó destino hasta el tick final.
- **Unidades en espera:** cantidad en colas/nodos al final del tick.
- **Unidades en tránsito:** ocupando tramos al final del tick.
- **Tiempo virtual medio de viaje:** promedio de `(tick_arrival - tick_spawn) * tick_seconds` para **llegadas**, indicando sesgo por no llegadas.
- **Cola máxima:** pico de suma de unidades esperando (y opcionalmente máximo por arista).
- **Tasa de llegada:** llegadas / unidades emitidas, reportando horizonte simulado.
- **Costos y demanda:** explícitamente supuestos; no cifras oficiales.

## 4. Diseño experimental recomendado

### Experimento A: comparación de caminos

- Escenarios: normal, congestión norte, cierre de vía, cierre crítico.
- Fijar origen S0 y destino S11 (y 5 pares adicionales definidos y publicados).
- Ejecutar BFS, Dijkstra y A* sobre el **mismo snapshot de pesos**.
- Recopilar saltos, costo ponderado, expansiones y duración computacional.
- Comprobar H1 y H2, sin afirmar que un algoritmo es universalmente «mejor».

### Experimento B: dinámica de colas

- Escenarios: normal y demanda intensa; mismos parámetros, duración 120 ticks, seeds 42/123/2026.
- Ejecutar la simulación con cada algoritmo; comparar llegadas, cola máxima, tiempos y unidades sin camino.
- Aclarar que el estado diverge entre métodos en función del propio ruteo.
- Considerar 30 corridas con seeds explícitas solo si se añade aleatoriedad controlada. Para el generador completamente determinista, repetir una seed no aporta replicaciones independientes.

### Experimento C: complejidad

- Grafos sintéticos válidos de 12, 50, 100, 300 nodos con densidad anotada.
- Cronometrar 30 ejecuciones por combinación tras calentamiento; informar mediana y p95, lenguaje/runtime/equipo.
- Explicar complejidades teóricas `BFS O(V+E)` y `Dijkstra/A* con heap O((V+E)log V)` (A* depende también de heurística/distribución).
- Evitar comparar milisegundos entre equipos distintos o prometer valores concretos.

## 5. Evidencias para informe académico

- Tabla que relacione problema social regional y adaptación algorítmica del documento del profesor.
- Diagrama del grafo, cola y heap, con pseudocódigo/explicación de cada algoritmo.
- Casos de prueba conocidos con rutas esperadas.
- Capturas de 3 escenarios y tablas exportadas.
- Gráficos comparativos de exploración, costo y colas.
- Análisis de limitaciones de datos y de cualquier amenaza a la validez.
- Conclusiones solo sobre el modelo simulado; propuestas para validación futura.

## 6. Puerta de aceptación de V1

- 100% de las pruebas automáticas P0 diseñadas pasan; sin defectos conocidos de conservación.
- Dijkstra/A* coinciden en costo en todos los casos geométricos válidos.
- BFS no se representa incorrectamente como óptimo para pesos arbitrarios.
- Las cinco fichas JSON validan contra el esquema.
- API/UX cubren RF-01–RF-10 y el aviso académico no puede omitirse.
- Comandos de arranque y pruebas documentados y ejecutados al menos una vez si el entorno los permite.
- Si faltan pruebas por limitación ambiental, **no declarar la V1 validada** y reportar bloqueo.
