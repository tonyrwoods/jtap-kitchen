import { Toaster } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { I18nProvider } from '@/lib/i18n';
import { lazy, Suspense } from 'react';

import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ErrorBoundary from '@/components/ErrorBoundary';
import Layout from './components/Layout';

// Eagerly loaded
import GiftCards from './pages/GiftCards';
import Events from './pages/Events';
import EventCalendarPage from './pages/EventCalendarPage';
import Home from './pages/Home';
import SubmitReview from './pages/SubmitReview';
import Reviews from './pages/Reviews';
import LoyaltyProgram from './pages/LoyaltyProgram';
import DigitalMenu from './pages/DigitalMenu';
import QRCodePrinter from './pages/QRCodePrinter';
import LoyaltyPortal from './pages/LoyaltyPortal';
import Checkout from './pages/Checkout';
import Menu from './pages/Menu';
import LiquorMenu from './pages/LiquorMenu';
import ContactUs from './pages/ContactUs';
import Catering from './pages/Catering';
import CateringFlyer from './pages/CateringFlyer';
import Support from './pages/Support';
import SupportPortal from './pages/SupportPortal';
import InformationSecurityPolicy from './pages/InformationSecurityPolicy';
import DataRetentionPolicy from './pages/DataRetentionPolicy';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import SmsOptIn from './pages/SmsOptIn';
import BookTable from './pages/BookTable';
import Account from './pages/Account';
import Unsubscribe from './pages/Unsubscribe';
import Careers from './pages/Careers';
import ScheduleInterview from './pages/ScheduleInterview';
import EventCenter from './pages/EventCenter';
import VendorSignup from './pages/VendorSignup';
import TapRoomSociety from './pages/TapRoomSociety';
import MyMembership from './pages/MyMembership';
import FoundersWall from './pages/FoundersWall';
import FoundingMembers from './pages/FoundingMembers';
import BookPrivateRoom from './pages/BookPrivateRoom';
import PitchDeck from './pages/PitchDeck';
import AdLanding from './pages/AdLanding';
import EventAnnouncement from './pages/EventAnnouncement';
import PromotionScorecard from './pages/PromotionScorecard';
import ReservationConfirm from './pages/ReservationConfirm';
import ThankYou from './pages/ThankYou';
import EventDepositConfirmed from './pages/EventDepositConfirmed';
import WhatsNew from './pages/WhatsNew';
import AdFlyer from './pages/AdFlyer';
import PrintableTableNumberPlaques from './pages/PrintableTableNumberPlaques';
import GuestFeedback from './pages/GuestFeedback';
import PayAtTable from './pages/PayAtTable';
import BanquetEvents from './pages/BanquetEvents';
import BanquetGuarantee from './pages/BanquetGuarantee';
const AdminMemberships = lazy(() => import('./pages/AdminMemberships'));
const AdminPrivateRoom = lazy(() => import('./pages/AdminPrivateRoom'));
const AdminPointsAnalytics = lazy(() => import('./pages/AdminPointsAnalytics'));
const AdminReferrals = lazy(() => import('./pages/AdminReferrals'));

