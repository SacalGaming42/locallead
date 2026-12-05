import { Suspense } from "react";
import { connection } from "next/server";
import { DataBoard } from "@/components/data/data-board";
import { dataSummary } from "@/lib/data-summary";

export const metadata = { title: "Data · LocalLead" };

async function DataPageData() {
  await connection(); // read the DB at request time
  return <DataBoard summary={await dataSummary()} />;
}

function DataSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-11 border-b border-border" />
      <div className="mx-auto w-full max-w-3xl space-y-3 p-6">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    </div>
  );
}

export default function DataPage() {
  return (
    <Suspense fallback={<DataSkeleton />}>
      <DataPageData />
    </Suspense>
  );
}
