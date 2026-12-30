import {
  BarChart3,
  Boxes,
  CircleDollarSign,
  CircleHelp,
  CreditCard,
  FileText,
  Gift,
  Clapperboard,
  GraduationCap,
  LayoutDashboard,
  Link2,
  Package,
  Settings,
  ShoppingBag,
  Users,
  type LucideIcon, Crown, Rocket, Sun, Target, Radar, Megaphone, Calculator, Lightbulb } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other addresses that belong to this item (its tabs), so it stays highlighted on them. */
  also?: string[];
}

// Pages that are one sidebar item with tabs. The first tab is where the sidebar link goes.
export const PAGE_TABS = {
  orders: [
    { href: "/orders", label: "All orders" },
    { href: "/fulfillment", label: "Late to ship" },
  ],
  products: [
    { href: "/products", label: "All products" },
    { href: "/scorecard", label: "Scorecard" },
  ],
  stock: [
    { href: "/restock", label: "Reorder & cash" },
    { href: "/inventory", label: "All stock" },
  ],
  profit: [
    { href: "/finances", label: "Summary & expenses" },
    { href: "/profit", label: "By store & product" },
  ],
};
const tabbed = (set: keyof typeof PAGE_TABS) => ({ href: PAGE_TABS[set][0].href, also: PAGE_TABS[set].slice(1).map((t) => t.href) });

export const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/course", label: "Course", icon: GraduationCap },
      { href: "/circle", label: "Inner Circle", icon: Crown },
    ],
  },
  {
    label: "Insights",
    items: [
      { href: "/brief", label: "Daily Brief", icon: Sun },
      { href: "/goals", label: "Goals & Wins", icon: Target },
      { href: "/research", label: "Product Research", icon: Lightbulb },
    ],
  },
  {
    // Everything about ads in one place: your own ads, what a sale can afford, and what competitors run.
    label: "Ads",
    items: [
      // Not "/ads": ad blockers block addresses that look like that.
      { href: "/keep-or-kill", label: "Ad Tracker", icon: Megaphone },
      { href: "/calculator", label: "Profit Calculator", icon: Calculator },
      { href: "/competitors", label: "Competitor Watch", icon: Radar },
    ],
  },
  {
    label: "Management",
    items: [
      { ...tabbed("orders"), label: "Orders", icon: ShoppingBag },
      { ...tabbed("products"), label: "Products", icon: Package },
      { ...tabbed("stock"), label: "Stock", icon: Boxes },
      { href: "/customers", label: "Customers", icon: Users },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
      { ...tabbed("profit"), label: "Profit", icon: CircleDollarSign },
      { href: "/reports", label: "Reports", icon: FileText },
    ],
  },
  {
    label: "Integrations",
    items: [
      { href: "/stores", label: "Stores", icon: Link2 },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/subscription", label: "Membership", icon: CreditCard },
      { href: "/help", label: "Help & Support", icon: CircleHelp },
    ],
  },
];

export const ADMIN_NAV: { label: string; items: NavItem[] } = {
  label: "Admin",
  items: [
    { href: "/admin/members", label: "Members & giveaways", icon: Gift },
    { href: "/admin/lessons", label: "Manage lessons", icon: Clapperboard },
    { href: "/admin/launch", label: "Launch", icon: Rocket },
  ],
};
