# 06 · Plan de implementación completo para Codex (un lote)

Codex debe ejecutar este plan **de principio a fin en una única intervención**, sin microaprobaciones, salvo una limitación material. Cada fase produce código y evidencia verificable, no solo texto.

## Fase 0. Auditoría y preparación

- Inspeccionar si existe repositorio y dependencias antes de crear estructura.
- Registrar qué puede reutilizarse y qué será nuevo; si no existe base, crear la estructura propuesta.
- Revisar escenarios sintéticos, esquema JSON y normas de seguridad.
- Instalar dependencias de forma reproducible; crear scripts para `dev`, `test`, `lint`, `build`.
- **Salida:** inventario corto y estructura clara.

## Fase 1. Núcleo de grafo y rutas

- Modelos de dominio tipados, validadores, serialización y grafo dirigido con adyacencias.
- Cola FIFO, heap mínimo y rutas BFS, Dijkstra y A* propias.
- Cálculo de pesos desde snapshot con costos no negativos; cierre de aristas.
- Traza de búsqueda estructurada y desempate estable.
- Tests de correctitud, casos límite y propiedades.
- **Aceptación:** Dijkstra/A* mismo costo; BFS mínimo # saltos; sin rutas por bloqueos; fixtures validan.

## Fase 2. Motor discreto de colas y flujo

- Tick fijo sin espera real; unidades y estados; calendario de oleadas.
- Espera en colas FIFO por arista, throughput y capacidad ocupacional.
- Movimiento con duración asignada al ingresar; liberación y finalización; reenrutamiento controlado.
- Exportación de snapshots y métricas; seed y orden de procesos deterministas.
- **Aceptación:** conservación de unidades en todos los ticks; ocupación <= capacidad; misma entrada produce misma traza.

## Fase 3. API, escenarios y validación

- Endpoints definidos en `docs/03`.
- Carga del catálogo de cinco escenarios, validación fuerte y errores claros.
- Ejecución de rutas sobre snapshot único; corridas de simulación independientes.
- Límites de recursos; comprobación de API desde tests.
- **Aceptación:** contrato estable y pruebas de endpoints 2xx/4xx.

## Fase 4. Interfaz web

- Diseño claro en español con panel de escenarios, mapa SVG, leyenda, editor de bloqueos, selector origen-destino.
- Comparación lado a lado BFS/Dijkstra/A* y pasos de búsqueda.
- Simulador temporal (play/pause/step/reset), visualización de unidades y métricas.
- Exportación de JSON/CSV; responsive, teclado, mensajes de error y advertencia permanente.
- **Aceptación:** usuario recorre un escenario sin consola; todos los controles funcionan; frontend build pasa.

## Fase 5. Evaluación e informe

- Pruebas sobre 5 fixtures + grafos pequeños de referencia + casos generados con semilla fija.
- Benchmark rutas para tamaños 12, 50, 100 y 300 nodos (datos sintéticos válidos); 30 repeticiones, calentamiento y mediana/p95, con equipo/versión reportados.
- Comparación de escenarios normal, congestión, bloqueo, no alcanzable y demanda intensa.
- Construir una tabla de resultados reproducibles; explicar qué indica cada métrica.
- Documentar comandos y límites; lista de tareas diferidas sin dejar pendientes P0.
- **Aceptación:** `pytest`, `vitest`, `lint`, `build` verificables y reporte final técnico.

## Orden de entrega al usuario

1. Estado de implementación y alcance realmente cubierto.
2. Evidencia de resultados de pruebas y casos.
3. Comandos precisos de arranque Windows/PowerShell y Unix.
4. Cómo reproducir la demostración principal.
5. Advertencias y trabajo futuro.

## Reglas de control de cambios

- Respetar el marco académico y los datos ficticios.
- Si es necesario cambiar un detalle técnico, justificarlo en `docs/DECISIONES_TECNICAS.md`.
- No agregar features atractivas pero fuera de alcance a costa de P0.
- No desplegar ni ejecutar `git commit`/`git push` sin autorización.
