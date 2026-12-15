import { useState } from "react";
import AcademicLab from "./AcademicLab";
import MapLab from "./MapLab";
export default function App() {
  const [mode, setMode] = useState<"city" | "graph">("city");
  return (
    <>
      <nav className="mode-nav" aria-label="Modo de laboratorio">
        <span className="lab-logo">
          <svg width="37" height="37" viewBox="0 0 44 44" aria-hidden="true">
            <path
              fill="#5ee1bc"
              d="M16 1h12v6h8v8h6v13h-6v8h-8v6H16v-6H8v-8H2V15h6V7h8z"
            />
            <path fill="#0a202c" d="M22 7 37 22 22 37 7 22Z" />
            <path
              d="M14 26 21 18l8 6"
              fill="none"
              stroke="#efaf50"
              strokeWidth="2.6"
            />
            <circle cx="14" cy="26" r="2.6" fill="#fcce74" />
            <circle cx="21" cy="18" r="3" fill="#60dfbe" />
            <circle cx="29" cy="24" r="3" fill="#faf1dc" />
          </svg>
          <span>
            Candelaria<em>Lab</em>
          </span>
        </span>
        <span className="tagline">Simulador de rutas peatonales</span>
        <div>
          <button
            aria-pressed={mode === "city"}
            onClick={() => setMode("city")}
          >
            Ciudad de Puno
          </button>
          <button
            aria-pressed={mode === "graph"}
            onClick={() => setMode("graph")}
          >
            Grafos sintéticos
          </button>
        </div>
        <a
          className="story-link"
          href="/experimento.html"
          rel="noreferrer"
          target="_blank"
        >
          Ver el estudio <span aria-hidden="true">↗</span>
        </a>
      </nav>
      {mode === "city" ? <MapLab /> : <AcademicLab />}
    </>
  );
}
