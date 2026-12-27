import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Page not found · LocalLead" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-lg font-semibold">This page doesn&apos;t exist</h1>
      <p className="max-w-sm text-sm text-muted-foreground">The link may be old, or the address has a typo.</p>
      <Button asChild size="lg">
        <Link href="/">Go to Prospects</Link>
      </Button>
    </main>
  );
}
