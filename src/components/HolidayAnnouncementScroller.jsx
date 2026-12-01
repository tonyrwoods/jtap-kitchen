// Scrolling announcement strip.
// Shows the standing weekly closure notice: Tue & Wed are reserved for Event Center hosting.
// The track holds two identical halves so the -50% translate loops seamlessly.

const MESSAGE = "JTAP Kitchen now closed on Tuesdays and Wednesdays for event hosting";

export default function HolidayAnnouncementScroller() {
  return (
    <div className="bg-primary text-primary-foreground overflow-hidden">
      <div className="flex w-max animate-marquee" aria-label={MESSAGE}>
        {[0, 1].map((half) => (
          <div key={half} className="flex shrink-0 items-center" aria-hidden={half === 1}>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="flex items-center gap-3 px-6 py-2.5 font-body text-xs sm:text-sm font-semibold uppercase tracking-[0.16em] whitespace-nowrap"
              >
                <span>{MESSAGE}</span>
                <span className="opacity-50">•</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}