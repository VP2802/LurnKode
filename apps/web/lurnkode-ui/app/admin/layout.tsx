import { Suspense } from "react";
import Link from "next/link";
import { BarChart3, Tags, ShieldAlert, FolderGit2 } from "lucide-react";
import { Header } from "@/components/layout/header";
import { Sidebar } from "@/components/layout/sidebar";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Suspense fallback={<div className="h-16 w-full border-b border-border bg-card/90" />}>
        <Header />
      </Suspense>
      <div className="flex flex-1 min-w-0">
        <Suspense fallback={<aside className="hidden md:block w-56 shrink-0 border-r border-border bg-card/50 p-4" />}>
          <Sidebar />
        </Suspense>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 md:p-8">
          <div className="mx-auto max-w-6xl">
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
                <Link
                  href="/studio/courses"
                  className="inline-flex items-center gap-2 rounded-md border border-purple-300 bg-purple-50 px-3 py-1.5 text-sm font-semibold text-purple-700 transition-colors hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-300"
                >
                  <FolderGit2 className="size-4" />
                  <span>Instructor Studio</span>
                </Link>
              </nav>
            </div>
            <Suspense
              fallback={
                <div className="py-12 text-center text-sm text-muted-foreground">
                  Loading admin portal...
                </div>
              }
            >
              {children}
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
