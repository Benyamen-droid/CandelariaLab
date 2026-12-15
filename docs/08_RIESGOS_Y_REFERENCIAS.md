# 08 · Riesgos, límites y referencias

## Riesgos ordenados por gravedad

| Riesgo | Severidad | Mitigación |
|---|---|---|
| Confundir rutas simuladas con evacuación real segura | Crítica | Aviso visible, etiquetas de ficción, sin nombre «ruta segura», no usar en emergencias reales |
| Inventar o atribuir a Puno capacidades y flujos sin medir | Alta | Versionar fixtures como synthetic; procedencia, fecha y supuestos visibles |
| Algoritmos incorrectos por heurística no admisible | Alta | Validar CRS métrico, longitudes y velocidad máxima; A* con `h=0` si falla condición |
| Simulación pierde/duplica unidades en colas y cierres | Alta | Invariantes y tests de conservación cada tick |
| Ampliación descontrolada hacia IA y multitudes realistas | Alta | Congelar V1 según documentos; mejoras a backlog |
| Comparación injusta de algoritmos con estados distintos | Media | Snapshot idéntico para rutas; seeds y oleadas documentadas para simulaciones |
| Uso inadecuado de teselas OSM o sin atribución | Media | Leer política de tiles, atribuir y preferir modo SVG sin red en V1 |
| Dependencias excesivas para un curso de algoritmos | Media | Core propio, stack mínimo y documentación de instalación |
| Datos personales o vigilancia de asistentes | Media | No captar ni almacenar identificadores de participantes |

## Distinción entre fuente y propuesta

**Proviene del documento académico del usuario:** cartera de temas para Puno, descripción de congestión (5), recomendación de rutas (7), afluencia en eventos masivos (16), criterios de calidad de datasets.

**Son decisiones nuevas de CandelariaLab:** simulación de grupos, BFS/Dijkstra/A*, funciones de costo, 10 s por tick, grilla sintética, cinco fixtures, arquitectura web, modelos de capacidad y demanda. Estas decisiones **no están avaladas ni calibradas** por el documento original.

## Fuentes para citar en la memoria del proyecto

1. Zanabria Gálvez, A. H. (2026-09-17). _Temas de investigación aplicados a la realidad de Puno_ (archivo PDF proporcionado por el usuario). Sección 2: temas 5, 7, 16; sección 5: calidad de los datasets.
2. OSMnx. _Getting Started_. https://osmnx.readthedocs.io/en/stable/getting-started.html — uso previsto para red geográfica en ampliación.
3. Leaflet. _Quick Start Guide_. https://leafletjs.com/examples/quick-start/ — representación cartográfica eventual.
4. OpenStreetMap Foundation. _Tile Usage Policy_. https://operations.osmfoundation.org/policies/tiles/ — uso de mosaicos y atribución.
5. Ministerio de Cultura del Perú (09-02-2026). _Ministerio de Cultura participó en actividades oficiales por la Festividad de la Virgen María de la Candelaria en Puno_. https://www.gob.pe/institucion/cultura/noticias/1350741-ministerio-de-cultura-participo-en-actividades-oficiales-por-la-festividad-de-la-virgen-maria-de-la-candelaria-en-puno — contexto del evento, no datos de aforo.

Para el informe académico, agregar bibliografía formal de BFS, Dijkstra, A*, colas y grafos procedente del material de clase o textos especializados; las referencias arriba **no prueban** la validez empírica de la simulación de peatones.

## Salvaguarda pública

Texto recomendado en UI y exportaciones:

> **CandelariaLab — simulación académica.** Los datos de demanda, ocupación, tiempos y capacidades son ficticios. Las rutas mostradas sirven exclusivamente para comparar algoritmos y **no deben utilizarse para evacuaciones ni decisiones operativas de seguridad**.
