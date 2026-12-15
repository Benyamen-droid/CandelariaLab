# Revisión técnica de CandelariaLab 1.3

Simulación académica con datos ficticios. No es una herramienta oficial de evacuación, seguridad pública ni gestión de emergencias.

## Hallazgos de mayor impacto

| Problema observado | Consecuencia | Tratamiento |
|---|---|---|
| Una carga fija podía ocupar los 12 lugares de un sentido mientras el buscador lo consideraba transitable. | La espera no se resolvía aunque hubiera una alternativa. | El grafo omite los sentidos agotados por carga permanente. Si el cupo se agota por grupos en movimiento, el motor permite esperar. |
| La evaluación original cerraba un segmento y el mapa bloqueaba además los cruces adyacentes. | El cierre de Jr. Puno producía costos de 1 074,06 y 1 075,14 s según la herramienta. | El ensayo y el mapa aplican la misma convención de ambos cruces excepto A y B. La comprobación independiente conserva ambos casos para hacer visible la diferencia. |
| Dos tramos del Óvalo Caracter compartían vía y extremos. | Sus geometrías de 94,88 m y 8,04 m podían tratarse como una sola calle. | La clave conserva el índice de segmento y agrupa únicamente los dos sentidos del mismo tramo. |
| Origen y destino coincidentes en un nodo cerrado. | El simulador podía computar una llegada que el buscador consideraba imposible. | Solo se registra la llegada si el nodo está habilitado. |
| Costo inicial y experiencia del grupo se leían juntos. | El tiempo de búsqueda, la marcha y la espera podían confundirse. | El panel separa costo, nodos expandidos, curva de llegadas y media de los viajes terminados. |

## Cambios y componentes conservados

El núcleo conserva la cola FIFO, el montículo mínimo, el grafo por adyacencias, las implementaciones de búsqueda, las trazas de exploración y el sistema de oleadas. Se mantienen FastAPI, React, Leaflet, los cinco grafos sintéticos, las capas de ocupación, la comparación de mapas y la exportación.

El panel Análisis incorpora barras seleccionables, una lectura de la diferencia de costo y un ensayo guiado que ejecuta la configuración inicial y la modificada. La aplicación conserva los resultados de referencia para compararlos. La tabla añade la media de quienes llegaron. En el mapa se puede elegir el sentido al editar la carga fija. En móvil hay accesos directos a configuración y resultados.

## Evidencia cuantitativa

- Contraste independiente de 39 666 pares ordenados. Los tres métodos coincidieron con Floyd–Warshall en alcanzabilidad. BFS coincidió en saltos y los otros dos en costo mínimo para cada par conectado. Hubo 11 pares sin camino en los grafos sintéticos.
- En Puno, el costo de BFS fue mayor en 28 058 de 39 006 consultas. Dijkstra acumuló 3 900 600 expansiones y A* acumuló 1 600 939. El ahorro del 58,96 % se refiere a expansiones y no permite deducir una aceleración de CPU del mismo porcentaje.
- Las 15 ejecuciones y sus 2 700 estados se incluyen en la evidencia. El artículo describe el par de nodos, el cierre con y sin acceso al destino, los supuestos y la lectura de los valores ausentes.

## Comprobaciones de la entrega

Se ejecutaron 82 pruebas de Python mediante pytest, todas satisfactorias. Dos advertencias corresponden a dependencias de prueba. Para la proyección se usó la instalación de pyproj del sistema mediante un adaptador local entre versiones de Python. También pasaron la verificación de tipos de TypeScript, ESLint y Prettier.

Se comprobó en un entorno DOM de prueba la comunicación de la interfaz empaquetada con la API local. Se validaron los 291 segmentos, el cambio de métrica, la comparación guiada, el deshacer, el destino aislado, el reinicio, la simulación con A* y la entrada a grafos sintéticos. Se contrastaron todos los estados de Estudio.html con los resultados JSON. La vista utiliza datos precalculados y permite estudiar cambios de algoritmo, escenario e instante.

Durante el diseño se inspeccionaron vistas de escritorio y móvil. La verificación de la copia final no incluyó una ejecución completa de Playwright ni Vitest. El entorno final carecía del ejecutable Chromium y de los binarios de Rollup para Linux. Se generó la distribución incluida con TypeScript y los módulos de producción de React, React DOM, Scheduler y Leaflet. El código fuente conserva el proyecto Vite para recompilar con npm ci y npm run build. La apertura automática de Iniciar.bat en Windows queda sin probar.

## Límites

Las capacidades son uniformes y la demanda es inventada. El experimento no representa el itinerario oficial de la festividad. El recorte geográfico no incorpora todas las aceras, pasos ni barreras de Puno. Los ensayos comprueban la coherencia del software. Para estimar comportamiento real serían necesarios conteos locales, mediciones de las calles y validación independiente.
