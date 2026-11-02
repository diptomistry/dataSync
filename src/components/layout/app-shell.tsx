"use client";

import {
  ClipboardList,
  FileDiff,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/simple";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import type { ProfileRow } from "@/types/database";
import { isNavLinkActive } from "@/components/layout/nav-active";
import { cn } from "@/lib/utils";

const userLinks = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/comparisons/new", label: "New Comparison", icon: FileDiff },
  { href: "/comparisons", label: "Comparison History", icon: ClipboardList },
  { href: "/mappings", label: "Mapping Library", icon: Library },
  { href: "/settings", label: "Account", icon: Settings },
];

const adminLinks = [
  { href: "/users", label: "User Management", icon: Users },
  { href: "/audit-logs", label: "Audit Logs", icon: ClipboardList },
];

export function AppShell({ profile, children }: { profile: ProfileRow; children: React.ReactNode }) {
  const pathname = usePathname();
  const links = profile.role === "admin" ? [...userLinks, ...adminLinks] : userLinks;
  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-width)] flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <Brand />
        <Nav links={links} pathname={pathname} />
      </aside>
      <div className="md:pl-[var(--sidebar-width)]">
        <header className="sticky top-0 z-20 flex h-[var(--topbar-height)] items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur">
          <div className="flex items-center gap-2">
            <MobileNav links={links} pathname={pathname} />
            <p className="text-sm text-muted-foreground">Data reconciliation</p>
          </div>
          <UserMenu profile={profile} />
        </header>
        <main className="px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="flex h-[var(--topbar-height)] items-center px-5">
      <Link href="/dashboard" className="text-lg font-semibold tracking-tight text-primary">
        DataSync
      </Link>
    </div>
  );
}

function Nav({
  links,
  pathname,
  onNavigate,
}: {
  links: Array<{ href: string; label: string; icon: React.ComponentType<{ className?: string }> }>;
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-2">
      {links.map((link) => {
        const active = isNavLinkActive(pathname, link.href, links.map((item) => item.href));
        const Icon = link.icon;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-sidebar-foreground hover:bg-muted",
            )}
          >
            <Icon className="h-4 w-4" />
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

function MobileNav({
  links,
  pathname,
}: {
  links: Array<{ href: string; label: string; icon: React.ComponentType<{ className?: string }> }>;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation">
          <Menu className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent>
        <Brand />
        <Nav links={links} pathname={pathname} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function UserMenu({ profile }: { profile: ProfileRow }) {
  const { theme, setTheme } = useTheme();
  const initials = (profile.full_name || profile.email).slice(0, 2).toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Toggle color theme"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      >
        <Sun className="h-4 w-4 dark:hidden" />
        <Moon className="hidden h-4 w-4 dark:block" />
      </Button>
      <div className="hidden text-right sm:block">
        <p className="text-sm font-medium">{profile.full_name || profile.email}</p>
        <p className="text-xs capitalize text-muted-foreground">{profile.role}</p>
      </div>
      <Avatar>
        <AvatarFallback>{initials}</AvatarFallback>
      </Avatar>
      <form action="/auth/signout" method="post">
        <Button variant="ghost" size="icon" type="submit" aria-label="Sign out">
          <LogOut className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
