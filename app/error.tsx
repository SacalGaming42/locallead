"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { IS_DESKTOP } from "@/lib/desktop";

/** Shown when a page can't load, most often because the database is missing, out of date or locked. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">This page couldn&apos;t load</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Your data hasn&apos;t been changed.{" "}
        {IS_DESKTOP ? (
          <>
            If trying again doesn&apos;t help, close LocalLead and open it again. The details are in locallead.log: open
            the File menu and choose Open data folder.
          </>
        ) : (
          <>
            If trying again doesn&apos;t help, stop LocalLead, run{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">npm run setup</code> and start it again: setup
            repairs a missing or outdated database and keeps your leads. The terminal window shows the details.
          </>
        )}
      </p>
      <Button size="lg" onClick={retry}>
        Try again
      </Button>
    </main>
  );
}
