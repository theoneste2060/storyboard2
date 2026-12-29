/** Account & security link + Log out, shown in the shell's Private workspace
 * card when signed in. Extracted to keep app-shell.tsx under the line cap. */
export function ShellAccountLinks({ userLabel }: { userLabel: string | null | undefined }) {
  if (!userLabel) return null;
  return (
    <>
      <a
        href="/dashboard?view=account"
        className="mt-2.5 block text-sm font-medium text-blue-700 hover:underline"
      >
        Account &amp; security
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
        className="mt-1.5 text-sm font-medium text-blue-700 hover:underline"
      >
        Log out ({userLabel})
      </button>
    </>
  );
}
