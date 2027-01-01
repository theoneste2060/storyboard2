/** Profile link + Sign out, shown in the shell's Private workspace card when
 * signed in (avatar + display name when the profile has them). Extracted to
 * keep app-shell.tsx under the line cap. */
export function ShellAccountLinks({
  userLabel,
  avatarUrl,
}: {
  userLabel: string | null | undefined;
  avatarUrl?: string | null | undefined;
}) {
  if (!userLabel) return null;
  return (
    <>
      <div className="mt-2.5 flex items-center gap-2">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 text-xs font-semibold text-white"
          >
            {userLabel.charAt(0).toUpperCase()}
          </span>
        )}
        <span className="min-w-0 truncate text-sm font-medium text-slate-800">{userLabel}</span>
      </div>
      <a href="/dashboard?view=account" className="mt-1.5 block text-sm font-medium text-blue-700 hover:underline">
        Profile &amp; security
      </a>
      <button
        type="button"
        onClick={() => {
          void fetch("/api/auth/logout", { method: "POST", credentials: "include" })
            .catch(() => undefined)
            .finally(() => {
              window.location.href = "/login";
            });
        }}
        className="mt-1 block text-sm font-medium text-blue-700 hover:underline"
      >
        Sign out
      </button>
    </>
  );
}
