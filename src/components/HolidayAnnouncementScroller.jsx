// Scrolling announcement strip.
// Announces a holiday closure while one is active; otherwise shows the standing
// weekly closure notice: Tue & Wed are reserved for Event Center hosting.
// The track holds two identical halves so the -50% translate loops seamlessly.

import { getActiveHolidayClosure } from "@/lib/holidayClosures";

const STANDING_MESSAGE = "JTAP Kitchen now closed on Tuesdays and Wednesdays for event hosting";

export default function HolidayAnnouncementScroller() {
  const closure = getActiveHolidayClosure();
  const segments = closure ? [closure.headline, closure.detail] : [STANDING_MESSAGE];
  // Constant reading pace whatever the message length: ~0.8s per character.
  const durationSeconds = Math.max(30, Math.round(segments.join(" ").length * 0.8));

  return (
    <div className="bg-primary text-primary-foreground overflow-hidden">
      <div className="flex w-max animate-marquee" style={{ animationDuration: `${durationSeconds}s` }} aria-label={segments.join(" — ")}>
        {[0, 1].map((half) => (
          <div key={half} className="flex shrink-0 items-center" aria-hidden={half === 1}>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className="flex items-center gap-4 px-8 py-4 font-body text-sm sm:text-lg font-bold uppercase tracking-[0.14em] whitespace-nowrap"
              >
                {segments.map((text, idx) => (
                  <span key={idx} className="flex items-center gap-4">
                    <span>{text}</span>
                    <span className="opacity-50">•</span>
                  </span>
                ))}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}