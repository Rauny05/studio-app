"use client";

import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { clearDeliverablesSnapshot } from "@/lib/deliverables-client";

function SignInContent() {
  const params = useSearchParams();
  const error = params.get("error");
  // Return to the page that sent us here; only same-origin paths, so this can't become an open redirect.
  const requested = params.get("callbackUrl") ?? "";
  const callbackUrl = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/home";

  // Detect Capacitor / Android WebView — skip Google OAuth entirely
  const [mode, setMode] = useState<"google" | "admin">("google");
  const [email, setEmail] = useState("");
  const [passcode, setPasscode] = useState("");
  const [loading, setLoading] = useState(false);
  const [passcodeError, setPasscodeError] = useState("");

  // Whoever signs in next must not see the last person's saved copy.
  useEffect(clearDeliverablesSnapshot, []);

  async function handlePasscodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setPasscodeError("");
    const result = await signIn("passcode", {
      email,
      passcode,
      callbackUrl,
      redirect: false,
    });
    setLoading(false);
    if (result?.error) {
      setPasscodeError("Invalid email or access code.");
    } else if (result?.url) {
      window.location.replace(result.url);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          RM
        </div>
        <h1 className="auth-title">Sign in to RM Studio</h1>
        <p className="auth-subtitle">Campaigns, deliverables and scripts for RM Media</p>

        {error && (
          <div className="ui-error" role="alert">
            {error === "AccessDenied"
              ? "Your account hasn't been granted access. Contact your admin."
              : "Something went wrong. Please try again."}
          </div>
        )}

        {mode === "google" && (
          <div className="auth-passcode-form">
            <button
              type="button"
              onClick={() => signIn("google", { callbackUrl })}
              className="ui-btn ui-btn-primary"
            >
              Continue with Google
            </button>
            <button
              type="button"
              onClick={() => setMode("admin")}
              className="ui-btn ui-btn-quiet"
            >
              Admin access code
            </button>
          </div>
        )}

        {mode === "admin" && (
          <form onSubmit={handlePasscodeSubmit} className="auth-passcode-form">
            <input
              type="email"
              placeholder="Admin email" aria-label="Admin email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="ui-input"
              autoComplete="email"
            />
            <input
              type="password"
              placeholder="Access code" aria-label="Access code"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              required
              className="ui-input"
              autoComplete="current-password"
            />
            {passcodeError && <div className="ui-error" role="alert">{passcodeError}</div>}
            <button type="submit" className="ui-btn ui-btn-primary" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
            </button>
            <button
              type="button"
              onClick={() => setMode("google")}
              className="ui-btn ui-btn-quiet"
            >
              Back
            </button>
          </form>
        )}

        <p className="auth-footer">Access is invite-only.</p>
      </div>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInContent />
    </Suspense>
  );
}
