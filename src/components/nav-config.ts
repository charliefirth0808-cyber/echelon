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
  Plus,
  Settings,
  ShoppingBag,
  TrendingUp,
  Users,
  type LucideIcon, Crown, Rocket, Sun, Gauge, PackageSearch, Target, Radar, Megaphone, Calculator, Truck, Lightbulb } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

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
      { href: "/scorecard", label: "Product Scorecard", icon: Gauge },
      { href: "/restock", label: "Restock & Cash", icon: PackageSearch },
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
      { href: "/orders", label: "Orders", icon: ShoppingBag },
      { href: "/fulfillment", label: "Late to Ship", icon: Truck },
      { href: "/products", label: "Products", icon: Package },
      { href: "/customers", label: "Customers", icon: Users },
      { href: "/inventory", label: "Inventory", icon: Boxes },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/finances", label: "Finances", icon: CircleDollarSign },
      { href: "/profit", label: "Profit Tracking", icon: TrendingUp },
      { href: "/reports", label: "Reports", icon: FileText },
    ],
  },
  {
    label: "Integrations",
    items: [
      { href: "/stores", label: "Connected Stores", icon: Link2 },
      { href: "/stores/add", label: "Add Store", icon: Plus },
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

export const ADMIN_NAV = {
  label: "Admin",
  items: [
    { href: "/admin/members", label: "Members & giveaways", icon: Gift },
    { href: "/admin/lessons", label: "Manage lessons", icon: Clapperboard },
    { href: "/admin/launch", label: "Launch", icon: Rocket },
  ],
};
