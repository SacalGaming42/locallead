import { Suspense } from "react";
import { connection } from "next/server";
import { prisma } from "@/lib/db";
import { Dashboard } from "@/components/dashboard/dashboard";
import { cadenceOptions } from "@/lib/cadences";
import { activeProvider } from "@/lib/scraper";
import { leadsByIds, queryLeads } from "@/lib/lead-query";
import { defaultView, listViews } from "@/lib/lists";
import { focusQueue } from "@/lib/tasks";
import { DEFAULT_VIEW } from "@/lib/views";

// Server Components render once per request (after connection()), so a single request
// timestamp is stable. Passing it down keeps "2d ago" labels identical on server and client.
function requestTimestamp() {
  return Date.now();
}

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

async function DashboardData({ searchParams }: { searchParams: SearchParams }) {
  await connection(); // read the DB at request time, not at build time
  // ?lead=<id> opens that lead's cockpit (links from Calls / Tasks); ?focus=1 works the due task queue
  const { lead, focus } = await searchParams;
  const now = requestTimestamp();
  const [saved, views, queue, cadences, activeLead] = await Promise.all([
    defaultView(),
    listViews(),
    focus === "1" ? focusQueue(now) : Promise.resolve(null),
    cadenceOptions(),
    typeof lead === "string" && lead.length <= 64 ? prisma.lead.findUnique({ where: { id: lead } }) : Promise.resolve(null),
  ]);
  const view = saved?.state ?? DEFAULT_VIEW;
  const focusIds = queue ? [...new Set(queue.map((t) => t.leadId))] : null;
  const [initialPage, focusLeads] = await Promise.all([
    queryLeads({ filters: view.filters, tab: view.tab, sort: view.sort, pageSize: view.pageSize, page: 0 }, now),
    focusIds ? leadsByIds(focusIds) : Promise.resolve(null),
  ]);
  return (
    <Dashboard
      key={queue ? `focus-${now}` : "table"} // a focus session starts fresh; the table keeps its filters
      initialPage={initialPage}
      initialView={view}
      initialViewId={saved?.id ?? null}
      views={views}
      now={now}
      provider={activeProvider()}
      initialActiveLead={activeLead}
      focus={queue ? queue.map((t) => ({ taskId: t.id, leadId: t.leadId })) : null}
      focusLeads={focusLeads}
      cadences={cadences}
    />
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-11 border-b border-border" />
      <div className="flex flex-1">
        <div className="hidden w-60 border-r xl:block border-border bg-zinc-50/60 dark:bg-zinc-950/40" />
        <div className="flex-1 space-y-2 p-4">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="h-7 animate-pulse rounded bg-muted" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardData searchParams={searchParams} />
    </Suspense>
  );
}
