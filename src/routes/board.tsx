import { useEffect } from "react";
import markup from "@/lib/storyboard-markup.html?raw";
import { createFileRoute } from "@tanstack/react-router";
import { AppDock } from "@/components/layout/app-shell";
import { QuickCapture } from "@/components/layout/quick-capture";
export const Route = createFileRoute("/board")({
  head: () => ({ meta: [
    { title: "Scylla" },
    { name: "description", content: "Your private sticky board for notes, images, drawings and voice recordings." },
    { property: "og:title", content: "Scylla" },
    { property: "og:description", content: "Capture your ideas on a private sticky board." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Board,
});
function Board() {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = '/storyboard.js';
    script.type = 'module';
    document.body.appendChild(script);
    return () => script.remove();
  }, []);
  return (
    <>
      <div className="board-page" dangerouslySetInnerHTML={{ __html: markup }} />
      {/* Same floating quick switcher as the dashboard, raised above the board bottom bar. */}
      <AppDock active="board" raised showOnMobile />
      <QuickCapture
        onSubmit={(text, date) => {
          window.dispatchEvent(new CustomEvent("scylla:quick-add", { detail: { text, date } }));
          return true;
        }}
      />
    </>
  );
}
