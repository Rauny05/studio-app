"use client";

import { signOut, useSession } from "next-auth/react";
import Link from "next/link";

export default function UnauthorizedPage() {
  const { data: session } = useSession();

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">RM</div>
        <h1 className="auth-title">No access</h1>
        <p className="auth-subtitle">
          {session?.user?.email
            ? `${session.user.email} doesn't have permission to view this page.`
            : "You don't have permission to view this page."}
        </p>
        <div className="auth-actions">
          <Link href="/dashboard" className="ui-btn">
            Back to Today
          </Link>
          <button
            type="button"
            className="ui-btn ui-btn-quiet"
            onClick={() => signOut({ callbackUrl: "/auth/signin" })}
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
