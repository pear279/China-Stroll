import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router-dom"
import "maplibre-gl/dist/maplibre-gl.css"
import "./styles.css"
import { App } from "./App"
import { LocaleProvider } from "./lib/i18n"
import { DevicePreview } from "./components/DevicePreview"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DevicePreview><LocaleProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LocaleProvider></DevicePreview>
  </StrictMode>,
)
