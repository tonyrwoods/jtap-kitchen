import { CalendarCheck, Users, ExternalLink } from "lucide-react";

const YELP_RESERVE_URL = "https://www.yelp.com/reservations/jtap-kitchen-memphis/?from_reserve_now=1";
const YELP_WAITLIST_URL = "https://www.yelp.com/waitlist/jtap-kitchen-memphis/?utm_source=jtap-kitchen-memphis&utm_medium=nw_restaurant_generic_flow";

/**
 * Secondary booking paths for guests who already use Yelp.
 * Kept as plain buttons (no embedded Yelp iframe) so the site's own
 * reservation flow stays the primary path.
 */
export default function YelpBookingLinks() {
  return (
    <section className="bg-card border border-border rounded-2xl p-6 md:p-8">
      <div className="flex flex-col md:flex-row md:items-center gap-6">
        <div className="flex-1">
          <h2 className="font-heading text-xl font-semibold text-foreground mb-1">Book through Yelp</h2>
          <p className="font-body text-sm text-muted-foreground">
            Already use Yelp? Reserve a table or join tonight's waitlist there.
          </p>
          <p className="font-body text-xs text-muted-foreground mt-2">
            Booking direct with us keeps your confirmation, reminders and deposit all in one place.{" "}
            <a href="/book" className="text-primary underline underline-offset-2 hover:text-primary/80">
              Reserve direct instead
            </a>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 md:shrink-0">
          <a
            href={YELP_RESERVE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <CalendarCheck className="w-4 h-4" /> Reserve on Yelp
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
          <a
            href={YELP_WAITLIST_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-3 border border-border rounded-full font-body text-sm font-semibold text-foreground hover:bg-muted transition-colors"
          >
            <Users className="w-4 h-4" /> Join the Yelp Waitlist
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
        </div>
      </div>
    </section>
  );
}