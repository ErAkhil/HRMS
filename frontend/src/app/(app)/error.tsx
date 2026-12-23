"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";

export default function AppError({ reset }: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  const router = useRouter();

  // reset() alone shows the same failed server output again, so the page is fetched anew as well.
  function retry() {
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <div className="page-container">
      <div role="alert" className="card-p mx-auto max-w-md py-10 text-center">
        <h1 className="page-title">Something went wrong</h1>
        <p className="mt-2 text-muted">This page could not be loaded. Please try again.</p>
        <button type="button" onClick={retry} className="btn-primary mt-5">Try again</button>
      </div>
    </div>
  );
}
