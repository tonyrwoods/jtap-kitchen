import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { requireAuthOrRedirect } from "@/lib/requireAuth";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { CalendarDays, Clock, MapPin, Users, Ticket, CheckCircle2, PartyPopper, Mail, CalendarPlus, CalendarClock, Star } from "lucide-react";
import SmartImage from "@/components/SmartImage";
import ScorecardSummary from "@/components/scorecards/ScorecardSummary";
import { buildEventIcs, downloadIcs } from "@/lib/buildEventIcs";
import { formatPromoDateRange } from "@/lib/promoDates";

function formatDate(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function formatTime(time) {
  if (!time) return "";
  const [h, m] = time.split(":");
  const hour = parseInt(h);
  const ampm = hour >= 12 ? "PM" : "AM";
  const display = hour > 12 ? hour - 12 : (hour === 0 ? 12 : hour);
  return `${display}:${m} ${ampm}`;
}

function setMetaProperty(property, content) {
  if (!content) return;
  let el = document.querySelector(`meta[property="${property}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("property", property);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setMetaName(name, content) {
  if (!content) return;
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(url) {
  let el = document.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", url);
}

export default function EventAnnouncement() {
  const { slug, token } = useParams();
  const [promo, setPromo] = useState(null);
  const [invite, setInvite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // RSVP form state
  const [rsvpStatus, setRsvpStatus] = useState("");
  const [partySize, setPartySize] = useState(1);
  const [plusOnes, setPlusOnes] = useState("");
  const [dietary, setDietary] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [paying, setPaying] = useState(false);
  // undefined = still checking, null = signed out
  const [signedInUser, setSignedInUser] = useState(undefined);
  // A tall flyer is cropped to a strip by the hero, so it is shown in full below.
  const [isTallFlyer, setIsTallFlyer] = useState(false);
  // Back from a completed Stripe checkout: the payment notice can land a few
  // seconds after the guest does.
  const returnedFromCheckout = new URLSearchParams(window.location.search).get("paid") === "1";
  const [confirmTimedOut, setConfirmTimedOut] = useState(false);

  const startCheckout = async (inviteId) => {
    if (!inviteId) return;
    setPaying(true);
    try {
      const res = await base44.functions.invoke("create-event-rsvp-checkout", { invite_id: inviteId });
      if (res.data?.redirectUrl) {
        window.location.href = res.data.redirectUrl;
        return;
      }
      toast.error(res.data?.error || "Could not start payment");
    } catch {
      toast.error("Could not start payment");
    }
    setPaying(false);
  };
  const payNow = () => startCheckout(invite?.id);

  // Know whether the guest is signed in before they fill the form, so we can
  // tell them up front (instead of bouncing them to login with no warning).
  useEffect(() => {
    base44.auth.me()
      .then((u) => setSignedInUser(u || null))
      .catch(() => setSignedInUser(null));
  }, []);

  // Keep what the guest typed across the sign-in redirect.
  useEffect(() => {
    if (token) return;
    try {
      const raw = sessionStorage.getItem("jtap-rsvp-draft");
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.slug !== slug) return;
      setGuestName(d.guestName || "");
      setGuestEmail(d.guestEmail || "");
      setRsvpStatus(d.rsvpStatus || "");
      setPartySize(d.partySize || 1);
      setPlusOnes(d.plusOnes || "");
      setDietary(d.dietary || "");
      sessionStorage.removeItem("jtap-rsvp-draft");
    } catch {
      // ignore a bad draft
    }
  }, [slug, token]);

  // Prefill name and email from the signed-in account.
  useEffect(() => {
    if (!signedInUser) return;
    setGuestName((prev) => prev || signedInUser.full_name || "");
    setGuestEmail((prev) => prev || signedInUser.email || "");
  }, [signedInUser]);

  useEffect(() => {
    if (token) {
      base44.functions.invoke("getEventInviteByToken", { token })
        .then((res) => {
          if (res.data?.invite) {
            setInvite(res.data.invite);
            setPromo(res.data.promotion);
            if (res.data.invite.rsvp_status !== "Pending" && res.data.invite.rsvp_responded_at) {
              setRsvpStatus(res.data.invite.rsvp_status);
              setPartySize(res.data.invite.party_size || 1);
              setPlusOnes(res.data.invite.plus_ones || "");
              setDietary(res.data.invite.dietary_notes || "");
              setSubmitted(true);
            }
          } else {
            setNotFound(true);
          }
        })
        .catch(() => setNotFound(true))
        .finally(() => setLoading(false));
    } else if (slug) {
      base44.entities.EventPromotion.filter({ share_slug: slug })
        .then((data) => {
          if (data[0]) setPromo(data[0]);
          else setNotFound(true);
        })
        .catch(() => setNotFound(true))
        .finally(() => setLoading(false));
    }
  }, [slug, token]);

  // Recheck until the payment is recorded. Capped at 10 checks to stay within
  // the invite lookup's rate limit.
  const awaitingPayment = returnedFromCheckout && !!token && !!invite && invite.payment_status !== "Paid";
  useEffect(() => {
    if (!awaitingPayment) return;
    let cancelled = false;
    let checks = 0;
    let timer;
    const check = async () => {
      checks += 1;
      try {
        const res = await base44.functions.invoke("getEventInviteByToken", { token });
        if (cancelled) return;
        if (res.data?.invite?.payment_status === "Paid") {
          setInvite(res.data.invite);
          return;
        }
      } catch {
        // Try again on the next check.
      }
      if (cancelled) return;
      if (checks >= 10) setConfirmTimedOut(true);
      else timer = setTimeout(check, 4000);
    };
    timer = setTimeout(check, 2000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [awaitingPayment, token]);

  // Dynamic social meta tags for rich link previews (Facebook, Instagram, iMessage, WhatsApp).
  useEffect(() => {
    if (!promo) return;
    const shareUrl = `${window.location.origin}/event-announce/${encodeURIComponent(promo.share_slug || slug || "")}`;
    const title = promo.title || "JTAP Kitchen Event";
    const description = (promo.description || "").slice(0, 150);

    document.title = `${title} · JTAP Kitchen`;

    setMetaProperty("og:type", "website");
    setMetaProperty("og:site_name", "JTAP Kitchen");
    setMetaProperty("og:title", title);
    setMetaProperty("og:description", description);
    if (promo.banner_image_url) setMetaProperty("og:image", promo.banner_image_url);
    setMetaProperty("og:url", shareUrl);

    setMetaName("twitter:card", promo.banner_image_url ? "summary_large_image" : "summary");
    setMetaName("twitter:title", title);
    setMetaName("twitter:description", description);
    if (promo.banner_image_url) setMetaName("twitter:image", promo.banner_image_url);

    setCanonical(shareUrl);
  }, [promo, slug]);

  // Apply an admin-approved AI SEO content draft for this event — overrides the
  // default meta with an optimized title/description and injects JSON-LD
  // structured data so the event can earn rich search results.
  useEffect(() => {
    if (!promo?.id) return;
    let cancelled = false;
    base44.entities.SeoContentDraft.filter({ promotion_id: promo.id, status: "Applied" })
      .then(([draft]) => {
        if (cancelled || !draft) return;
        if (draft.seo_title) document.title = draft.seo_title;
        if (draft.meta_description) setMetaName("description", draft.meta_description);
        if (draft.og_title) setMetaProperty("og:title", draft.og_title);
        if (draft.og_description) setMetaProperty("og:description", draft.og_description);
        if (draft.json_ld) {
          let el = document.getElementById("seo-jsonld-event");
          if (!el) {
            el = document.createElement("script");
            el.id = "seo-jsonld-event";
            el.setAttribute("type", "application/ld+json");
            document.head.appendChild(el);
          }
          el.textContent = draft.json_ld;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      const el = document.getElementById("seo-jsonld-event");
      if (el) el.remove();
    };
  }, [promo]);

  const submitRSVP = async (e) => {
    e.preventDefault();
    if (!rsvpStatus) { toast.error("Please select a response"); return; }
    if (!isInviteMode && (!guestName.trim() || !guestEmail.trim())) {
      toast.error("Please enter your name and email");
      return;
    }
    if (!isInviteMode) {
      const user = await requireAuthOrRedirect();
      if (!user) {
        // Coming back from sign-in: keep the guest's entries instead of
        // making them retype everything.
        try {
          sessionStorage.setItem("jtap-rsvp-draft", JSON.stringify({
            slug, guestName, guestEmail, rsvpStatus, partySize, plusOnes, dietary,
          }));
        } catch {
          // storage unavailable — the guest just retypes
        }
        return;
      }
    }
    setSubmitting(true);
    try {
      let res;
      if (isInviteMode) {
        res = await base44.functions.invoke("submitEventRSVP", {
          token, rsvp_status: rsvpStatus,
          party_size: partySize, plus_ones: plusOnes, dietary_notes: dietary,
        });
      } else {
        res = await base44.functions.invoke("submitPublicEventRSVP", {
          share_slug: slug, guest_name: guestName.trim(), guest_email: guestEmail.trim().toLowerCase(),
          rsvp_status: rsvpStatus, party_size: partySize, plus_ones: plusOnes, dietary_notes: dietary,
        });
      }
      if (res.data?.success) {
        const savedInvite = res.data.invite;
        setInvite(savedInvite);
        setSubmitted(true);
        if (
          savedInvite?.rsvp_status === "Attending" &&
          promo?.price_per_guest > 0 &&
          savedInvite?.payment_status !== "Paid"
        ) {
          // Paid event: go straight to the payment screen instead of waiting
          // for the guest to notice and tap "Pay Now".
          toast.success("RSVP received — taking you to payment…");
          await startCheckout(savedInvite.id);
        } else {
          toast.success(res.data.waitlisted ? "You're on the waitlist" : (rsvpStatus === "Attending" ? "See you there!" : "Thanks for your response"));
        }
      } else {
        toast.error(res.data?.error || "Failed to submit RSVP");
      }
    } catch {
      toast.error("Failed to submit RSVP");
    }
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (notFound || !promo) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center">
          <PartyPopper className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h1 className="font-heading text-2xl font-bold mb-2">Event Not Found</h1>
          <p className="font-body text-muted-foreground">This event announcement may have been removed or the link is invalid.</p>
          <a href="/" className="inline-block mt-4 px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold">Back to Home</a>
        </div>
      </div>
    );
  }

  if (promo.is_cancelled) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 pt-24">
        <div className="text-center max-w-lg">
          <CalendarClock className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h1 className="font-heading text-3xl font-bold mb-3">This Event Has Been Canceled</h1>
          <p className="font-body text-muted-foreground"><strong>{promo.title}</strong>, scheduled for {formatDate(promo.date)}, will not take place. RSVPs and payments are closed.</p>
          <p className="font-body text-muted-foreground mt-3">Questions? Call 901-213-8085 or email info@jtapkitchen.com.</p>
          <a href="/" className="inline-block mt-6 px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold">Back to Home</a>
        </div>
      </div>
    );
  }

  const isInviteMode = !!token;
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const nowStr = new Date().toLocaleString("sv-SE", { timeZone: "America/Chicago" }).slice(0, 16);
  // Optional cutoff time on the deadline day (HH:MM); blank = end of day.
  const rsvpClosed = !!promo.rsvp_deadline && (todayStr > promo.rsvp_deadline ||
    (!!promo.rsvp_deadline_time && nowStr >= `${promo.rsvp_deadline} ${promo.rsvp_deadline_time}`));

  return (
    <div className="min-h-screen bg-background pt-20">
      {/* Hero / Banner */}
      <div className="relative h-64 md:h-80 overflow-hidden">
        {promo.banner_image_url ? (
          <SmartImage
            src={promo.banner_image_url}
            alt={isTallFlyer ? "" : promo.title}
            imgClassName={`w-full h-full object-cover ${isTallFlyer ? "blur-xl scale-125" : ""}`}
            onLoad={(e) => setIsTallFlyer(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-primary/30 to-foreground" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-black/20" />
        <div className="absolute bottom-0 left-0 right-0 p-6 md:p-10">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <span className="inline-block px-3 py-1 rounded-full bg-primary text-primary-foreground text-xs font-semibold uppercase tracking-wide mb-3">{promo.event_type}</span>
            <h1 className="font-heading text-3xl md:text-5xl font-bold text-white leading-tight">{promo.title}</h1>
            {promo.subtitle && <p className="font-body text-base md:text-lg text-white/80 italic mt-2">{promo.subtitle}</p>}
          </motion.div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-10">
        {/* Event Details */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
          {promo.date && (
            <div className="bg-card border border-border rounded-xl p-3 text-center">
              <CalendarDays className="w-5 h-5 text-primary mx-auto mb-1" />
              <p className="font-body text-xs text-muted-foreground">Date</p>
              <p className="font-body text-sm font-semibold">{formatPromoDateRange(promo)}</p>
            </div>
          )}
          {promo.time && (
            <div className="bg-card border border-border rounded-xl p-3 text-center">
              <Clock className="w-5 h-5 text-primary mx-auto mb-1" />
              <p className="font-body text-xs text-muted-foreground">Time</p>
              <p className="font-body text-sm font-semibold">{formatTime(promo.time)}{promo.end_time ? ` – ${formatTime(promo.end_time)}` : ""}</p>
            </div>
          )}
          <div className="bg-card border border-border rounded-xl p-3 text-center">
            <MapPin className="w-5 h-5 text-primary mx-auto mb-1" />
            <p className="font-body text-xs text-muted-foreground">Location</p>
            <p className="font-body text-sm font-semibold">{promo.location_label || "JTAP Kitchen"}</p>
          </div>
          <div className="bg-card border border-border rounded-xl p-3 text-center">
            <Ticket className="w-5 h-5 text-primary mx-auto mb-1" />
            <p className="font-body text-xs text-muted-foreground">Admission</p>
            {promo.price_per_guest > 0 ? (
              isInviteMode && invite?.discount_amount > 0 ? (
                <p className="font-body text-sm font-semibold">
                  <span className="line-through text-muted-foreground mr-1">${Number(promo.price_per_guest).toFixed(0)}</span>
                  <span className="text-green-600">${Math.max(0, Number(promo.price_per_guest) - Number(invite.discount_amount)).toFixed(0)}/guest</span>
                </p>
              ) : (
                <p className="font-body text-sm font-semibold">${Number(promo.price_per_guest).toFixed(0)}/guest</p>
              )
            ) : (
              <p className="font-body text-sm font-semibold">Complimentary</p>
            )}
          </div>
        </div>

        {isTallFlyer && (
          <SmartImage
            src={promo.banner_image_url}
            alt={`${promo.title} flyer`}
            imgClassName="w-full max-w-md mx-auto h-auto rounded-2xl border border-border mb-8"
          />
        )}

        {/* Host message */}
        {promo.host_message && (
          <div className="bg-primary/5 border border-primary/20 rounded-2xl p-5 mb-6">
            <p className="font-body text-sm text-foreground leading-relaxed italic">"{promo.host_message}"</p>
            <p className="font-body text-xs text-muted-foreground mt-2">— {promo.host_name}</p>
          </div>
        )}

        {/* Description */}
        {promo.description && (
          <div className="mb-8">
            <h2 className="font-heading text-xl font-semibold mb-3">About This Event</h2>
            <p className="font-body text-base text-muted-foreground leading-relaxed whitespace-pre-wrap">{promo.description}</p>
          </div>
        )}

        {promo.rsvp_deadline && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-6 text-center">
            <p className="font-body text-sm text-amber-800">Please RSVP by <strong>{formatDate(promo.rsvp_deadline)}{promo.rsvp_deadline_time ? ` at ${formatTime(promo.rsvp_deadline_time)}` : ""}</strong></p>
          </div>
        )}

        {/* RSVP Section */}
        {invite?.payment_status === "Paid" ? (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-card border border-border rounded-2xl p-8 text-center">
            <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 bg-green-100">
              <CheckCircle2 className="w-8 h-8 text-green-600" />
            </div>
            <h2 className="font-heading text-2xl font-bold mb-2">Payment Received — You're In!</h2>
            <p className="font-body text-muted-foreground mb-4">
              Thank you! Your tickets for <strong>{promo.title}</strong> are confirmed, and a confirmation email is on its way.
            </p>
            <button
              onClick={() => downloadIcs(`${promo.title}.ics`, buildEventIcs(promo))}
              className="px-6 py-2.5 bg-primary/10 border border-primary/30 text-primary rounded-full font-body text-sm font-medium hover:bg-primary/15 inline-flex items-center gap-2 justify-center"
            >
              <CalendarPlus className="w-4 h-4" /> Add to Calendar
            </button>
          </motion.div>
        ) : awaitingPayment ? (
          <div className="bg-card border border-border rounded-2xl p-8 text-center" role="status">
            {!confirmTimedOut && (
              <div className="w-10 h-10 border-4 border-slate-200 border-t-primary rounded-full animate-spin mx-auto mb-4" />
            )}
            <h2 className="font-heading text-2xl font-bold mb-2">
              {confirmTimedOut ? "We're Still Confirming Your Payment" : "Confirming your payment…"}
            </h2>
            <p className="font-body text-muted-foreground">
              {confirmTimedOut
                ? "This is taking longer than usual. Please don't pay again. Your ticket email will arrive once the payment is confirmed. Questions? Call 901-213-8085."
                : "This usually takes a few seconds. Please don't pay again."}
            </p>
          </div>
        ) : submitted ? (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-card border border-border rounded-2xl p-8 text-center">
            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${invite?.rsvp_status === "Waitlisted" ? "bg-amber-100" : "bg-green-100"}`}>
              {invite?.rsvp_status === "Waitlisted"
                ? <CalendarClock className="w-8 h-8 text-amber-600" />
                : <CheckCircle2 className="w-8 h-8 text-green-600" />}
            </div>
            <h2 className="font-heading text-2xl font-bold mb-2">
              {invite?.rsvp_status === "Attending" ? (promo.price_per_guest > 0 ? "RSVP Received" : "You're In!") : invite?.rsvp_status === "Waitlisted" ? "You're on the Waitlist" : invite?.rsvp_status === "Declined" ? "Response Received" : "Thanks for Responding!"}
            </h2>
            <p className="font-body text-muted-foreground mb-4">
              {invite?.rsvp_status === "Attending"
                ? promo.price_per_guest > 0
                  ? invite?.payment_status === "Paid"
                    ? `Payment received — your tickets for a party of ${invite?.party_size || 1} are confirmed.`
                    : `We have your RSVP for a party of ${invite?.party_size || 1}. Pay now to confirm your spot.`
                  : `See you at ${promo.title}! ${invite?.party_size > 1 ? `Party of ${invite.party_size}.` : ""}`
                : invite?.rsvp_status === "Waitlisted"
                  ? `This event is at capacity. You're on the waitlist for ${promo.title} (party of ${invite?.party_size || 1}). If a spot opens up, we'll automatically confirm you and email you.`
                  : `Your response (${invite?.rsvp_status}) has been recorded.`}
            </p>
            {invite?.rsvp_status === "Attending" && promo.price_per_guest > 0 && invite?.payment_status !== "Paid" && (
              <div className="bg-primary/5 border border-primary/20 rounded-xl p-4 mb-4">
                <p className="font-body text-sm mb-3">
                  <strong>Total due: ${(Math.max(0, Number(promo.price_per_guest) - Number(invite?.discount_amount || 0)) * (invite?.party_size || 1)).toFixed(0)}</strong>{" "}
                  ({invite?.party_size || 1} × ${Math.max(0, Number(promo.price_per_guest) - Number(invite?.discount_amount || 0)).toFixed(0)} per guest)
                </p>
                <button
                  onClick={payNow}
                  disabled={paying}
                  className="w-full py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {paying ? "Starting checkout..." : "Pay Now"}
                </button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              {!rsvpClosed && (
                <button onClick={() => setSubmitted(false)} className="px-6 py-2.5 border border-border rounded-full font-body text-sm font-medium hover:bg-muted">
                  Update Response
                </button>
              )}
              {invite?.rsvp_status === "Attending" && (
                <button
                  onClick={() => downloadIcs(`${promo.title}.ics`, buildEventIcs(promo))}
                  className="px-6 py-2.5 bg-primary/10 border border-primary/30 text-primary rounded-full font-body text-sm font-medium hover:bg-primary/15 inline-flex items-center gap-2 justify-center"
                >
                  <CalendarPlus className="w-4 h-4" /> Add to Calendar
                </button>
              )}
            </div>
          </motion.div>
        ) : rsvpClosed ? (
          <div className="bg-card border border-border rounded-2xl p-8 text-center">
            <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CalendarClock className="w-8 h-8 text-amber-600" />
            </div>
            <h2 className="font-heading text-2xl font-bold mb-2">RSVP Has Closed</h2>
            <p className="font-body text-muted-foreground mb-4">The RSVP deadline for <strong>{promo.title}</strong> has passed. Please reach out if you have any questions.</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <a href="tel:9012138085" className="px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90">Call Us</a>
              <a href="mailto:info@jtapkitchen.com" className="px-6 py-2.5 border border-border rounded-full font-body text-sm font-semibold hover:bg-muted inline-flex items-center gap-2 justify-center"><Mail className="w-4 h-4" /> Email Us</a>
            </div>
          </div>
        ) : (
          <motion.form initial={{ opacity: 0 }} animate={{ opacity: 1 }} onSubmit={submitRSVP} className="bg-card border border-border rounded-2xl p-6 md:p-8">
            <h2 className="font-heading text-xl font-bold mb-1">{isInviteMode ? `RSVP — ${invite?.guest_name}` : "RSVP to This Event"}</h2>
            <p className="font-body text-sm text-muted-foreground mb-5">{isInviteMode ? `Will you be attending ${promo.title}?` : `Let us know if you'll be attending ${promo.title}.`}</p>
            {promo.price_per_guest > 0 && (
              <p className="font-body text-sm bg-primary/5 border border-primary/20 rounded-xl p-3 mb-5">
                ${Number(promo.price_per_guest).toFixed(0)} per guest. RSVP below, then pay online to confirm your spot.
              </p>
            )}
            {!isInviteMode && signedInUser === null && (
              <p className="font-body text-sm bg-muted border border-border rounded-xl p-3 mb-5">
                You'll sign in to save your RSVP. Your answers stay filled in when you come back, and paid tickets go straight to checkout.
              </p>
            )}

            {!isInviteMode && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                <div>
                  <label className="font-body text-sm font-semibold mb-1.5 block">Full Name</label>
                  <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Your name" required />
                </div>
                <div>
                  <label className="font-body text-sm font-semibold mb-1.5 block">Email</label>
                  <input type="email" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} placeholder="you@email.com" required />
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 mb-5">
              {["Attending", "Maybe", "Declined"].map((opt) => (
                <button key={opt} type="button" onClick={() => setRsvpStatus(opt)}
                  className={`py-3 rounded-xl font-body text-sm font-semibold border-2 transition-all ${
                    rsvpStatus === opt
                      ? opt === "Attending" ? "border-green-500 bg-green-50 text-green-700"
                        : opt === "Declined" ? "border-red-500 bg-red-50 text-red-700"
                        : "border-amber-500 bg-amber-50 text-amber-700"
                      : "border-border text-muted-foreground hover:border-foreground"
                  }`}>
                  {opt}
                </button>
              ))}
            </div>

            {rsvpStatus === "Attending" && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="space-y-4">
                <div>
                  <label className="font-body text-sm font-semibold mb-1.5 block">Party Size (including you)</label>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setPartySize(Math.max(1, partySize - 1))} className="w-10 h-10 rounded-full border border-border font-bold hover:bg-muted">−</button>
                    <span className="font-heading text-2xl font-bold w-8 text-center">{partySize}</span>
                    <button type="button" onClick={() => setPartySize(Math.min(promo.max_guests || 99, partySize + 1))} className="w-10 h-10 rounded-full border border-border font-bold hover:bg-muted">+</button>
                  </div>
                </div>
                {partySize > 1 && (
                  <div>
                    <label className="font-body text-sm font-semibold mb-1.5 block">Guest Names</label>
                    <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={plusOnes} onChange={(e) => setPlusOnes(e.target.value)} placeholder="Names of your guests" />
                  </div>
                )}
                <div>
                  <label className="font-body text-sm font-semibold mb-1.5 block">Dietary Notes / Special Requests</label>
                  <textarea rows={2} className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background resize-none" value={dietary} onChange={(e) => setDietary(e.target.value)} placeholder="Allergies, accessibility needs, etc." />
                </div>
              </motion.div>
            )}

            <button type="submit" disabled={submitting || !rsvpStatus} className="w-full mt-5 py-3.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              {submitting ? "Submitting..." : "Submit RSVP"}
            </button>
          </motion.form>
        )}

        {/* Guest Scorecard */}
        {promo.share_slug && (
          <>
            <div className="mt-10">
              <ScorecardSummary slug={promo.share_slug} limit={6} />
            </div>
            <div className="mt-6 bg-card border border-border rounded-2xl p-6 text-center">
              <h3 className="font-heading text-lg font-semibold mb-1">Tell Us About Your Experience</h3>
              <p className="font-body text-sm text-muted-foreground mb-4">Joined us for this event? Rate the dishes, service, and atmosphere.</p>
              <Link to={`/scorecard/${promo.share_slug}`} className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-semibold hover:opacity-90 transition-opacity">
                <Star className="w-4 h-4" /> Rate Your Experience
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}