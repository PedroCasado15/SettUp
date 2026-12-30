import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import WallpaperApp from "./WallpaperApp";

const params = new URLSearchParams(window.location.search);
const isWallpaperWindow = params.get("window") === "wallpaper";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isWallpaperWindow ? <WallpaperApp /> : <App />}
  </React.StrictMode>,
);
