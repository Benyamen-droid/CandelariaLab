# Extracto OpenStreetMap de Puno

Cartografía derivada de **© OpenStreetMap contributors**, bajo [ODbL 1.0](https://www.openstreetmap.org/copyright). Son datos cartográficos; no describen demanda, aforo, capacidad verificada ni rutas operativas.

- Fuente: [API oficial OSM, extracto por bbox](https://api.openstreetmap.org/api/0.6/map?bbox=-70.034,-15.845,-70.022,-15.835).
- Descarga: 2026-11-20 02:41:50 UTC, equivalente al 19 de noviembre de 2026 en Lima.
- Cobertura original: oeste −70,034; sur −15,845; este −70,022; norte −15,835.
- Cobertura del experimento recortado: oeste −70,032; sur −15,844; este −70,024; norte −15,837.
- Fuente local versionada: `puno-centro.source.json`, sin usuarios/UID de editores, historial de cambios ni datos de asistentes.
- SHA-256: `2a6fc66f392b03772ffc0cc6a981908c7996067566f1108edde2b0a1f7620381`.

`scripts/import_puno.py` convierte la fuente local sin Internet: filtra vías peatonales admisibles por etiquetas, recorta en vértices existentes, conserva intersecciones y geometrías intermedias, proyecta a EPSG:32719 y retiene el mayor componente débilmente conectado. Produce `data/geographic/puno_centro.json`, su esquema y `frontend/public/puno-context.json`. Los objetos conservan IDs OSM y nombres originales; si no hay nombre, se indica explícitamente.

El sentido vial de automóviles no se presume aplicable al peatón. Se respetan `oneway:foot` y restricciones peatonales explícitas. No se resuelven restricciones condicionales, relaciones complejas, barreras ni accesibilidad real. No hay validación de campo; cobertura incompleta.

Todas las aristas reciben supuestos uniformes de **12 unidades simultáneas** y **3 admisiones/tick**. No se infieren de anchura, categoría vial o geometría. Las oleadas también son ficticias. Los tests contrastan todos los nodos, geometrías y nombres con la fuente, y el informe registra diez nodos y diez aristas de muestra.

El `.osm` original queda ignorado en Git porque contiene metadatos de edición innecesarios; la fuente reducida incluida permite repetir la conversión. No se descargan ni almacenan teselas en este directorio. El fondo online, cuando el usuario lo habilita, sigue la [política de teselas OSM](https://operations.osmfoundation.org/policies/tiles/), usa atribución visible y el caché del navegador.
