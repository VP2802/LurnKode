import Link from "next/link";
import { BarChart3, Tags, ShieldAlert } from "lucide-react";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Admin Portal
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage categories, moderation reports, and system learning stats.
          </p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Admin Navigation">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <BarChart3 className="size-4" />
            <span>Learning Stats</span>
          </Link>
          <Link
            href="/admin/categories"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Tags className="size-4" />
            <span>Categories</span>
          </Link>
          <Link
            href="/admin/reports"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ShieldAlert className="size-4" />
            <span>Moderation Reports</span>
          </Link>
        </nav>
      </div>
      {children}
    </div>
  );
}
