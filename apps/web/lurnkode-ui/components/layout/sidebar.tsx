"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Folder, BookOpen, BarChart3, Tags, ShieldAlert, FolderGit2, X } from "lucide-react";
import { cn } from "cn";
import { useAuth } from "@/lib/auth-context";

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { name: "Course", href: "/course/catalog", icon: Folder },
  { name: "Learn", href: "/learn", icon: BookOpen },
  // Temporarily commented out Progress nav item
  // { name: "Progress", href: "/progress", icon: BarChart2 },
];

const adminNavItems: NavItem[] = [
  { name: "Admin Stats", href: "/admin", icon: BarChart3 },
  { name: "Categories", href: "/admin/categories", icon: Tags },
  { name: "Reports", href: "/admin/reports", icon: ShieldAlert },
  { name: "Instructor Studio", href: "/studio/courses", icon: FolderGit2 },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handleToggle = () => setMobileOpen((prev) => !prev);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("lurnkode:toggle-mobile-sidebar", handleToggle);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("lurnkode:toggle-mobile-sidebar", handleToggle);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, item: NavItem) => {
    setMobileOpen(false);
    if (item.name === "Learn") {
      e.preventDefault();

      if (!isAuthenticated) {
        router.push("/auth/login?redirect=/learn");
        return;
      }

      if (user?.role === "Instructor" || user?.role === "Admin") {
        router.push("/studio/courses");
        return;
      }

      // If already on /learn/[courseId]/[lessonId], no need to re-navigate
      if (pathname && pathname.startsWith("/learn/")) {
        return;
      }

      router.push("/learn");
    }
  };

  const renderNavLinks = () => (
    <nav className="flex flex-col gap-1.5" aria-label="Main Navigation">
      {user?.role !== "Admin" &&
        navItems.map((item) => {
          const Icon = item.icon;
          const isLearn = item.href === "/learn";
          const isCourse = item.href === "/course/catalog";

          let isActive = false;
          if (isLearn) {
            isActive = Boolean(pathname?.startsWith("/learn"));
          } else if (isCourse) {
            isActive = Boolean(
              pathname?.startsWith("/course") && !pathname?.startsWith("/learn")
            );
          } else {
            isActive = pathname === item.href;
          }

          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={(e) => handleNavClick(e, item)}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-3.5 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary font-semibold dark:bg-primary/20"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span>{item.name}</span>
            </Link>
          );
        })}
      {user?.role === "Admin" && (
        <div className="flex flex-col gap-1.5">
          <span className="px-3.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Admin
          </span>
          {adminNavItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/admin"
                ? pathname === "/admin"
                : Boolean(pathname?.startsWith(item.href));

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3.5 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary font-semibold dark:bg-primary/20"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </div>
      )}
    </nav>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden md:block w-56 shrink-0 border-r border-border bg-card/50 p-4 min-h-[calc(100vh-4rem)]">
        {renderNavLinks()}
      </aside>

      {/* Mobile slide-over navigation drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Mobile Navigation">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-64 max-w-[80vw] flex-col border-r border-border bg-card p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <span className="text-sm font-semibold text-foreground">Navigation</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
            {renderNavLinks()}
          </aside>
        </div>
      )}
    </>
  );
}
