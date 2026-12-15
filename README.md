# CandelariaLab 1.3

¿Elegir la ruta con menos tramos ayuda a que más grupos lleguen a destino? El laboratorio permite estudiar esa pregunta en una red de 198 nodos y 291 tramos del centro de Puno.

**Simulación académica con datos ficticios. No es una herramienta oficial de evacuación, seguridad pública ni gestión de emergencias.**

## Abrir la demostración

Extrae el ZIP y abre **Estudio.html** con Chrome, Edge o Firefox. Funciona sin conexión y sin instalar programas. Sus cinco condiciones y tres algoritmos se calculan previamente. Mueve la barra para ver las llegadas, las colas y las unidades en tránsito. Para cambiar parámetros o inventar otro recorrido, inicia la aplicación completa.

## Ejecutar la aplicación completa

En Windows, instala Python 3.12 o posterior si aún no lo tienes. Extrae el ZIP en una carpeta con permisos de escritura y haz doble clic en **Iniciar.bat**. El primer inicio crea un entorno virtual local y descarga las dependencias de Python. Los siguientes usan ese entorno. La interfaz ya está compilada y no requiere Node.js para ejecutarse.

El navegador abre [la aplicación local](http://127.0.0.1:8000/). Mantén abierta la consola y pulsa Ctrl+C para terminar. Si el puerto está ocupado, puedes usar el 8080 con este comando de PowerShell desde la carpeta del proyecto después del primer inicio.

~~~powershell
.\.venv\Scripts\python.exe scripts\serve.py --port 8080
~~~

En Linux o macOS puedes iniciar el mismo servidor desde la raíz.

~~~sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-app.txt
.venv/bin/python scripts/serve.py
~~~

Si no hay conexión, desmarca **Fondo OSM en línea**. El laboratorio conserva la red, los nombres de las calles y el contexto vectorial local. La opción en línea solicita teselas cartográficas a OpenStreetMap.

## Guion breve para la exposición

1. **Pregunta inicial.** Abre Estudio.html y elige «Sin cierres». Antes de mostrar las cifras, pide al público que elija entre 21 y 23 tramos. Explica que una arista puede ser una cuadra larga o una conexión muy corta.
2. **Comparación.** Cambia de BFS a Dijkstra. El costo de partida pasa de 1 150,07 a 1 070,41 segundos virtuales. Activa los nodos expandidos y elige A*. El plan se mantiene y las expansiones bajan de 197 a 151.
3. **Comprueba el efecto de un cierre.** En la aplicación completa abre «Ciudad de Puno», reinicia y pulsa «Comparar antes y después» en Análisis. Con Dijkstra se cierra el tramo central del jirón Puno y sus cruces. La ruta nueva tiene un tramo menos, pero cuesta 4,73 segundos virtuales más. La media de viaje aumenta 8,67 segundos. Llegan las 30 unidades. En pantalla los cambios se redondean a una cifra decimal.
4. **Separa ruta y demanda.** Vuelve a Estudio.html y elige «Doble demanda». La ruta inicial permanece igual. Con 60 unidades llegan 47 con Dijkstra o A* y 28 con BFS. Las demás continúan en tránsito o esperan su turno al terminar el período.
5. **Cierra con una limitación.** «Destino aislado» muestra cero llegadas por falta de camino. Con doble demanda sí hay camino. Un viaje inconcluso y un destino desconectado son casos distintos.

En la aplicación, «Explorar» recorre la búsqueda por pasos. «Exponer» amplía el mapa y Escape regresa al laboratorio. «Comparar» permite guardar una corrida y exportar resultados. El ensayo guiado sustituye la referencia con la corrida previa al cierre. Guarda tu experimento antes si quieres conservar otra referencia.

## Reproducir los cálculos

La unidad del modelo equivale a diez peatones ficticios. El experimento parte de Jr. Paula Vigil y termina en Jr. Alfonso Ugarte con Jr. Pineda Arce. Usa 180 estados de diez segundos, de 0 a 1 790 segundos virtuales. La semilla registrada es 42. El núcleo es determinista. La media de viaje se limita a quienes llegaron. El mapa de ocupación usa capacidades artificiales.

En Windows, desde la carpeta del proyecto y con el entorno ya creado, ejecuta los comandos siguientes.

~~~powershell
$env:PYTHONPATH = (Resolve-Path backend).Path
.\.venv\Scripts\python.exe scripts\verificar.py
.\.venv\Scripts\python.exe scripts\evaluate_puno.py
.\.venv\Scripts\python.exe scripts\estudio.py
Copy-Item frontend\public\experimento.html frontend\dist\experimento.html
Copy-Item frontend\public\experimento.html Estudio.html
~~~

En Linux o macOS usa export PYTHONPATH=backend y .venv/bin/python. La evaluación actualiza docs/evidence/puno-evaluation.json. Las series del archivo se ordenan por llegadas, espera, tránsito y falta de camino. Los tiempos de proceso y la fecha de exportación pueden variar. Si cambias las condiciones originales, revisa también los títulos y las explicaciones de scripts/estudio.html.in.

## Desarrollo y pruebas

El entorno de desarrollo incluye Node.js 22.12 o posterior, npm y las dependencias adicionales de Python. Para trabajar con el código fuente en Windows, abre PowerShell en la raíz después de crear el entorno.

~~~powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.lock.txt
.\.venv\Scripts\python.exe -m pip install --no-deps --no-build-isolation -e backend
.\.venv\Scripts\python.exe -m pytest -q backend\tests
Set-Location frontend
npm ci
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
Set-Location ..
.\.venv\Scripts\python.exe scripts\dev.py
~~~

Para desarrollo con recarga en vivo, deja libre el puerto 8000 y usa [la interfaz de Vite](http://127.0.0.1:5173/). La compilación de producción se sirve con scripts/serve.py. Para consultar la API abre [la documentación local](http://127.0.0.1:8000/docs).

## Documentación y procedencia

- [Artículo académico](docs/Articulo_CandelariaLab.pdf) y [análisis técnico](docs/Revision_1.3.md).
- [Resultados de Puno](docs/evidence/puno-evaluation.json) y [contraste con Floyd–Warshall](docs/evidence/verificacion.txt).
- [Procedencia de los datos](data/osm/README.md). Cartografía © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Se incluye la fuente reducida para reconstruir la red.
- Los documentos numerados del 01 al 08 describen la propuesta inicial. Para interpretar los resultados de esta entrega usa el artículo y la revisión 1.3.
