// Ad formats a member can tag a competitor ad with, and a ready-to-film 15-second script for each.
// Every script follows the Echelon video rules: one-sentence idea, a new visual every 3 seconds,
// and a last frame that matches the first so the ad loops.

export const AD_FORMATS = [
  { id: "ugc", label: "UGC / talking to camera", body: "A real person talks to the camera about the product." },
  { id: "demo", label: "Product demo", body: "The product in action, close up, no talking needed." },
  { id: "problem_solution", label: "Problem → solution", body: "Show the annoying problem, then the product fixing it." },
  { id: "before_after", label: "Before / after", body: "Side-by-side or a cut from before to after." },
  { id: "unboxing", label: "Unboxing", body: "Opening the package and first reaction." },
  { id: "testimonial", label: "Reviews / testimonial", body: "Real reviews or a customer story on screen." },
  { id: "comparison", label: "Us vs. them", body: "The product next to the usual alternative." },
  { id: "other", label: "Other", body: "Anything else." },
] as const;
export type AdFormat = (typeof AD_FORMATS)[number]["id"];
export const formatLabel = (f: string) => AD_FORMATS.find((x) => x.id === f)?.label ?? f;

interface Beat {
  t: string;
  shot: string;
  text: string;
  vo: string;
}

const BEATS: Record<AdFormat, (p: string) => { idea: string; beats: Beat[] }> = {
  ugc: (p) => ({
    idea: `A real person shows why ${p} changed their day in 15 seconds.`,
    beats: [
      { t: "0–3s", shot: "Face to camera, holding the product up close. Start mid-sentence, high energy.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "Cut to hands using the product. Quick zoom in.", text: "The problem it fixes", vo: `I was so tired of [the problem ${p} solves].` },
      { t: "6–9s", shot: "Wide shot: the product working in a real setting (car, kitchen, desk).", text: "The result", vo: "Now it just… works. Look at this." },
      { t: "9–12s", shot: "Back to face: genuine reaction, nodding.", text: "Your best benefit", vo: "Honestly the best [price] I've spent this year." },
      { t: "12–15s", shot: "Hold the product up exactly like the first frame.", text: "Shop now · link below", vo: "Link's below. Grab one before they sell out." },
    ],
  }),
  demo: (p) => ({
    idea: `${p} does its main job on screen, start to finish, with no words needed.`,
    beats: [
      { t: "0–3s", shot: "Extreme close-up of the product, already moving or in use.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "Step 1 of using it. Hands only, clean background.", text: "Step 1", vo: "Here's how it works." },
      { t: "6–9s", shot: "Step 2: the satisfying moment (click, pour, fold, glow).", text: "The satisfying part", vo: "Watch this part." },
      { t: "9–12s", shot: "The finished result, slow push-in.", text: "Your best benefit", vo: "Done. That's it." },
      { t: "12–15s", shot: "Return to the same close-up as the first frame.", text: "Shop now · link below", vo: "Get yours at the link." },
    ],
  }),
  problem_solution: (p) => ({
    idea: `The problem is everywhere until ${p} fixes it in one move.`,
    beats: [
      { t: "0–3s", shot: "Show the problem happening: messy, frustrating, relatable.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "A second, worse example of the same problem. Quick cut.", text: "Sound familiar?", vo: "We've all been here." },
      { t: "6–9s", shot: `${p} enters the frame. Snap zoom.`, text: `Meet ${p}`, vo: `So I tried ${p}.` },
      { t: "9–12s", shot: "Problem solved, same setting as the first shot.", text: "Your best benefit", vo: "Problem gone. In seconds." },
      { t: "12–15s", shot: "Rewind effect back to the opening problem shot (loops).", text: "Shop now · link below", vo: "Don't put up with it. Link below." },
    ],
  }),
  before_after: (p) => ({
    idea: `The same spot before and after ${p}, and the difference is obvious.`,
    beats: [
      { t: "0–3s", shot: "The 'before' shot, slightly dull lighting.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "Hand swipe or wipe transition starting.", text: "BEFORE", vo: "This was before." },
      { t: "6–9s", shot: "The 'after' shot, same angle, brighter lighting.", text: "AFTER", vo: `And this is with ${p}.` },
      { t: "9–12s", shot: "Split screen: before and after side by side.", text: "Your best benefit", vo: "Same spot. Huge difference." },
      { t: "12–15s", shot: "Wipe back to the 'before' shot so it loops.", text: "Shop now · link below", vo: "See it for yourself. Link below." },
    ],
  }),
  unboxing: (p) => ({
    idea: `Opening ${p} for the first time, and the reaction says it all.`,
    beats: [
      { t: "0–3s", shot: "Package on the table, hands about to open it.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "Tearing it open, product revealed. Close-up.", text: "First look", vo: "Okay, first look." },
      { t: "6–9s", shot: "Turning it in hand, showing details and quality.", text: "The detail people love", vo: "The quality is way better than I expected." },
      { t: "9–12s", shot: "First use: quick, satisfying.", text: "Your best benefit", vo: "And it actually works." },
      { t: "12–15s", shot: "Back to the closed package, same angle as the start.", text: "Shop now · link below", vo: "Get your own at the link." },
    ],
  }),
  testimonial: (p) => ({
    idea: `Real customers explain why they love ${p}, one review at a time.`,
    beats: [
      { t: "0–3s", shot: "Big 5-star review text pops on screen over the product.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "Review 2 slides in, the product in use behind it.", text: "★★★★★ review #2", vo: "People keep saying the same thing." },
      { t: "6–9s", shot: "Review 3 with a customer photo or clip.", text: "★★★★★ review #3", vo: "'I use it every single day.'" },
      { t: "9–12s", shot: "Count of happy customers or rating, with the product hero shot.", text: "Your best benefit", vo: "Here's why." },
      { t: "12–15s", shot: "Return to review 1 over the product, same as the start.", text: "Shop now · link below", vo: "Try it yourself. Link below." },
    ],
  }),
  comparison: (p) => ({
    idea: `${p} next to the usual option, and it wins on screen.`,
    beats: [
      { t: "0–3s", shot: "Both side by side, labeled 'Usual' and 'Ours'.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "The usual option failing at the job.", text: "The usual way", vo: "Here's what most people use." },
      { t: "6–9s", shot: `${p} doing the same job easily.`, text: `With ${p}`, vo: "And here's ours." },
      { t: "9–12s", shot: "Quick checklist: ✓ for yours, ✕ for theirs.", text: "Your best benefit", vo: "Not even close." },
      { t: "12–15s", shot: "Back to the side-by-side from the first frame.", text: "Shop now · link below", vo: "Make the switch. Link below." },
    ],
  }),
  other: (p) => ({
    idea: `In 15 seconds, show what ${p} does and why someone needs it today.`,
    beats: [
      { t: "0–3s", shot: "The most eye-catching shot of the product you have.", text: "HOOK", vo: "HOOK" },
      { t: "3–6s", shot: "Who it's for, in a real setting.", text: "Who it's for", vo: "If you [have this problem]…" },
      { t: "6–9s", shot: "The product doing its job.", text: "What it does", vo: `${p} fixes it.` },
      { t: "9–12s", shot: "The result or the best detail.", text: "Your best benefit", vo: "Here's the best part." },
      { t: "12–15s", shot: "Back to the opening shot.", text: "Shop now · link below", vo: "Link below." },
    ],
  }),
};

export function buildScript(opts: { format: string; product: string; priceCents: number | null; competitorHook?: string | null; competitorName?: string | null; daysRunning?: number | null }) {
  const fmt = (AD_FORMATS.find((f) => f.id === opts.format)?.id ?? "other") as AdFormat;
  const { idea, beats } = BEATS[fmt](opts.product);
  const hooks = [
    `Avoid these 3 mistakes if you want [the result ${opts.product} gives] this week.`,
    `I didn't believe ${opts.product} worked until I tried this.`,
    `Stop scrolling if you [have the problem ${opts.product} solves].`,
  ];
  const price = opts.priceCents ? ` for $${(opts.priceCents / 100).toFixed(2)}` : "";
  const lines = [
    `# ${formatLabel(fmt)} ad for ${opts.product}`,
    "",
    `**The whole ad in one sentence:** ${idea}`,
    "",
    opts.competitorName || opts.competitorHook
      ? `**Based on:** ${opts.competitorName ?? "a competitor"}'s ${formatLabel(fmt).toLowerCase()} ad${opts.daysRunning ? `, running for ${opts.daysRunning} days` : ""}.${opts.competitorHook ? ` Their hook: "${opts.competitorHook}". Copy the structure, never their words or video.` : ""}`
      : "",
    "",
    "**Pick a hook (on screen and spoken in the first second):**",
    ...hooks.map((h, i) => `${i + 1}. ${h}`),
    "",
    "**Shot list (15 seconds, a new shot every 3 seconds):**",
    ...beats.map((b) => `- **${b.t}** · ${b.shot}\n  - On screen: ${b.text === "HOOK" ? "your hook" : b.text}\n  - Voiceover: ${b.vo === "HOOK" ? "say your hook" : b.vo}`),
    "",
    `**Call to action:** Shop ${opts.product}${price} · link in bio / below.`,
    "",
    "**Checklist before you post:**",
    "- The last frame matches the first, so the ad loops",
    "- Filmed vertical (9:16), product visible in the first second",
    "- Captions on, since most people watch muted",
    "- No brand names, logos or footage from the competitor's ad",
  ];
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}
