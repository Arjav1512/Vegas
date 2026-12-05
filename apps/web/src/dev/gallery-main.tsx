// Dev-only entry for the Counter component gallery (/dev/gallery). Never bundled by `vite build`.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles/tokens.css";
import "../styles/base.css";
import "./gallery.css";
import { Gallery } from "./Gallery";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
);
