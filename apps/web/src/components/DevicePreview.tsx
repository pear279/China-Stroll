import { useEffect, useState, type ReactNode } from "react"

// A real nested viewport keeps media queries, fixed sheets and vh units mobile-sized.
export function DevicePreview({ children }: { children: ReactNode }) {
  const [desktop, setDesktop] = useState(() => window.self === window.top && window.matchMedia("(min-width: 701px)").matches)
  const [loaded, setLoaded] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const query = window.matchMedia("(min-width: 701px)")
    const update = () => setDesktop(window.self === window.top && query.matches)
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  useEffect(() => {
    if (!desktop || loaded) return
    const timer = window.setTimeout(() => setSlow(true), 15000)
    return () => window.clearTimeout(timer)
  }, [desktop, loaded])
  if (!desktop) return children
  return (
    <main className="device-preview">
      <div className="device-phone">
        {!loaded && <div className="device-loading" role="status">
          {slow ? <>Taking longer than expected. <button onClick={() => window.location.reload()}>Try again</button></> : "Loading China Stroll…"}
        </div>}
        <iframe title="China Stroll mobile app" src={window.location.href} allow="geolocation; microphone; camera; clipboard-write" onLoad={() => setLoaded(true)} />
      </div>
    </main>
  )
}
