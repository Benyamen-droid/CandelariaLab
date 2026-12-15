# 04 · Modelo matemático, algoritmos y simulación discreta

**Este documento es la referencia normativa para implementar el motor.** Ante ambigüedad en otros documentos, mantener sus invariantes.

## 1. Grafo y unidades

Sea `G=(V,E)` un **grafo dirigido** de intersecciones `V` y tramos transitables `E`. En V1 un tramo bidireccional se representa mediante **dos aristas dirigidas independientes**, con IDs distintos y propiedades separadas. No asumir simetría de restricciones. Distancia, coordenadas y tiempos se expresan en **metros** y **segundos virtuales**.

Cada arista `e` tiene:

- `L_e > 0`: longitud en metros;
- `C_e >= 1`: capacidad máxima de **unidades agregadas simultáneas**;
- `Q_e >= 1`: máximo de unidades que pueden **entrar por tick** (throughput);
- `O_e(t)` entre `0` y `C_e`: ocupación total del tramo = unidades simuladas en tránsito + `background_occupancy_units` externo, **fijo** y ficticio;
- `W_e(t) >= 0`: unidades en cola intentando entrar;
- `enabled_e`: permite o prohíbe nuevas entradas;
- `r_e = 1` si está activo, `0` si está cerrado.

La **ocupación de fondo** (`background_occupancy_units`) simula demanda ajena al conjunto de unidades programadas; cuenta para la capacidad y el costo pero **no** participa en el invariante de conservación de unidades rastreadas. Nunca generar unidades invisibles para intentar cuadrar balances. Si se quieren cargas variables de fondo, implementarlas en una ampliación documentada.

Por defecto **una unidad de simulación representa un grupo de 10 peatones ficticios** (metadato `units_per_group=10`). Es una unidad indivisible en el modelo: no interpretar su movimiento como el de una persona concreta. El indicador «personas equivalentes» es meramente ilustrativo (`unidades × units_per_group`).

### Parámetros iniciales recomendados

- `tick_seconds = 10` s virtuales.
- `walking_speed_m_s = 1.25` m/s, **valor supuesto**, no medido en Candelaria.
- `maximum_speed_m_s = 1.50` m/s, cota superior para heurística A*.
- `congestion_alpha = 1.0`, `congestion_beta = 2.0`, **supuestos ajustables documentados**.
- `duration_ticks = 120`; `seed = 42` para demostración inicial.

## 2. Función de costo ponderado

Para cada arista activa, calcular a partir de un **snapshot congelado**:

`base_time_e = L_e / walking_speed_m_s`

`ratio_e = min(1, O_e / C_e)`

`congestion_factor_e = 1 + alpha * ratio_e^beta`

`estimated_queue_delay_e = tick_seconds * W_e / Q_e`

`weight_e = base_time_e * congestion_factor_e + estimated_queue_delay_e`

Para aristas cerradas se prohíbe tránsito (`e` no pertenece a vecinos elegibles). Todos los pesos elegibles son **finitos, no negativos**. La cola estimada de costo orienta el ruteo, **no es un dato observado**. El valor de `W` puede ser 0 en un ruteo estático. El peso es una aproximación para comparar algoritmos, no una ecuación validada de dinámica de multitudes.

**Atención:** `C_e` (ocupación simultánea) y `Q_e` (entrada por tick) son magnitudes diferentes. No usar una variable de capacidad para ambos conceptos.

### BFS

- Usa `queue_fifo` implementada en el proyecto (o cola explícita con índice de lectura, sin `pop(0)` en bucles grandes).
- Busca el mínimo número de aristas y **no** minimiza `weight_e` cuando los pesos difieren.
- Calcula y reporta el `cost_seconds` real de la ruta encontrada sumando los pesos del snapshot, aunque optimice saltos.
- Complejidad: `O(V+E)` tiempo, `O(V)` espacio, suponiendo listas de adyacencia.

### Dijkstra

- Usa heap mínimo propio, distancia acumulada y `prev`.
- Optimiza `sum(weight_e)` y no atraviesa aristas cerradas.
- Complejidad esperada con heap binario: `O((V+E) log V)` en modelo de inserciones de candidatos duplicados; memoria dependiente de la cola de candidatos.
- Si `source=target`, devolver camino `[source]`, cero aristas, costo 0.

### A*

- Usa heap propio y `f(v)=g(v)+h(v)`.
- Heurística: `h(v) = distancia_euclidiana(v, destino) / maximum_speed_m_s`.
- Solo es admisible/consistente si las coordenadas están en metros, **cada longitud de arista es al menos la distancia geométrica entre sus extremos**, `maximum_speed_m_s >= walking_speed_m_s`, y la función de costo nunca baja del tiempo base. Validar estas condiciones en carga; si no se cumplen, usar `h=0` y registrar advertencia (no perder exactitud).
- En igualdad de costos, desempatar de forma determinista por ID/orden estable.
- Dijkstra y A* deben coincidir en **costo óptimo**, no necesariamente en camino si existen empates.

### Métricas de ruta

`reachable`, `path_nodes`, `path_edge_ids`, `hops`, `weighted_cost_seconds`, `expanded_count` (nodos extraídos válidamente y procesados), `discovered_count`, `trace` (extracción/relajación/finalización), `elapsed_ms` medida con `perf_counter`.

`elapsed_ms` no entra en el requisito de repetibilidad bit a bit; el resto de los resultados sí.

