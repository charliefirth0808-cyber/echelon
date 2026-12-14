export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-9 w-64 rounded-lg bg-white/6" />
      <div className="h-9 w-full max-w-[640px] rounded-full bg-white/4" />
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="glass h-[118px]" />
        ))}
      </div>
      <div className="flex flex-wrap gap-3.5">
        <div className="glass h-[380px] flex-[2_1_560px]" />
        <div className="glass h-[380px] flex-[1_1_320px]" />
      </div>
    </div>
  );
}
