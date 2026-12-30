/**
 * Scylla brand mark: the blue gradient "S" app icon (same artwork as the
 * installed-app/PWA icons and favicons), used for the in-app logo, the
 * login brand, and the animated page loader.
 */

export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <img
      src="/icons/icon-512.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`rounded-[22%] shadow-sm select-none ${className}`}
    />
  );
}

/** Full-page branded loader: logo pop-in + bob with an expanding ring and
 *  pulsing dots (animation in styles.css; static under reduced-motion). */
export function AppLoader({ label = "Loading your board" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="fixed inset-0 z-[100] grid place-items-center bg-[#f8fafd]">
      <div className="flex flex-col items-center gap-7">
        <div className="relative">
          <span aria-hidden="true" className="scylla-loader-ring absolute inset-0 rounded-[26px] border-2 border-[#1a73e8]/60" />
          <LogoMark className="scylla-loader-mark relative size-24 shadow-lg shadow-blue-600/25" />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold tracking-tight text-slate-700">Scylla</span>
          <span className="flex gap-1" aria-hidden="true">
            <span className="scylla-loader-dot size-1.5 rounded-full bg-[#1a73e8]" />
            <span className="scylla-loader-dot size-1.5 rounded-full bg-[#1a73e8]" style={{ animationDelay: "0.2s" }} />
            <span className="scylla-loader-dot size-1.5 rounded-full bg-[#1a73e8]" style={{ animationDelay: "0.4s" }} />
          </span>
        </div>
      </div>
    </div>
  );
}
