import { Suspense } from "react";
import { connection } from "next/server";
import { CadencesBoard } from "@/components/cadences/cadences-board";
import { cadenceOverview } from "@/lib/cadences";

export const metadata = { title: "Cadences · LocalLead" };

function requestTimestamp() {
  return Date.now();
}

async function CadencesData() {
  await connection(); // read the DB at request time
  const cadences = await cadenceOverview();
  return <CadencesBoard initial={cadences} now={requestTimestamp()} />;
}

function CadencesSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-11 border-b border-border" />
      <div className="flex flex-1">
        <div className="w-72 border-r border-border bg-zinc-50/60 dark:bg-zinc-950/40" />
        <div className="flex-1 space-y-2 p-5">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-8 animate-pulse rounded bg-muted" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CadencesPage() {
  return (
    <Suspense fallback={<CadencesSkeleton />}>
      <CadencesData />
    </Suspense>
  );
}
