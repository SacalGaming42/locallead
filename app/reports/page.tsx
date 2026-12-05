import { Suspense } from "react";
import { connection } from "next/server";
import { ReportsBoard } from "@/components/reports/reports-board";
import { reportData } from "@/lib/reports";

export const metadata = { title: "Reports · LocalLead" };

function requestTimestamp() {
  return Date.now();
}

async function ReportsData() {
  await connection(); // read the DB at request time
  const data = await reportData();
  return <ReportsBoard data={data} now={requestTimestamp()} />;
}

function ReportsSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-11 border-b border-border" />
      <div className="space-y-3 p-4">
        <div className="flex gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-16 w-28 animate-pulse rounded-md bg-muted" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-md bg-muted" />
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<ReportsSkeleton />}>
      <ReportsData />
    </Suspense>
  );
}
