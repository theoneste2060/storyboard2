import { useState } from "react";
import { ChevronDown, Tag } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sidebar proper-tags section (SQLite mode): counts derived from the
 * loaded notes' tag lists by the dashboard. Renders nothing when empty.
 */
export function ShellTagsSection({
  tags,
  activeTag,
  onSelectTag,
}: {
  tags?: { name: string; count: number }[] | undefined;
  activeTag?: string | null | undefined;
  onSelectTag?: ((tag: string | null) => void) | undefined;
}) {
  const [open, setOpen] = useState(true);
  if (!tags || tags.length === 0) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-6 pb-1.5 pt-6 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-700"
      >
        <ChevronDown
          className={cn("size-3.5 shrink-0 transition-transform", !open && "-rotate-90")}
          aria-hidden="true"
        />
        Tags
      </button>
      {open && (
        <div className="space-y-0.5 px-3" aria-label="Tags">
          {tags.map(({ name, count }) => (
            <button
              key={name}
              type="button"
              onClick={() => onSelectTag?.(activeTag === name ? null : name)}
              className={cn(
                "flex w-full items-center gap-2 rounded-full px-3 py-2 text-sm transition-colors",
                activeTag === name
                  ? "bg-[#d3e3fd] font-medium text-slate-900"
                  : "text-slate-700 hover:bg-slate-100",
              )}
            >
              <Tag className="size-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-left">{name}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                {count}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
