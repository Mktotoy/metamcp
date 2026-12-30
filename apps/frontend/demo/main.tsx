/** Entry of the public demo: the real app, over the stand-in backend. */
// First, so that the app finds the stand-in in place when it loads.
import "./install";
import "../src/main";

import { createRoot } from "react-dom/client";

import { useLocale } from "@/hooks/useLocale";

const REPOSITORY = "https://github.com/Mktotoy/metamcp";

function DemoNotice() {
  const french = useLocale() === "fr";
  return (
    <p className="fixed bottom-3 left-1/2 z-50 w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 rounded-full border bg-background px-4 py-1.5 text-center text-xs shadow-md">
      {french
        ? "Démo : données fictives, rien n'est enregistré."
        : "Demo: made-up data, nothing is saved."}{" "}
      <a className="underline" href={REPOSITORY}>
        {french ? "Code source" : "Source code"}
      </a>
    </p>
  );
}

const notice = document.body.appendChild(document.createElement("div"));
createRoot(notice).render(<DemoNotice />);
