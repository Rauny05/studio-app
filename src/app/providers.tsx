"use client";

import { SessionProvider } from "next-auth/react";
import { useEffect } from "react";

function SplashScreen() {
  useEffect(() => {
    // The app is usable as soon as this runs, so don't hold the splash over it.
    const timer = setTimeout(() => document.getElementById("pwa-splash")?.classList.add("splash-hidden"), 150);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div id="pwa-splash" aria-hidden="true">
      <div className="splash-logo">
        <span>RM</span>
      </div>
      <div className="splash-name">RM Studio</div>
      <div className="splash-loader">
        <span /><span /><span />
      </div>
    </div>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <SplashScreen />
      {children}
    </SessionProvider>
  );
}
