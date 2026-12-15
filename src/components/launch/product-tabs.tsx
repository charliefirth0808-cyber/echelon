"use client";

import { useState } from "react";
import { Crown, GraduationCap, LayoutDashboard, Search, type LucideIcon } from "lucide-react";

const TABS: { id: string; icon: LucideIcon; title: string; body: string; video: string; poster: string; badge?: string }[] = [
  { id: "dashboard", icon: LayoutDashboard, title: "Echelon Dashboard", body: "Every store you run, with real profit, in one place.", video: "/home/product-dashboard.mp4", poster: "/home/product-dashboard.jpg" },
  { id: "course", icon: GraduationCap, title: "Echelon Course", body: "Step-by-step lessons from first idea to first sale.", video: "/home/product-course.mp4", poster: "/home/product-course.jpg" },
  { id: "circle", icon: Crown, title: "Inner Circle", body: "Weekly product picks, winning ads and live calls.", video: "/home/product-circle.mp4", poster: "/home/product-circle.jpg" },
  { id: "seo", icon: Search, title: "SEO Autopilot", body: "Get found on Google and AI tools, on autopilot.", video: "/home/product-seo.mp4", poster: "/home/product-seo.jpg", badge: "Later" },
];

export function ProductTabs() {
  const [active, setActive] = useState(TABS[0].id);
  const tab = TABS.find((t) => t.id === active)!;
  return (
    <div className="flex w-full flex-col gap-4">
      <div role="tablist" aria-label="What's coming" className="grid grid-cols-2 gap-3 text-left lg:grid-cols-4">
        {TABS.map(({ id, icon: Icon, title, body, badge }) => {
          const on = id === active;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              aria-controls="product-video"
              onClick={() => setActive(id)}
              className={`glass flex flex-col gap-2 p-4 text-left transition-colors sm:p-5 ${on ? "border-brand-bright/60 bg-brand/10 shadow-[0_0_30px_-10px] shadow-brand-bright/60" : "hover:bg-white/5"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <Icon size={20} className="text-brand-bright" aria-hidden="true" />
                {badge && <span className="rounded-full bg-white/8 px-2 py-0.5 text-[11px] font-semibold text-muted">{badge}</span>}
              </span>
              <b className="text-[15px]">{title}</b>
              <span className="hidden text-sm text-muted sm:block">{body}</span>
              <span className={`text-[13px] font-semibold ${on ? "text-brand-soft" : "text-faint"}`}>{on ? "▶ Playing below" : "▶ Watch the guide"}</span>
            </button>
          );
        })}
      </div>
      <video
        id="product-video"
        key={tab.id}
        src={tab.video}
        poster={tab.poster}
        controls
        playsInline
        preload="metadata"
        className="aspect-video w-full rounded-2xl border border-line bg-black"
      >
        Your browser can&apos;t play this video.
      </video>
    </div>
  );
}
