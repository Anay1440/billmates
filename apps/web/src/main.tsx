import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router";
import "@fontsource-variable/dm-sans";
import "./style.css";
import { ThemeProvider } from "./context/ThemeContext";
import { LandingPage } from "./pages/LandingPage";
import { initPwaInstallListener } from "./common/usePwaInstall";
import { startUpdates } from "./pwa/updates";

initPwaInstallListener();
if (import.meta.env.PROD) startUpdates();

const AuthenticatedApp = lazy(() => import("./AuthenticatedApp"));

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bm-bg)] text-sm text-[var(--bm-text-muted)]">
      Loading BillMates…
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/*" element={<AuthenticatedApp />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);
