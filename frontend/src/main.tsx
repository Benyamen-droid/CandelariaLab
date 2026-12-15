import React from "react";
import { createRoot } from "react-dom/client";
import App from "./views/App";
import "./styles/style.css";
import "./styles/puno.css";
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
