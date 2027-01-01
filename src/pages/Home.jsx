import { useEffect, useState } from "react";
import useSeoMeta from "../hooks/useSeoMeta";
import { hasReservationDraft } from "../lib/reservationDraft";
import HeroSection from "../components/HeroSection";
import GrandOpeningCountdown from "../components/GrandOpeningCountdown";
import GallerySectionCMS from "../components/GallerySectionCMS";
import InstagramSection from "../components/InstagramSection";
import TeamSection from "../components/TeamSection";
import MenuSection from "../components/MenuSection";
import DietaryAccommodations from "../components/DietaryAccommodations";
import AboutSection from "../components/AboutSection";
import FeaturedPress from "../components/FeaturedPress";
import FaqSection from "../components/FaqSection";
import TestimonialsSection from "../components/TestimonialsSection";
import ChefHighlights from "../components/ChefHighlights.jsx";
import AvailabilityChecker from "../components/AvailabilityChecker";
import WeekendAvailability from "../components/WeekendAvailability";
import WhyBookDirect from "../components/WhyBookDirect";
import OrderDirectBenefits from "../components/OrderDirectBenefits";
import ReservationModal from "../components/ReservationModal";
import UpcomingEventsStrip from "../components/UpcomingEventsStrip";
import StickyReserveBar from "../components/StickyReserveBar";
import LoyaltyTeaserBanner from "../components/LoyaltyTeaserBanner";
import ReferralTeaser from "../components/ReferralTeaser";
import EventCenterTeaser from "../components/EventCenterTeaser";
import PrivateRoomTeaser from "../components/PrivateRoomTeaser";
import GiftCardTeaser from "../components/GiftCardTeaser";
import ValuePropsStrip from "../components/ValuePropsStrip";
import StatsBar from "../components/StatsBar";
import NewsletterCTA from "../components/NewsletterCTA";
import PlanYourVisit from "../components/PlanYourVisit";
import FinalCTA from "../components/FinalCTA";
import HolidayAnnouncementScroller from "../components/HolidayAnnouncementScroller";


export default function Home() {
  useSeoMeta("home");
  const [modalOpen, setModalOpen] = useState(false);
  const [prefill, setPrefill] = useState(null);

  // Back from sign-in: reopen the reservation panel so the guest's saved
  // details are waiting for them.
  useEffect(() => {
    if (hasReservationDraft("home")) setModalOpen(true);
  }, []);

  const handleBook = (data) => {
    setPrefill(data);
    setModalOpen(true);
  };

  return (
    <>
      <HolidayAnnouncementScroller />
      <HeroSection onBook={handleBook} />
      <GrandOpeningCountdown />
      <ValuePropsStrip />
      <StatsBar />
      <WeekendAvailability onBook={handleBook} />
      <AvailabilityChecker onBook={handleBook} />
      <WhyBookDirect />
      <OrderDirectBenefits />
      <ChefHighlights />
      <UpcomingEventsStrip />
      <MenuSection />
      <DietaryAccommodations />
      <AboutSection />
      <EventCenterTeaser />
      <PrivateRoomTeaser />
      <FeaturedPress />
      <TeamSection />
      <TestimonialsSection />
      <GallerySectionCMS />
      <InstagramSection />
      <NewsletterCTA />
      <LoyaltyTeaserBanner />
      <ReferralTeaser />
      <GiftCardTeaser />
      <PlanYourVisit />
      <FinalCTA />
      <FaqSection />
      {/* Space for the mobile reserve bar + tab bar so the FAQ isn't covered */}
      <div className="h-28 md:hidden" aria-hidden="true" />
      <ReservationModal open={modalOpen} onClose={() => { setModalOpen(false); setPrefill(null); }} prefill={prefill} />
      <StickyReserveBar onBook={() => setModalOpen(true)} />
    </>
  );
}