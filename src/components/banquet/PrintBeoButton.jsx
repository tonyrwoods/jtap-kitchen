import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import BanquetBeoSheet from "./BanquetBeoSheet";

// Opens the browser's print dialog with just the Banquet Event Order document.
// The sheet is portalled to <body> and shown only in print (see index.css), so
// the rest of the app never appears on paper.
export default function PrintBeoButton({ event }) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return;
    document.body.classList.add("beo-printing");

    const finish = () => {
      document.body.classList.remove("beo-printing");
      setPrinting(false);
    };

    window.addEventListener("afterprint", finish);
    const timer = window.setTimeout(() => window.print(), 60);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", finish);
      document.body.classList.remove("beo-printing");
    };
  }, [printing]);

  return (
    <>
      <button
        type="button"
        onClick={() => setPrinting(true)}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full border border-border bg-card font-body text-sm font-semibold hover:border-primary hover:text-primary transition-colors"
      >
        <Printer className="w-4 h-4" />
        Print BEO
      </button>

      {printing &&
        createPortal(
          <div className="beo-print-sheet">
            <BanquetBeoSheet event={event} />
          </div>,
          document.body
        )}
    </>
  );
}