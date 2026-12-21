"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { InvoiceEditor } from "@/components/invoice-editor";

/**
 * A new invoice (roadmap 4.7). Replaces the modal that used to open over the
 * invoices list.
 *
 * `?clientId=…&projectId=…` opens it with both already chosen, which is what
 * "Create invoice from this project" on a project page links to. Reading the
 * query string needs a Suspense boundary around the hook, so the page proper
 * is one component down.
 */
export default function NewInvoicePage() {
  return (
    <Suspense fallback={<EditorFallback />}>
      <NewInvoice />
    </Suspense>
  );
}

function NewInvoice() {
  const params = useSearchParams();
  return (
    <InvoiceEditor
      presetClientId={params.get("clientId") ?? ""}
      presetProjectId={params.get("projectId") ?? ""}
    />
  );
}

function EditorFallback() {
  return (
    <div className="flex h-64 items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-ink border-t-transparent" />
    </div>
  );
}
