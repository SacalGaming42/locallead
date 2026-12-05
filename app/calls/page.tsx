import { Suspense } from "react";
import { connection } from "next/server";
import { CallsLog } from "@/components/calls/calls-log";
import { recentCalls } from "@/lib/activity";

export const metadata = { title: "Calls · LocalLead" };

function requestTimestamp() {
  return Date.now();
}

async function CallsData() {
  await connection(); // read the DB at request time
  const calls = await recentCalls();
  return <CallsLog calls={calls} now={requestTimestamp()} />;
}

function CallsSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-11 border-b border-border" />
      <div className="space-y-2 p-4">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="h-7 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}

export default function CallsPage() {
  return (
    <Suspense fallback={<CallsSkeleton />}>
      <CallsData />
    </Suspense>
  );
}
