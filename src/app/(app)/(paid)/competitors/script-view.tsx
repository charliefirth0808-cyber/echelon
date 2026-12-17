import { CopyButton } from "./copy-button";

/** Turns the script's light markdown into plain text to copy and simple formatted lines to read. */
export function plainScript(md: string) {
  return md.replace(/\*\*/g, "").replace(/^# /gm, "");
}

function Line({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i} className="text-fg">{p}</strong> : p))}</>;
}

export function ScriptView({ body }: { body: string }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 rounded-xl bg-black/40 p-4 text-sm leading-relaxed text-[#d5d9df]">
        {body.split("\n").map((l, i) => {
          if (l.startsWith("# ")) return <h3 key={i} className="font-display text-base font-semibold text-fg">{l.slice(2)}</h3>;
          if (!l.trim()) return <div key={i} className="h-2" />;
          const indent = l.match(/^\s*/)?.[0].length ?? 0;
          return (
            <p key={i} style={{ paddingLeft: indent * 8 }}>
              <Line text={l.trim()} />
            </p>
          );
        })}
      </div>
      <div>
        <CopyButton text={plainScript(body)} />
      </div>
    </div>
  );
}
