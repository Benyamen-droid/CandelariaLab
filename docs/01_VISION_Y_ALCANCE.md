# 01 · Visión, problema y alcance

## Identidad

- **Nombre corto:** CandelariaLab.
- **Título académico :** _Desarrollo de un simulador interactivo basado en grafos y algoritmos de búsqueda para analizar escenarios de congestión peatonal y rutas alternativas durante la Festividad de la Virgen de la Candelaria en Puno_.
- **Naturaleza:** proyecto aplicado del curso de Algoritmos y Estructuras de Datos.
- **Región:** Puno, Perú. Inspiración en el contexto de la Festividad de la Virgen de la Candelaria; no se presume validación del comportamiento real de participantes.
- **Usuario meta:** estudiantes, docente y evaluadores académicos; no autoridades operativas.

## Problema y oportunidad

En eventos de alta afluencia, bloqueos de tramos y decisiones de circulación alteran la conectividad de las redes urbanas. En clase es difícil visualizar y comparar el comportamiento real de las estructuras y algoritmos cuando las condiciones de un grafo cambian. Se necesita un laboratorio que represente esas condiciones de manera controlada y medible.

La formulación **no es** «crear un algoritmo que garantice evacuaciones seguras». La cuestión técnica que sí puede contestarse es cómo reaccionan los distintos algoritmos y un modelo simplificado de colas ante cambios de topología, costo y demanda.

## Pregunta de investigación

> ¿Cómo varían el costo de ruta, el esfuerzo computacional y el desempeño de una simulación peatonal simplificada al aplicar BFS, Dijkstra y A* ante distintos escenarios de restricciones y congestión en una red urbana inspirada en Puno?

## Objetivo general

Diseñar, implementar y evaluar un simulador web interactivo de redes peatonales con grafos dirigidos, algoritmos de búsqueda y procesamiento temporal de grupos, que permita comparar escenarios de circulación hipotéticos.

## Objetivos específicos

1. Modelar intersecciones y tramos mediante grafo ponderado y listas de adyacencia.
2. Implementar BFS, Dijkstra y A* sin delegar su lógica principal a librerías.
3. Añadir un editor de tramos y parámetros de demanda/capacidad.
4. Simular, a intervalos discretos, la progresión de unidades de flujo y sus esperas.
5. Visualizar las exploraciones de búsqueda y el estado de las rutas con controles de tiempo.
6. Medir correctitud, costo, nodos explorados, tiempo computacional, colas, arribo y tiempo virtual de traslado.
7. Formular experimentos reproducibles y documentar las fuentes/limitaciones de los datos.

## Alcance V1 — obligatorio

- Cinco escenarios sintéticos de muestra con nombres y parámetros diferenciados.
- Editor interactivo de cierres de aristas, congestión inicial y selección origen/destino.
- Comparación BFS/Dijkstra/A* y animación de exploración paso a paso.
- Modelo determinista discreto de unidades peatonales agregadas y colas FIFO por arista.
- Estado por tick (esperando, en tránsito, llegado, no alcanzable), pausa, paso y reinicio.
- Dashboard con métricas y exportación CSV/JSON con metadatos y advertencia.
- Validación de datos, pruebas automáticas y documentación de reproducibilidad.
- Interfaz en español, diseño adaptable a escritorio y móvil sin recortar funciones críticas.
- Un primer modo de visualización sobre plano cartesiano SVG (no requiere Internet).

## Ampliaciones V1.1/V2 — explícitamente fuera del MVP

- Importación optativa de una red peatonal real de Puno con OSMnx, conservando atribución y procedencia.
- Calibración con aforos observados o tiempos medidos.
- Comportamiento individual de peatones, choques, pánico, fuerzas sociales o simulación física.
- Predicciones, alarmas, monitoreo en tiempo real, sensores/cámaras, mapas de evacuación operativa.
- Ruteo multiobjetivo avanzado, aprendizaje automático, cuentas y despliegue público.

## Hipótesis académicas orientativas

- **H1 (correctitud):** Dijkstra y A* devuelven el mismo costo mínimo en grafos finitos con pesos no negativos y heurística admisible/consistente.
- **H2 (comparación):** BFS puede producir una ruta con igual o menor número de aristas, pero de mayor costo ponderado.
- **H3 (escenarios):** bloquear una arista o aumentar costos locales puede modificar las rutas halladas y las colas simuladas.

Estas hipótesis se prueban en casos controlados y no se extrapolan automáticamente a la población real de Puno.

## Definición de terminado

Ver `docs/06_IMPLEMENTACION_POR_FASES.md` y `docs/07_PRUEBAS_E_INVESTIGACION.md`: no dar por lista la V1 si el motor no es determinista, la ruta cruza bloqueos, faltan comparativas o el aviso académico no es visible.