## 3. Motor de grupos y colas por ticks

En lugar de simular peatones individuales, simular **unidades discretas** que tienen origen, destino, ID determinista y ruta. Cada unidad está exactamente en un estado:

1. `pending` (todavía no aparece por calendario),
2. `waiting` (en un nodo y, si tiene próximo tramo, en la cola FIFO de esa arista),
3. `in_transit` (ocupando una arista, con `remaining_seconds > 0`),
4. `arrived` (llegó al destino),
5. `unreachable` (no existe ruta disponible al requerirla).

### Orden fijo de operaciones en tick `t`

1. Aplicar eventos previstos para ese tick (nuevas oleadas; `events[]` de cierre/apertura si existen, ordenados por `tick` y orden de aparición; cambios interactivos se convierten en snapshots nuevos para nueva ejecución).
2. Reducir `remaining_seconds` de unidades en tránsito por `tick_seconds`; liberar capacidad en las que completan segmento. Si termina en destino, contar llegada; en otro caso, pasar a `waiting` en nodo.
3. Para las unidades nuevas/en espera sin próximo tramo, calcular o actualizar la ruta según algoritmo elegido y estado del snapshot. **Solo recalcular en nodos, nunca teletransportar unidades ya transitando**.
4. Encolar unidades de forma FIFO en su siguiente tramo, con orden determinista `(tick_entrada, id_unidad)`; cada unidad entra una sola vez en una cola.
5. Para cada arista en orden estable de ID: admitir hasta `min(Q_e, C_e - O_e)` unidades de su cola. Tramo cerrado: no admitir; las unidades en cola deben intentar reenrutarse en el **siguiente** tick si se mantienen bloqueadas.
6. Para admitidas: fijar la duración de movimiento en el tramo con `moving_time = base_time_e * congestion_factor_e` al admitir; `duration = max(tick_seconds, ceil(moving_time / tick_seconds) * tick_seconds)`. **NO sumar `estimated_queue_delay` en el movimiento**, porque la unidad ya espera efectivamente en cola y se contaría dos veces. Incrementar ocupación simulada.
7. Registrar métricas del tick; validar invariantes.

Una **unidad que ya se encuentra dentro de un tramo y recibe un cierre** termina ese tramo y luego se reevalúa la ruta. Es una convención de simulación académica, no un protocolo operativo. Documentarla en UI si hay escenarios con cierres dinámicos.

### Reenrutamiento y oscilación

- Reenrutar al entrar en un nodo cuando se cerró un tramo de su ruta o cuando se llega a su turno de salida en condiciones distintas.
- Evitar reenrutar repetidamente una unidad que ya está en cola durante el mismo tick.
- Puede añadirse un enfriamiento de 1 tick antes de cambiar de cola tras un cierre, sin perder unidades.
- Si ya no hay destino alcanzable, marcar `unreachable` y liberar la cola; **no** abandonar ni borrar unidades silenciosamente.

### Contabilidad invariante

Para cada tick:

`created_units = pending_future_units + waiting_units + in_transit_units + arrived_units + unreachable_units`

La suma debe coincidir con el total de unidades programadas originalmente. Si se prefiere contar solo las unidades ya emitidas:

`spawned_units = waiting_units + in_transit_units + arrived_units + unreachable_units`.

Toda unidad que finaliza tramo decrementa exactamente una vez la ocupación. Nunca permitir ocupación mayor que capacidad. Una unidad nunca debe residir en dos colas o dos aristas a la vez.

## 4. Medición y escenarios

- Comparación **de rutas**: congelar un mismo snapshot de pesos para ejecutar BFS/Dijkstra/A*, independiente de resultados anteriores.
- Comparación **de simulación**: ejecutar cada algoritmo con la misma topología, parámetros, lista de oleadas y semilla. **Las ocupaciones pueden divergir endógenamente** después de que cada método elija caminos; eso es parte del experimento, no una entrada idéntica en todos los ticks.
- Simulación por ticks, sin `sleep()`: la interfaz interpreta `snapshots[]` y decide velocidad visual.
- Si una ejecución excede `duration_ticks`, las unidades restantes siguen `waiting`/`in_transit`, no cuentan como llegadas.
- No mezclar rendimiento CPU `elapsed_ms` con tiempo virtual `simulated_seconds`.

## 5. Casos borde obligatorios

- Grafo vacío o sin aristas; fuente y destino idénticos.
- Fuente/destino desconocidos, edge duplicada, conexión a nodo inexistente.
- No existe ruta; arista cerrada o camino desconectado.
- Longitud 0/negativa, capacidad 0/negativa, throughput 0/negativo, carga inicial mayor a capacidad.
- Unidades mayores que capacidad total de una vía: deben esperar; jamás rebasar la capacidad.
- Aristas paralelas o dos direcciones: manejar IDs de arista, no solo pares de nodos.
- Empates de costo y coordenadas iguales: resultados deterministas.
- Demanda originada en destino: llegada inmediata al activar oleada.
- Corridas repetidas sin mutar la definición de escenario de origen.

## 6. Nota de alcance

Este modelo es útil para **visualización y comparación educativa** de algoritmos, pero ignora anchura real de vías, flujos multidireccionales detallados, respuesta humana, interacción de grupos, rampas, accesibilidad real, variaciones horarias verificadas y validación de evacuación. **Nunca trasladar conclusiones numéricas a planificación operativa.**
