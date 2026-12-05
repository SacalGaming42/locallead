import { Suspense } from "react";
import { connection } from "next/server";
import { DealsBoard } from "@/components/deals/deals-board";
import { listDeals } from "@/lib/deals";

export const metadata = { title: "Deals · LocalLead" };

function requestTimestamp() {
  return Date.now();
}

async function DealsData() {
  await connection(); // read the DB at request time
  const deals = await listDeals();
  return <DealsBoard initial={deals} now={requestTimestamp()} />;
}

function DealsSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-11 border-b border-border" />
      <div className="flex gap-3 p-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-96 w-72 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
    </div>
  );
}

export default function DealsPage() {
  return (
    <Suspense fallback={<DealsSkeleton />}>
      <DealsData />
    </Suspense>
  );
}