// Lazily loaded (heavy/admin pages - prevents SyntaxError from eager init)
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const VendorOverchargeAnalysis = lazy(() => import('./pages/VendorOverchargeAnalysis'));
const MileageTracking = lazy(() => import('./pages/MileageTracking'));
const PostedShifts = lazy(() => import('./pages/PostedShifts'));
const ReservationsCalendar = lazy(() => import('./pages/ReservationsCalendar'));
const EmailMarketing = lazy(() => import('./pages/EmailMarketing'));
const StaffScheduler = lazy(() => import('./pages/StaffScheduler'));
const KitchenDashboard = lazy(() => import('./pages/KitchenDashboard'));
const MenuPerformance = lazy(() => import('./pages/MenuPerformance'));
const StaffPerformance = lazy(() => import('./pages/StaffPerformance'));
const InventoryManagement = lazy(() => import('./pages/InventoryManagement'));
const KDS = lazy(() => import('./pages/KDS'));
const StaffShifts = lazy(() => import('./pages/StaffShifts'));
const ReconciliationCenter = lazy(() => import('./pages/ReconciliationCenter'));
const RevenueAnalytics = lazy(() => import('./pages/RevenueAnalytics'));
const PnlSummary = lazy(() => import('./pages/PnlSummary'));
const ReservationChat = lazy(() => import('./pages/ReservationChat'));
const SupportInbox = lazy(() => import('./pages/SupportInbox'));

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  const spinner = <div className="fixed inset-0 flex items-center justify-center"><div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin" /></div>;
  return (
    <Suspense fallback={spinner}>
    <Routes>
      <Route path="/pitch-deck" element={<PitchDeck />} />
      <Route path="/go" element={<AdLanding />} />
      <Route path="/banquet-guarantee/:token" element={<BanquetGuarantee />} />
      <Route path="/support-portal" element={<SupportPortal />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/gift-cards" element={<GiftCards />} />
        <Route path="/vendor-overcharge-analysis" element={<VendorOverchargeAnalysis />} />
        <Route path="/mileage" element={<MileageTracking />} />
        <Route path="/posted-shifts" element={<PostedShifts />} />
        <Route path="/events" element={<Events />} />
        <Route path="/calendar" element={<EventCalendarPage />} />
        <Route path="/reservations-calendar" element={<ReservationsCalendar />} />
        <Route path="/email-marketing" element={<EmailMarketing />} />
        <Route path="/submit-review" element={<SubmitReview />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/loyalty" element={<LoyaltyProgram />} />
        <Route path="/staff-scheduler" element={<StaffScheduler />} />
        <Route path="/menu" element={<DigitalMenu />} />
        <Route path="/full-menu" element={<Menu />} />
        <Route path="/liquor-menu" element={<LiquorMenu />} />
        <Route path="/table-qr-codes" element={<QRCodePrinter />} />
        <Route path="/kitchen" element={<KitchenDashboard />} />
        <Route path="/menu-performance" element={<MenuPerformance />} />
        <Route path="/loyalty-portal" element={<LoyaltyPortal />} />
        <Route path="/staff-performance" element={<StaffPerformance />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/inventory" element={<InventoryManagement />} />
        <Route path="/kds" element={<KDS />} />
        <Route path="/my-shifts" element={<StaffShifts />} />
        <Route path="/reconciliation" element={<ReconciliationCenter />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/support" element={<Support />} />
        <Route path="/support-inbox" element={<SupportInbox />} />
        <Route path="/security-policy" element={<InformationSecurityPolicy />} />
        <Route path="/data-retention-policy" element={<DataRetentionPolicy />} />

        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
        <Route path="/terms-of-service" element={<TermsOfService />} />
        <Route path="/sms-opt-in" element={<SmsOptIn />} />
        <Route path="/careers" element={<Careers />} />
        <Route path="/book" element={<BookTable />} />
        <Route path="/account" element={<Account />} />
        <Route path="/unsubscribe" element={<Unsubscribe />} />
        <Route path="/schedule-interview" element={<ScheduleInterview />} />
        <Route path="/event-center" element={<EventCenter />} />
        <Route path="/catering" element={<Catering />} />
        <Route path="/catering-flyer" element={<CateringFlyer />} />
        <Route path="/vendor-signup" element={<VendorSignup />} />
        <Route path="/tap-room-society" element={<TapRoomSociety />} />
        <Route path="/my-membership" element={<MyMembership />} />
        <Route path="/founders" element={<FoundersWall />} />
        <Route path="/founding-members" element={<FoundingMembers />} />
        <Route path="/book-private-room" element={<BookPrivateRoom />} />
        <Route path="/admin/memberships" element={<AdminMemberships />} />
        <Route path="/admin/private-room" element={<AdminPrivateRoom />} />
        <Route path="/admin/points-analytics" element={<AdminPointsAnalytics />} />
        <Route path="/admin/referrals" element={<AdminReferrals />} />
        <Route path="/revenue-analytics" element={<RevenueAnalytics />} />
        <Route path="/admin/pnl" element={<PnlSummary />} />
        <Route path="/dining-assistant" element={<ReservationChat />} />
        <Route path="/event-announce/:slug" element={<EventAnnouncement />} />
        <Route path="/scorecard/:slug" element={<PromotionScorecard />} />
        <Route path="/event-invite/:token" element={<EventAnnouncement />} />
        <Route path="/reserve/:token" element={<ReservationConfirm />} />
        <Route path="/ThankYou" element={<ThankYou />} />
        <Route path="/event-confirmed" element={<EventDepositConfirmed />} />
        <Route path="/whats-new" element={<WhatsNew />} />
        <Route path="/admin/flyer" element={<AdFlyer />} />
        <Route path="/guest-feedback" element={<GuestFeedback />} />
        <Route path="/pay-at-table" element={<PayAtTable />} />
        <Route path="/banquet-events" element={<BanquetEvents />} />
        <Route path="/admin/table-plaques" element={<PrintableTableNumberPlaques />} />
        <Route path="*" element={<PageNotFound />} />
      </Route>
    </Routes>
    </Suspense>
  );
};


function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <I18nProvider>
          <QueryClientProvider client={queryClientInstance}>
            <Router>
              <AuthenticatedApp />
            </Router>
            <Toaster />
          </QueryClientProvider>
        </I18nProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App