"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiUrl } from "@/lib/api/api-client";

function RestoreEmailContent() {
  const identifier = useSearchParams().get("identifier");
  const [status, setStatus] = useState<"ready" | "pending" | "success" | "error">("ready");
  const [message, setMessage] = useState("");

  async function restore() {
    if (!identifier || status === "pending") return;
    setStatus("pending");
    try {
      const response = await fetch(
        `${apiUrl("v1/auth/restore-email")}?identifier=${encodeURIComponent(identifier)}`,
        { method: "POST" }
      );
      if (!response.ok) {
        setMessage(`Could not restore your email address (HTTP ${response.status}). The link may be invalid or expired.`);
        setStatus("error");
        return;
      }
      setStatus("success");
    } catch {
      setMessage("Could not reach the server. Please try again.");
      setStatus("error");
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-primary-dark">
      <div className="w-full max-w-md rounded-lg bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold text-primary-dark">Restore email address</h1>
        {!identifier ? (
          <p role="alert" className="mt-4">This restore link is missing its identifier.</p>
        ) : status === "success" ? (
          <p role="status" className="mt-4">Your previous email address has been restored.</p>
        ) : (
          <>
            <p className="mt-4">Confirm that you want to restore your previous email address.</p>
            {message && <p role="alert" className="mt-4">{message}</p>}
            <button
              type="button"
              onClick={restore}
              disabled={status === "pending"}
              className="mt-6 rounded bg-primary-dark px-5 py-3 text-white disabled:opacity-50"
            >
              {status === "pending" ? "Restoring..." : "Restore email"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}

export default function RestoreEmailPage() {
  return <Suspense fallback={<p>Loading...</p>}><RestoreEmailContent /></Suspense>;
}
