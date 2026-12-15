# 02 · Requisitos funcionales, UX y accesibilidad

## Roles

- **Operador académico:** crea/cambia escenario, ejecuta simulación, compara resultados y exporta.
- **Observador:** consulta visualizaciones y explica resultados; sin cuentas ni permisos en V1.

## Requisitos funcionales (RF)

| ID | Requisito | Prioridad | Criterio verificable |
|---|---|---|---|
| RF-01 | Cargar escenarios JSON incluidos en el paquete | P0 | Los cinco abren sin error y muestran el número correcto de nodos/aristas |
| RF-02 | Mostrar grafo interactivo con origen/destino | P0 | Cada nodo seleccionable; aristas y estados distinguibles |
| RF-03 | Cerrar/reabrir segmentos | P0 | Rutas recalculadas nunca cruzan un segmento cerrado |
| RF-04 | Ajustar carga externa inicial por arista y demanda | P0 | Entradas válidas modifican el estado y se refleja el resultado |
| RF-05 | Ejecutar BFS/Dijkstra/A* | P0 | Resultado ruta, costo, saltos, nodos explorados y secuencia de visita |
| RF-06 | Comparar algoritmos en el mismo estado congelado | P0 | Tabla lado a lado con los mismos parámetros y diferenciación de objetivo |
| RF-07 | Inspeccionar búsqueda paso a paso | P0 | Controles inicio/pausa/paso/reinicio reproducen la traza de nodos/aristas |
| RF-08 | Simular unidades de flujo en ticks | P0 | Muestra espera, tránsito y llegada; conserva las unidades |
| RF-09 | Guardar/exportar resultados | P0 | Descarga local JSON y CSV con fecha, semilla y aviso académico |
| RF-10 | Reiniciar estado de escenario | P0 | Reestablece fixture y produce mismos valores deterministas |
| RF-11 | Mostrar indicadores por tick | P1 | Tabla y curvas de colas, llegadas y tiempos en escala ficticia |
| RF-12 | Editar/agregar nodos/aristas visualmente | P2 | Se propone diferir a V1.1; V1 edita propiedades, no topología |
| RF-13 | Importar mapa real de Puno | P2 | Diferido y sujeto a disponibilidad/validación de datos |

**P0**: imprescindible para aceptar V1; **P1**: recomendable si no compromete P0; **P2**: fuera del MVP.

## Pantallas / módulos de interfaz

### A. Panel de escenario

- Selector de los cinco escenarios.
- Selección de origen y destino en nodos.
- Selector de algoritmo para un resultado, y botón «Comparar los tres».
- Lista editable de tramos con cerrar/abrir y campo de carga inicial.
- Ajustes: semilla entera, duración en ticks, tick fijo de 10 s virtuales, demanda de unidades por origen.
- Botones: «Calcular ruta», «Ejecutar simulación», «Reiniciar».

### B. Plano interactivo SVG

- Nodos con identificador e información en tooltip/tabla asociada.
- Aristas normales (neutral), cerradas (rojo + trazo discontinuo), congestionadas (ámbar), ruta hallada (azul).
- Unidades en movimiento como fichas o partículas agregadas, nunca personas reales identificables.
- Leyenda y contraste suficientes para no depender solo de color.
- Indicador «DATOS SIMULADOS» visible.

### C. Barra temporal

- Reproducir, pausar, avanzar 1 tick, retroceder usando snapshots (si implementado) y reiniciar.
- Indicador `tick actual / total`, tiempo virtual en minutos; no confundir con fecha/hora real.
- Para traza de algoritmo, controles independientes de la simulación peatonal.

### D. Panel de resultados

- Tabla BFS / Dijkstra / A* con ruta, # aristas, costo, # expansiones, tiempo de cálculo.
- Gráficos o tabla de unidades esperando, en tránsito, llegadas y sin camino por tick.
- Indicador de escenario/semilla, notas metodológicas.
- Botones «Exportar JSON» / «Exportar CSV».

## Experiencia esperada (historia demostrable)

1. El usuario abre «Congestión norte» y selecciona los nodos S0 y S11.
2. Presiona «Comparar»; observa la diferencia entre ruta con menor número de aristas y menor costo.
3. Cierra un tramo del corredor y recalcula; las rutas cambian o se declaran no alcanzables.
4. Ejecuta la simulación por 120 ticks; observa acumulación, avance y resultados.
5. Cambia algoritmo y reinicia con **la misma semilla**; compara resultados sin mezclar escenarios.
6. Exporta el informe con aviso académico y parámetros reproducibles.

## Accesibilidad, errores y UX

- Navegación por teclado en controles y tabla alterna al mapa; evitar acciones exclusivamente de clic sobre líneas diminutas.
- Textos legibles, etiquetas, colores con contrastes y patrones/leyenda.
- Validar campos inline con explicación: ej. «La capacidad debe ser mayor que 0».
- Estados vacíos para sin ruta, fixture inválido, ejecución agotada y API sin responder.
- Desactivar acciones incompatibles durante una ejecución o reiniciar limpiamente.
- No anunciar «ruta segura», «evacuación certificada», «riesgo real» o tiempos de evacuación estimados de Puno.
- Adaptable: móvil presenta mapa arriba y controles/paneles en acordeón sin bloquear uso.

## No funcionales (RNF)

- Núcleo puro y reproducible; no depender de reloj o aleatoriedad global.
- V1 usable sin red una vez instaladas dependencias; escenario sintético sin tiles.
- 12–80 nodos objetivo de UI; límite API configurable para proteger recursos (por defecto 500 nodos/2000 aristas/1200 ticks/10000 unidades de flujo).
- Errores estructurados y sin trazas sensibles expuestas en producción.
- Pruebas automatizadas y formatos/lint limpios.
