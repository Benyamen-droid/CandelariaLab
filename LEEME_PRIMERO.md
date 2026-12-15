# CandelariaLab 1.3
## Abrir en Windows
Extrae toda la carpeta y abre Iniciar.bat con Python 3.12 o posterior instalado. Para ver la demostración precalculada, abre Estudio.html. Si el puerto 8000 está ocupado, después del primer inicio abre PowerShell en esta carpeta y ejecuta:

~~~powershell
.\.venv\Scripts\python.exe scripts\serve.py --port 8080
~~~

## Recorrer el código en VS Code
Abre esta carpeta completa. Para seguir una acción desde la pantalla hasta el algoritmo, lee los archivos en este orden.

| Paso | Ubicación | Qué encontrarás |
|---|---|---|
| 1 | frontend/src/main.tsx y views/ dentro de frontend/src/ | Entrada de React y pantallas del laboratorio |
| 2 | frontend/src/components/ y styles/ dentro de frontend/src/ | Mapa, controles, resultados y hojas de estilo |
| 3 | frontend/src/services/api.ts | Solicitudes de la interfaz al servidor |
| 4 | backend/candelarialab/api/app.py | Operaciones para comparar rutas y ejecutar simulaciones |
| 5 | backend/candelarialab/core/graph.py y structures.py | Grafo, cola FIFO y montículo mínimo |
| 6 | backend/candelarialab/core/routing.py y simulation.py | Búsqueda de rutas y avance de grupos en el tiempo |

Los tipos de la interfaz están en frontend/src/model/ y las funciones de cálculo y presentación en frontend/src/utils/. Edita la interfaz en frontend/src/. El servidor ejecuta la copia compilada en frontend/dist/. Consulta README.md para recompilar.

## Datos y comprobaciones
- data/geographic/ contiene la red del centro de Puno. data/scenarios/ contiene los escenarios.
- backend/tests/ contiene las pruebas del servidor. frontend/tests/ y frontend/e2e/ contienen las pruebas de interfaz.
- scripts/ contiene las herramientas de inicio y evaluación. docs/ contiene los informes y docs/evidence/ los resultados de los experimentos.
