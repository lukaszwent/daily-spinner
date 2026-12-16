export function BackgroundOrbs() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div
        className="absolute -top-36 -left-36 h-[520px] w-[520px] rounded-full opacity-55 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, #0A7AC4 0%, #123E78 52%, transparent 75%)',
        }}
      />
      <div
        className="absolute top-1/3 -right-40 h-[560px] w-[560px] rounded-full opacity-45 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, #123E78 0%, #0B2A4A 58%, transparent 78%)',
        }}
      />
      <div
        className="absolute -bottom-44 left-1/3 h-[480px] w-[480px] rounded-full opacity-40 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, #38BDF8 0%, #0B2A4A 60%, transparent 80%)',
        }}
      />
    </div>
  );
}
