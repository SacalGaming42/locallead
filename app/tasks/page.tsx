import { Suspense } from "react";
import { connection } from "next/server";
import { TasksBoard } from "@/components/tasks/tasks-board";
import { recentCallTimes } from "@/lib/reports";
import { listTasks } from "@/lib/tasks";

export const metadata = { title: "Tasks · LocalLead" };

function requestTimestamp() {
  return Date.now();
}

async function TasksData() {
  await connection(); // read the DB at request time
  const now = requestTimestamp();
  const [tasks, callTimes] = await Promise.all([listTasks(now), recentCallTimes(now)]);
  return <TasksBoard initialTasks={tasks} now={now} callTimes={callTimes} />;
}

function TasksSkeleton() {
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

export default function TasksPage() {
  return (
    <Suspense fallback={<TasksSkeleton />}>
      <TasksData />
    </Suspense>
  );
}
