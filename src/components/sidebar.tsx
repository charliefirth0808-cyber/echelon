"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Logo } from "./logo";
import { ADMIN_NAV, NAV } from "./nav-config";

const KEY = "ec.sidebar.collapsed";

export function Sidebar({ userName, logout, isAdmin = false }: { userName: string; logout: () => Promise<void>; isAdmin?: boolean }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(KEY) === "1");
    } catch {}
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(KEY, c ? "0" : "1");
      } catch {}
      return !c;
    });
  };

  const isActive = (href: string, also: string[] = []) => [href, ...also].some((h) => pathname === h || pathname.startsWith(h + "/"));

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {(isAdmin ? [...NAV, ADMIN_NAV] : NAV).map((group) => (
        <div key={group.label} className="flex flex-col gap-0.5">
          {!collapsed && (
            <span className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">{group.label}</span>
          )}
          {group.items.map(({ href, label, icon: Icon, also }) => {
            const active = isActive(href, also);
            return (
              <Link
                key={href}
                href={href}
                title={collapsed ? label : undefined}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[38px] items-center gap-2.5 rounded-[10px] px-3 text-sm font-medium transition-colors ${
                  active ? "bg-brand/12 text-brand-soft" : "text-[#C9CED6] hover:bg-white/6"
                } ${collapsed ? "justify-center" : ""}`}
              >
                <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                {!collapsed && label}
                {collapsed && <span className="sr-only">{label}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const footer = (
    <div className={`glass mt-auto flex items-center gap-2.5 rounded-xl p-2.5 ${collapsed ? "flex-col" : ""}`}>
      <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-brand/18 text-[13px] font-semibold text-brand-soft">
        {userName.slice(0, 1).toUpperCase()}
      </span>
      {!collapsed && <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{userName}</span>}
      <form action={logout}>
        <button type="submit" className="rounded-lg p-2 text-muted hover:bg-white/6 hover:text-fg" aria-label="Log out">
          <LogOut size={16} aria-hidden="true" />
        </button>
      </form>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink/80 px-4 py-3 backdrop-blur md:hidden">
        <Logo />
        <button className="rounded-lg p-2 hover:bg-white/6" onClick={() => setMobileOpen(true)} aria-label="Open menu">
          <Menu size={20} aria-hidden="true" />
        </button>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} aria-label="Close menu" />
          <div className="absolute inset-y-0 left-0 flex w-[270px] flex-col gap-6 overflow-y-auto border-r border-line bg-ink p-4">
            <div className="flex items-center justify-between">
              <Logo />
              <button className="rounded-lg p-2 hover:bg-white/6" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {nav}
            {footer}
          </div>
        </div>
      )}

      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col gap-6 overflow-y-auto border-r border-line bg-white/[0.015] px-3.5 py-5 transition-[width] duration-200 md:flex ${
          collapsed ? "w-[76px]" : "w-[248px]"
        }`}
      >
        <div className={`flex items-center ${collapsed ? "flex-col gap-3" : "justify-between px-2"}`}>
          <Logo compact={collapsed} />
          <button
            onClick={toggle}
            className="rounded-lg p-1.5 text-faint hover:bg-white/6 hover:text-fg"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
          </button>
        </div>
        {nav}
        {footer}
      </aside>
    </>
  );
}
