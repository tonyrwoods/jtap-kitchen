import { useState, useEffect, Fragment } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import useRobotsNoindex from "@/hooks/useRobotsNoindex";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  UtensilsCrossed, CalendarDays,
  Plus, Pencil, Trash2, Copy, CheckCircle, CheckCircle2, XCircle, Clock, Gift, Upload, Salad, Heart, Mail, Star, Search, X, ImageOff
} from "lucide-react";
import { getWebsiteIssue, hasPhoto } from "@/lib/menuWebsiteCheck";
import compressImage from "@/lib/compressImage";
import LoyaltyAdminTab from "../components/LoyaltyAdminTab";
import SeoTab from "../components/admin/SeoTab";
import ReservationsCalendarView from "../components/admin/ReservationsCalendarView";
import StaffRosterTab from "../components/admin/StaffRosterTab";
import InventoryAdminTab from "../components/admin/InventoryAdminTab";
import FeedbackManagementTab from "../components/admin/FeedbackManagementTab";
import VendorPaymentsTab from "../components/admin/VendorPaymentsTab";
import PnlSummaryTab from "../components/admin/PnlSummaryTab";
import AuditReportTab from "../components/admin/AuditReportTab";
import FeaturedDishesTab from "../components/admin/FeaturedDishesTab";
import TeamMembersTab from "../components/admin/TeamMembersTab";
import WaitlistAdminTab from "../components/admin/WaitlistAdminTab";
import PricingStrategyTab from "../components/admin/PricingStrategyTab";
import GalleryAdminTab from "../components/admin/GalleryAdminTab";
import InstagramPostsTab from "../components/admin/InstagramPostsTab";
import EventWaitlistTab from "../components/admin/EventWaitlistTab";
import LinkedInEventsTab from "../components/admin/LinkedInEventsTab";
import OpeningChecklistTab from "../components/admin/OpeningChecklistTab";
import InviteUserPanel from "../components/admin/InviteUserPanel";
import EndOfYearChecklistTab from "../components/admin/EndOfYearChecklistTab";
import CareersTab from "../components/admin/CareersTab";
import PromotionsTab from "../components/admin/PromotionsTab";
import SocialPostsTab from "../components/admin/social/SocialPostsTab";
import EventsTab from "../components/admin/EventsTab";
import EventInquiriesTab from "../components/admin/EventInquiriesTab";
import EventTalentTab from "../components/admin/EventTalentTab";
import EventAddOnsTab from "../components/admin/EventAddOnsTab";
import ChangeLogAdmin from "../components/admin/ChangeLogAdmin";
import OperationsSettingsTab from "../components/admin/OperationsSettingsTab";
import MarketingKpiSnapshot from "../components/admin/MarketingKpiSnapshot";
import ReferralsSnapshotTab from "../components/admin/ReferralsSnapshotTab";
import ReservationRsvpPanel from "../components/admin/ReservationRsvpPanel";
import ReservationEditModal from "../components/admin/ReservationEditModal";
import ReservationEmailModal from "../components/admin/ReservationEmailModal";
import CollectLargePartyFeesModal from "../components/admin/CollectLargePartyFeesModal";
import PromotionScorecardsTab from "../components/admin/PromotionScorecardsTab";
import LiquorMenuItemsTab, { LiquorItemForm } from "../components/admin/LiquorMenuItemsTab";
import AdsRecommendationsTab from "../components/admin/AdsRecommendationsTab";
import GbpPostsTab from "../components/admin/GbpPostsTab";
import SeoContentDraftsTab from "../components/admin/SeoContentDraftsTab";
import GuestProfilesTab from "../components/admin/GuestProfilesTab";
import GuestFeedbackTab from "../components/admin/GuestFeedbackTab";
import TableManagementTab from "../components/admin/TableManagementTab";
import PrintableTableNumberPlaques from "./PrintableTableNumberPlaques";
import BanquetEvents from "./BanquetEvents";
import OrdersTab from "../components/admin/OrdersTab";
import BanquetPaymentsTab from "../components/admin/BanquetPaymentsTab";
import BanquetReservationsSection from "../components/admin/BanquetReservationsSection";
import PaymentEventsTab from "../components/admin/PaymentEventsTab";
import PaymentAttentionBanner from "../components/admin/PaymentAttentionBanner";
import SelectDropdown from "../components/SelectDropdown";

const TAB_GROUPS = [
  { label: "Operations", tabs: ["Overview", "Online Orders", "Operations Settings", "Opening Checklist", "End of Year Checklist", "Staff Roster", "Floor Plan", "Table QR Plaques", "Banquet Events"] },
  { label: "Menu & Pricing", tabs: ["Menu Items", "Liquor Items", "Pricing Strategy", "Chef Highlights"] },
  { label: "Reservations", tabs: ["Reservations", "Calendar", "Waitlist", "Event Waitlist", "Banquet Payments"] },
  { label: "Events", tabs: ["Ticketed Events", "Inquiries", "Talent", "Add-Ons"] },
  { label: "Guests", tabs: ["Guest Profiles", "NPS Feedback", "Gift Cards", "Feedback", "Scorecards", "Loyalty", "Referrals"] },
  { label: "Marketing", tabs: ["Promotions", "Social Posts", "Gallery", "Instagram", "LinkedIn", "SEO", "Event SEO", "GBP Posts", "Ads", "Email Marketing"] },
  { label: "Team & Careers", tabs: ["Team Members", "Job Listings"] },
  { label: "Finance", tabs: ["P&L Summary", "Inventory", "Vendor Payments", "Reconciliation", "Audit Report", "Payment Events"] },
  { label: "Account", tabs: ["Profile"] },
  { label: "System", tabs: ["Changelog"] },
];
const TABS = TAB_GROUPS.flatMap(g => g.tabs);
const STATUSES = ["Pending", "Pending Payment", "Pending Approval", "Confirmed", "Cancelled", "Completed", "No-Show"];
const CATEGORIES = ["Brunch", "Brunch Sides", "Appetizers", "Salads & Sandwiches", "Entrees", "Lunch", "Lunch Sides", "Sides", "Desserts", "Beverages", "Drinks", "Sports Menu", "Happy Hour"];

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="bg-card border border-border rounded-2xl p-6 flex items-center gap-4">
      <div className={`p-3 rounded-xl ${color}`}>
        <Icon className="w-6 h-6 text-white" />
      </div>
      <div>
        <p className="font-body text-sm text-muted-foreground">{label}</p>
        <p className="font-heading text-2xl font-bold text-foreground">{value}</p>
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const colors = {
    Pending: "bg-yellow-100 text-yellow-800",
    "Pending Approval": "bg-amber-100 text-amber-800",
    Confirmed: "bg-green-100 text-green-800",
    Cancelled: "bg-red-100 text-red-800",
    Completed: "bg-blue-100 text-blue-800",
    "No-Show": "bg-orange-100 text-orange-800",
  };
  return (
    <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${colors[status] || "bg-muted text-muted-foreground"}`}>
      {status}
    </span>
  );
}

function MenuItemForm({ item, onSave, onCancel }) {
  const [form, setForm] = useState(item || { name: "", category: "Starters", description: "", price: "", image_url: "", is_featured: false, dietary_tags: [] });
  const [uploading, setUploading] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    // Downscale + re-encode in the browser so menu photos stay light on the menu page
    const compressed = await compressImage(file);
    const { file_url } = await base44.integrations.Core.UploadFile({ file: compressed });
    set("image_url", file_url);
    setUploading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const data = { ...form, price: parseFloat(form.price) || 0 };
    if (item?.id) {
      await base44.entities.MenuItem.update(item.id, data);
    } else {
      await base44.entities.MenuItem.create(data);
    }
    onSave();
  };

  return (
    <form onSubmit={handleSubmit} className="bg-card border border-border rounded-2xl p-6 space-y-4">
      <h3 className="font-heading text-lg font-semibold">{item?.id ? "Edit" : "Add"} Menu Item</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="font-body text-sm text-muted-foreground mb-1 block">Name *</label>
          <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={form.name} onChange={e => set("name", e.target.value)} required />
        </div>
        <div>
          <label className="font-body text-sm text-muted-foreground mb-1 block">Category *</label>
          <SelectDropdown value={form.category} onChange={v => set("category", v)} options={CATEGORIES.map(c => ({ value: c, label: c }))} />
        </div>
        <div>
          <label className="font-body text-sm text-muted-foreground mb-1 block">Price (USD) *</label>
          <input type="number" step="0.01" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={form.price} onChange={e => set("price", e.target.value)} required />
        </div>
        <div className="sm:col-span-2">
          <label className="font-body text-sm text-muted-foreground mb-2 block">Image</label>
          <div className="flex items-center gap-3">
            <label className="flex-1 flex items-center justify-center gap-2 border-2 border-dashed border-border rounded-lg px-4 py-3 cursor-pointer hover:border-primary hover:bg-primary/5 transition-all">
              <Upload className="w-4 h-4 text-muted-foreground" />
              <span className="font-body text-sm text-muted-foreground">{uploading ? "Uploading..." : "Choose image"}</span>
              <input type="file" accept="image/*" onChange={handleImageUpload} disabled={uploading} className="hidden" />
            </label>
            {form.image_url && (
              <img src={form.image_url} alt="preview" className="w-12 h-12 rounded-lg object-cover border border-border" />
            )}
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="font-body text-sm text-muted-foreground mb-1 block">Description</label>
          <textarea className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" rows={2} value={form.description} onChange={e => set("description", e.target.value)} />
        </div>
        <div className="flex items-center gap-2">
          <input type="checkbox" id="featured" checked={form.is_featured} onChange={e => set("is_featured", e.target.checked)} className="rounded" />
          <label htmlFor="featured" className="font-body text-sm">Chef's Pick</label>
        </div>
      </div>
      <div className="flex gap-3 pt-2">
        <button type="submit" className="px-5 py-2 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium">Save</button>
        <button type="button" onClick={onCancel} className="px-5 py-2 border border-border rounded-full font-body text-sm">Cancel</button>
      </div>
    </form>
  );
}

export default function AdminDashboard() {
  useRobotsNoindex();
  const { user } = useAuth();
  const [tab, setTab] = useState("Overview");
  const [menuItems, setMenuItems] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [giftCards, setGiftCards] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingItem, setEditingItem] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [menuSort, setMenuSort] = useState("name");
  const [menuSearch, setMenuSearch] = useState("");
  const [liquorItems, setLiquorItems] = useState([]);
  const [editingLiquor, setEditingLiquor] = useState(null);
  const [showLiquorForm, setShowLiquorForm] = useState(false);
  const [rsvpOpen, setRsvpOpen] = useState(null);
  const [editingRes, setEditingRes] = useState(null);
  const [emailingRes, setEmailingRes] = useState(null);
  const [feeReservation, setFeeReservation] = useState(null);
  const [resendingId, setResendingId] = useState(null);
  const [tabSearch, setTabSearch] = useState("");

  const handleResendConfirmation = async (r) => {
    setResendingId(r.id);
    try {
      const res = await base44.functions.invoke("sendReservationConfirmation", { entity_id: r.id, force: true });
      if (res.data?.skipped) {
        toast.error("Could not resend: " + (res.data.reason || "skipped"));
      } else {
        toast.success("Confirmation email resent to " + (r.guest_name || "guest"));
      }
    } catch (err) {
      toast.error("Resend failed: " + (err.message || "unknown error"));
    }
    setResendingId(null);
  };

  useEffect(() => {
    Promise.all([
      base44.entities.MenuItem.list("-created_date", 500),
      base44.entities.Reservation.list("-created_date", 100),
      base44.entities.GiftCard.list("-created_date", 100),
      base44.entities.Review.list("-created_date", 100),
      base44.entities.TapRoomMember.list("-created_date", 200),
      base44.entities.LiquorMenuItem.list("sort_order", 300),
    ]).then(([m, r, g, rv, cp, lq]) => {
      setMenuItems(m);
      setReservations(r);
      setGiftCards(g);
      setReviews(rv);
      setMembers(cp);
      setLiquorItems(lq || []);
      setLoading(false);
    });
  }, []);

  const refreshMenu = async () => {
    const m = await base44.entities.MenuItem.list("-created_date", 500);
    setMenuItems(m);
    setShowForm(false);
    setEditingItem(null);
  };

  const deleteItem = async (id) => {
    await base44.entities.MenuItem.delete(id);
    setMenuItems(prev => prev.filter(i => i.id !== id));
  };

  // Copies an item (and its photo, price, category, tags) and opens the copy
  // for editing so it can be renamed before it goes live on the menu.
  const duplicateItem = async (row) => {
    const src = row.raw;
    if (row.type === "food") {
      const copy = await base44.entities.MenuItem.create({
        name: `${src.name} (Copy)`,
        category: src.category,
        price: Number(src.price) || 0,
        cost: src.cost,
        description: src.description,
        image_url: src.image_url,
        is_featured: src.is_featured,
        dietary_tags: src.dietary_tags || [],
      });
      setMenuItems(prev => [copy, ...prev]);
      setEditingItem(copy);
      setShowForm(true);
    } else {
      const copy = await base44.entities.LiquorMenuItem.create({
        name: `${src.name} (Copy)`,
        section: src.section,
        spirit_type: src.spirit_type,
        description: src.description,
        price: src.price,
        price_half_pour: src.price_half_pour,
        price_full_pour: src.price_full_pour,
        price_bottle: src.price_bottle,
        flavors: src.flavors,
        sort_order: Number(src.sort_order) || 0,
        is_active: src.is_active !== false,
      });
      setLiquorItems(prev => [...prev, copy]);
      setEditingLiquor(copy);
      setShowLiquorForm(true);
    }
    toast.success("Duplicated — rename the copy and save.");
  };

  const refreshLiquor = async () => {
    const lq = await base44.entities.LiquorMenuItem.list("sort_order", 300);
    setLiquorItems(lq);
    setShowLiquorForm(false);
    setEditingLiquor(null);
  };

  const deleteLiquorItem = async (id) => {
    await base44.entities.LiquorMenuItem.delete(id);
    setLiquorItems(prev => prev.filter(i => i.id !== id));
  };

  const liquorPriceLabel = (i) => {
    const fmt = (v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v).toFixed(2));
    if (i.section === "Signature Cocktails") return i.price != null ? `$${fmt(i.price)}` : "—";
    if (i.section === "Wine List") {
      return [i.price_half_pour, i.price_full_pour, i.price_bottle].map(p => p != null ? `$${fmt(p)}` : "—").join(" / ");
    }
    return i.spirit_type || "—";
  };
  const liquorSortPrice = (i) => Number(i.price) || Number(i.price_half_pour) || Number(i.price_full_pour) || Number(i.price_bottle) || 0;

  const updateResStatus = async (id, status) => {
    const previous = reservations.find(r => r.id === id);
    await base44.entities.Reservation.update(id, { status });
    setReservations(prev => prev.map(r => r.id === id ? { ...r, status } : r));
    // Approving a large party confirms the booking — let the guest know.
    if (status === "Confirmed" && previous?.status === "Pending Approval") {
      base44.functions.invoke("sendReservationConfirmation", { entity_id: id, force: true }).catch(() => {});
    }
  };



  if (user?.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <XCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
          <h2 className="font-heading text-2xl font-bold mb-2">Access Denied</h2>
          <p className="font-body text-muted-foreground mb-6">You need admin privileges to view this page.</p>
          <button
            onClick={() => base44.auth.redirectToLogin(window.location.href)}
            className="px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Log In
          </button>
        </div>
      </div>
    );
  }

  const updateGiftCardStatus = async (id, status) => {
    const updates = { status };
    if (status === "Redeemed") {
      updates.redeemed_at = new Date().toISOString();
    }
    await base44.entities.GiftCard.update(id, updates);
    setGiftCards(prev => prev.map(g => g.id === id ? { ...g, ...updates } : g));
  };

  const GIFT_STATUSES = ["Pending Payment", "Active", "Redeemed", "Expired"];

  const profileByEmail = new Map(members.map(p => [p.email?.toLowerCase(), p]));
  const getGuestProfile = (email) => email ? profileByEmail.get(email.toLowerCase()) : null;

  const stats = [
    { icon: UtensilsCrossed, label: "Menu Items", value: menuItems.length, color: "bg-primary" },
    { icon: Gift, label: "Gift Cards", value: giftCards.length, color: "bg-purple-500" },
    { icon: CalendarDays, label: "Total Reservations", value: reservations.length, color: "bg-blue-500" },
    { icon: Clock, label: "Pending", value: reservations.filter(r => r.status === "Pending").length, color: "bg-yellow-500" },
    { icon: CheckCircle, label: "Confirmed Today", value: reservations.filter(r => r.status === "Confirmed").length, color: "bg-green-500" },
  ];

  const websiteRows = [
    ...menuItems.map(i => ({ type: "food", raw: i })),
    ...liquorItems.map(i => ({ type: "liquor", raw: i })),
  ];
  const hiddenFromSite = websiteRows.filter(r => getWebsiteIssue(r));
  const photoCount = websiteRows.filter(hasPhoto).length;

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b border-border bg-card px-6 lg:px-10 py-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="font-heading text-2xl font-bold text-foreground">Admin Dashboard</h1>
            <p className="font-body text-sm text-muted-foreground mt-1">Welcome back, {user?.full_name}</p>
          </div>
          <a href="/" className="font-body text-sm text-primary hover:underline">← Back to Site</a>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 lg:px-10 py-8">
        {/* Tab search */}
        <div className="mb-4 relative max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            placeholder="Search admin sections..."
            value={tabSearch}
            onChange={e => setTabSearch(e.target.value)}
            aria-label="Search admin sections"
            className="w-full pl-10 pr-10 py-2.5 border border-border rounded-full bg-card placeholder:text-muted-foreground font-body text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"
          />
          {tabSearch && (
            <button onClick={() => setTabSearch("")} aria-label="Clear search" className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="mb-8 overflow-x-auto scrollbar-hide">
          {tabSearch ? (
            <div className="flex flex-wrap gap-2 border-b border-border pb-3">
              {TABS.filter(t => t.toLowerCase().includes(tabSearch.toLowerCase())).map(t => (
                <button
                  key={t}
                  onClick={() => { setTab(t); setTabSearch(""); }}
                  className={`px-4 py-2 rounded-full font-body text-sm font-medium transition-all ${tab === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}
                >
                  {t}
                </button>
              ))}
              {TABS.filter(t => t.toLowerCase().includes(tabSearch.toLowerCase())).length === 0 && (
                <p className="font-body text-sm text-muted-foreground py-2">No sections match "{tabSearch}"</p>
              )}
            </div>
          ) : (
          <div className="flex flex-wrap items-end gap-1 border-b border-border">
            {TAB_GROUPS.map((group, gi) => (
              <div key={group.label} className="flex items-end">
                {gi > 0 && <div className="w-px h-5 bg-border mx-1 mb-3 shrink-0" />}
                <div className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => setTab(group.tabs[0])}
                    className={`font-body text-[11px] uppercase tracking-widest px-3 mb-1 font-semibold transition-colors text-left hover:text-primary ${group.tabs.includes(tab) ? "text-primary" : "text-muted-foreground"}`}
                  >
                    {group.label}
                  </button>
                  <div className="flex">
                    {group.tabs.map(t => (
                      <button
                        key={t}
                        onClick={() => setTab(t)}
                        aria-selected={tab === t}
                        role="tab"
                        className={`px-4 py-2.5 font-body text-sm font-medium transition-all border-b-2 -mb-px whitespace-nowrap shrink-0 focus:outline-none ${
                          tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {tab === "Overview" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {stats.map(s => <StatCard key={s.label} {...s} />)}
                </div>
                <PaymentAttentionBanner onOpen={() => setTab("Payment Events")} />
                <MarketingKpiSnapshot />
                <div className="bg-card border border-border rounded-2xl p-6">
                  <h3 className="font-heading text-lg font-semibold mb-4">Recent Reservations</h3>
                  <div className="space-y-3">
                    {reservations.slice(0, 5).map(r => (
                      <div key={r.id} className="flex items-center justify-between py-3 border-b border-border last:border-0">
                        <div>
                          <p className="font-body text-sm font-medium">{r.guest_name}</p>
                          <p className="font-body text-xs text-muted-foreground">{r.date} · {r.time} · {r.party_size} guests</p>
                        </div>
                        <StatusBadge status={r.status || "Pending"} />
                      </div>
                    ))}
                    {reservations.length === 0 && <p className="font-body text-sm text-muted-foreground">No reservations yet.</p>}
                  </div>
                </div>

                <div className="bg-card border border-border rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-heading text-lg font-semibold">Latest Guest Reviews</h3>
                    <button onClick={() => setTab("Feedback")} className="font-body text-xs text-primary hover:underline">Manage all →</button>
                  </div>
                  <div className="space-y-3">
                    {reviews.slice(0, 5).map(rv => (
                      <div key={rv.id} className="flex items-start justify-between gap-3 py-3 border-b border-border last:border-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-body text-sm font-medium">{rv.guest_name}</p>
                            <div className="flex gap-0.5">
                              {[...Array(5)].map((_, i) => (
                                <Star key={i} className={`w-3 h-3 ${i < (rv.rating || 0) ? "text-yellow-500 fill-yellow-500" : "text-muted-foreground/30"}`} />
                              ))}
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${rv.status === "Approved" ? "bg-green-100 text-green-800" : rv.status === "Rejected" ? "bg-red-100 text-red-800" : "bg-yellow-100 text-yellow-800"}`}>{rv.status || "Pending"}</span>
                          </div>
                          <p className="font-body text-xs text-muted-foreground mt-0.5 line-clamp-2">"{rv.comment}"</p>
                        </div>
                        <p className="font-body text-xs text-muted-foreground shrink-0">{rv.visit_date ? new Date(rv.visit_date).toLocaleDateString() : new Date(rv.created_date).toLocaleDateString()}</p>
                      </div>
                    ))}
                    {reviews.length === 0 && <p className="font-body text-sm text-muted-foreground">No reviews yet.</p>}
                  </div>
                </div>
              </motion.div>
            )}

            {tab === "Online Orders" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <OrdersTab />
              </motion.div>
            )}

            {tab === "Operations Settings" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <OperationsSettingsTab />
              </motion.div>
            )}

            {tab === "Opening Checklist" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <OpeningChecklistTab />
              </motion.div>
            )}

            {tab === "End of Year Checklist" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <EndOfYearChecklistTab />
              </motion.div>
            )}

            {tab === "Liquor Items" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <LiquorMenuItemsTab />
              </motion.div>
            )}

            {tab === "Pricing Strategy" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <PricingStrategyTab />
              </motion.div>
            )}

            {tab === "Waitlist" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <WaitlistAdminTab />
              </motion.div>
            )}

            {tab === "Event Waitlist" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <EventWaitlistTab />
              </motion.div>
            )}

            {tab === "Banquet Payments" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <BanquetPaymentsTab />
              </motion.div>
            )}

            {tab === "Menu Items" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
                <div className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between ${hiddenFromSite.length > 0 ? "bg-amber-50 border-amber-200" : "bg-green-50 border-green-200"}`}>
                  <div className="space-y-1.5">
                    <p className={`font-body text-sm font-semibold flex items-center gap-2 ${hiddenFromSite.length > 0 ? "text-amber-900" : "text-green-900"}`}>
                      {hiddenFromSite.length > 0 ? <XCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      {hiddenFromSite.length > 0
                        ? `${hiddenFromSite.length} item${hiddenFromSite.length === 1 ? "" : "s"} in this list ${hiddenFromSite.length === 1 ? "is" : "are"} not showing on the website menu`
                        : `All ${websiteRows.length} items in this list are showing on the website menu`}
                    </p>
                    <p className="font-body text-xs text-muted-foreground flex items-center gap-1.5">
                      <ImageOff className="w-3.5 h-3.5" />
                      {photoCount} of {websiteRows.length} items have a photo attached
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-body text-xs text-muted-foreground shrink-0">
                    <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-100 border border-amber-300" /> Not on website</span>
                    <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-green-600" /> Has photo</span>
                    <span className="inline-flex items-center gap-1.5"><ImageOff className="w-3.5 h-3.5 text-muted-foreground/60" /> No photo</span>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    {!showForm && (
                      <button onClick={() => { setEditingItem(null); setShowForm(true); }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium">
                        <Plus className="w-4 h-4" /> Add Item
                      </button>
                    )}
                    {!showLiquorForm && (
                      <button onClick={() => { setEditingLiquor(null); setShowLiquorForm(true); }}
                        className="flex items-center gap-2 px-5 py-2.5 border border-primary text-primary rounded-full font-body text-sm font-medium hover:bg-primary/5">
                        <Plus className="w-4 h-4" /> Add Liquor Item
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Search by name..."
                        value={menuSearch}
                        onChange={e => setMenuSearch(e.target.value)}
                        aria-label="Search menu items by name"
                        className="w-48 pl-9 pr-3 py-2 border border-border rounded-full bg-background placeholder:text-muted-foreground font-body text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all"
                      />
                    </div>
                    <span className="font-body text-xs text-muted-foreground">Sort by</span>
                    <SelectDropdown
                      value={menuSort}
                      onChange={setMenuSort}
                      options={[
                        { value: "name", label: "Name (A–Z)" },
                        { value: "category", label: "Category (A–Z)" },
                        { value: "price", label: "Price (Low–High)" },
                      ]}
                    />
                  </div>
                </div>
                {showForm && !editingItem && (
                  <MenuItemForm item={null} onSave={refreshMenu} onCancel={() => { setShowForm(false); setEditingItem(null); }} />
                )}
                {showLiquorForm && !editingLiquor && (
                  <LiquorItemForm item={null} onSave={refreshLiquor} onCancel={() => { setShowLiquorForm(false); setEditingLiquor(null); }} />
                )}
                <div className="bg-card border border-border rounded-2xl overflow-x-auto">
                  <table className="w-full min-w-[420px]">
                    <thead className="border-b border-border bg-muted/40">
                      <tr>
                        <th className="text-left px-5 py-3 font-body text-xs font-semibold text-muted-foreground uppercase tracking-wide">Name</th>
                        <th className="text-left px-5 py-3 font-body text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">Category</th>
                        <th className="text-left px-5 py-3 font-body text-xs font-semibold text-muted-foreground uppercase tracking-wide">Price</th>
                        <th className="px-5 py-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ...menuItems.map(i => ({ id: `f-${i.id}`, type: "food", raw: i, name: i.name, category: i.category, price: Number(i.price) || 0, priceLabel: `$${Number(i.price || 0).toFixed(2)}`, issue: getWebsiteIssue({ type: "food", raw: i }), photo: Boolean(i.image_url) })),
                        ...liquorItems.map(i => ({ id: `l-${i.id}`, type: "liquor", raw: i, name: i.name, category: i.section, price: liquorSortPrice(i), priceLabel: liquorPriceLabel(i), issue: getWebsiteIssue({ type: "liquor", raw: i }), photo: Boolean(i.image_url) })),
                      ]
                        .filter(row => !menuSearch || (row.name || "").toLowerCase().includes(menuSearch.toLowerCase()))
                        .sort((a, b) => {
                          if (menuSort === "price") return a.price - b.price;
                          if (menuSort === "category") {
                            const c = String(a.category || "").localeCompare(String(b.category || ""));
                            return c !== 0 ? c : String(a.name || "").localeCompare(String(b.name || ""));
                          }
                          return String(a.name || "").localeCompare(String(b.name || ""));
                        })
                        .map(row => (
                        <Fragment key={row.id}>
                        <tr className={`border-b border-border last:border-0 hover:bg-muted/20 transition-colors ${row.issue ? "bg-amber-50" : ""}`}>
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${row.type === "liquor" ? "bg-purple-100 text-purple-700" : "bg-amber-100 text-amber-700"}`}>{row.type}</span>
                              <p className="font-body text-sm font-medium">{row.name}</p>
                              {row.photo
                                ? <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" aria-label="Photo attached" title="Photo attached" />
                                : <ImageOff className="w-4 h-4 text-muted-foreground/50 shrink-0" aria-label="No photo attached" title="No photo attached" />}
                            </div>
                            {row.type === "food" && row.raw.is_featured && <span className="text-xs text-primary ml-7">Chef's Pick</span>}
                            {row.type === "liquor" && row.raw.is_active === false && <span className="text-xs text-muted-foreground ml-7 italic">Inactive</span>}
                            {row.issue && <p className="font-body text-xs text-amber-800 ml-7 mt-0.5">⚠ {row.issue}</p>}
                          </td>
                          <td className="px-5 py-3 hidden sm:table-cell">
                            <span className="font-body text-sm text-muted-foreground">{row.category}</span>
                          </td>
                          <td className="px-5 py-3">
                            <span className="font-heading text-sm font-semibold">{row.priceLabel}</span>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2 justify-end">
                              <button onClick={() => duplicateItem(row)} title="Duplicate" aria-label={`Duplicate ${row.name}`} className="p-1.5 hover:text-primary transition-colors">
                                <Copy className="w-4 h-4" />
                              </button>
                              <button onClick={() => {
                                if (row.type === "food") { setEditingItem(row.raw); setShowForm(true); }
                                else { setEditingLiquor(row.raw); setShowLiquorForm(true); }
                              }} className="p-1.5 hover:text-primary transition-colors">
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button onClick={() => row.type === "food" ? deleteItem(row.raw.id) : deleteLiquorItem(row.raw.id)} className="p-1.5 hover:text-destructive transition-colors">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {showForm && editingItem?.id === row.raw.id && row.type === "food" && (
                          <tr>
                            <td colSpan={4} className="p-0">
                              <MenuItemForm item={editingItem} onSave={refreshMenu} onCancel={() => { setShowForm(false); setEditingItem(null); }} />
                            </td>
                          </tr>
                        )}
                        {showLiquorForm && editingLiquor?.id === row.raw.id && row.type === "liquor" && (
                          <tr>
                            <td colSpan={4} className="p-0">
                              <LiquorItemForm item={editingLiquor} onSave={refreshLiquor} onCancel={() => { setShowLiquorForm(false); setEditingLiquor(null); }} />
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                  {menuItems.length === 0 && liquorItems.length === 0 && <p className="font-body text-sm text-muted-foreground text-center py-10">No menu items yet.</p>}
                </div>
              </motion.div>
            )}

            {tab === "Reservations" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                <BanquetReservationsSection onOpenTab={() => setTab("Banquet Payments")} />
                {reservations.map(r => {
                  const profile = getGuestProfile(r.email);
                  return (
                  <div key={r.id} className="bg-card border border-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex-1">
                      <p className="font-body font-semibold">{r.guest_name}</p>
                      <p className="font-body text-sm text-muted-foreground">{r.email} · {r.phone}</p>
                      <p className="font-body text-sm text-muted-foreground mt-1">{r.date} at {r.time} · {r.party_size} guests</p>
                      {(Number(r.total_amount) > 0 || r.deposit_notes || Number(r.deposit_amount) > 0) && (
                        <p className={`font-body text-xs mt-1 ${r.deposit_status === "Paid" ? "text-green-700" : "text-amber-800"}`}>
                          {Number(r.total_amount) > 0
                            ? `Total $${Number(r.total_amount).toFixed(2)} · Paid $${(Number(r.amount_paid) || 0).toFixed(2)} · Balance $${Math.max(0, Number(r.total_amount) - (Number(r.amount_paid) || 0)).toFixed(2)}`
                            : Number(r.deposit_amount) > 0
                              ? `Deposit: $${Number(r.deposit_amount).toFixed(2)} ${r.deposit_status === "Paid" ? "paid" : "pending"}`
                              : `Deposit ${r.deposit_status || "Unpaid"}`}
                          {r.refundable_deposit_waived ? " · Refundable deposit waived" : ""}
                          {r.deposit_notes ? ` · ${r.deposit_notes}` : ""}
                        </p>
                      )}
                      {r.special_requests && <p className="font-body text-xs text-muted-foreground mt-1 italic">"{r.special_requests}"</p>}
                      {profile && (profile.dietary_restrictions?.length > 0 || profile.favorite_dishes) && (
                        <div className="mt-2 pt-2 border-t border-border space-y-1.5">
                          {profile.dietary_restrictions?.length > 0 && (
                            <div className="flex items-start gap-1.5 flex-wrap">
                              <Salad className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              {profile.dietary_restrictions.map(d => (
                                <span key={d} className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700">{d}</span>
                              ))}
                            </div>
                          )}
                          {profile.favorite_dishes && (
                            <div className="flex items-start gap-1.5">
                              <Heart className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                              <span className="font-body text-xs text-muted-foreground">{profile.favorite_dishes}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={r.status || "Pending"} />
                      <SelectDropdown value={r.status || "Pending"} onChange={v => updateResStatus(r.id, v)} options={STATUSES.map(s => ({ value: s, label: s }))} />
                      <button onClick={() => setEditingRes(r)} className="p-1.5 hover:text-primary transition-colors shrink-0" aria-label="Edit reservation"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setEmailingRes(r)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-body font-medium border border-primary/40 text-primary hover:bg-primary/5 transition-colors shrink-0" aria-label="Email guest"><Mail className="w-3.5 h-3.5" />Email</button>
                      <button onClick={() => handleResendConfirmation(r)} disabled={resendingId === r.id} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-body font-medium border border-border hover:bg-muted transition-colors shrink-0 disabled:opacity-50" aria-label="Resend confirmation email">
                        {resendingId === r.id ? <span className="w-3.5 h-3.5 border-2 border-muted-foreground/40 border-t-foreground rounded-full animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                        Resend
                      </button>
                      {(Number(r.party_size) > 25 || Number(r.deposit_amount) > 0) && r.deposit_status !== "Paid" && (
                        <button onClick={() => setFeeReservation(r)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-body font-medium border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors shrink-0" aria-label="Collect large party fees">
                          Collect fees
                        </button>
                      )}
                      <button onClick={() => setRsvpOpen(rsvpOpen === r.id ? null : r.id)} className="px-3 py-1.5 rounded-lg text-xs font-body font-medium border border-border hover:bg-muted transition-colors shrink-0">RSVP</button>
                      </div>
                      {rsvpOpen === r.id && <ReservationRsvpPanel reservation={r} />}
                      </div>
                      );
                })}
                {reservations.length === 0 && (
                  <div className="text-center py-20">
                    <CalendarDays className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                    <p className="font-body text-muted-foreground">No reservations yet.</p>
                  </div>
                )}
                {editingRes && (
                  <ReservationEditModal
                    reservation={editingRes}
                    onSaved={(updated) => {
                      setReservations(prev => prev.map(r => r.id === updated.id ? updated : r));
                      setEditingRes(null);
                      toast.success("Reservation updated");
                    }}
                    onClose={() => setEditingRes(null)}
                  />
                )}
                {emailingRes && (
                  <ReservationEmailModal reservation={emailingRes} onClose={() => setEmailingRes(null)} />
                )}
                {feeReservation && (
                  <CollectLargePartyFeesModal
                    reservation={feeReservation}
                    onClose={() => setFeeReservation(null)}
                    onUpdated={async () => {
                      const rows = await base44.entities.Reservation.list("-created_date", 100);
                      setReservations(rows);
                    }}
                  />
                )}
              </motion.div>
            )}

            {tab === "Calendar" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ minHeight: 600 }} className="flex flex-col">
                <ReservationsCalendarView reservations={reservations} loading={loading} />
              </motion.div>
            )}

            {tab === "Ticketed Events" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <EventsTab />
              </motion.div>
            )}

            {tab === "Inquiries" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <EventInquiriesTab />
              </motion.div>
            )}

            {tab === "Talent" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <EventTalentTab />
              </motion.div>
            )}

            {tab === "Add-Ons" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <EventAddOnsTab />
              </motion.div>
            )}

            {tab === "Staff Roster" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ minHeight: 600 }} className="flex flex-col">
                <StaffRosterTab />
              </motion.div>
            )}

            {tab === "Floor Plan" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <TableManagementTab />
              </motion.div>
            )}

            {tab === "Table QR Plaques" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <PrintableTableNumberPlaques />
              </motion.div>
            )}

            {tab === "Banquet Events" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <BanquetEvents />
              </motion.div>
            )}

            {tab === "Inventory" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <InventoryAdminTab />
              </motion.div>
            )}

            {tab === "Gift Cards" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                  {[
                    { label: "Total Issued", value: giftCards.length, color: "bg-purple-500" },
                    { label: "Active", value: giftCards.filter(g => g.status === "Active").length, color: "bg-green-500" },
                    { label: "Redeemed", value: giftCards.filter(g => g.status === "Redeemed").length, color: "bg-blue-500" },
                  ].map(s => <StatCard key={s.label} icon={Gift} {...s} />)}
                </div>
                {giftCards.map(g => (
                  <div key={g.id} className="bg-card border border-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <span className="font-heading text-lg font-bold text-primary tracking-widest">{g.code}</span>
                        <span className="font-heading text-base font-semibold">${Number(g.amount).toFixed(2)}</span>
                      </div>
                      <p className="font-body text-sm text-muted-foreground">From: {g.purchaser_name} ({g.purchaser_email})</p>
                      {g.recipient_name && <p className="font-body text-sm text-muted-foreground">To: {g.recipient_name} ({g.recipient_email})</p>}
                      {g.status === "Redeemed" && g.redeemed_at && (
                        <p className="font-body text-xs text-muted-foreground mt-1">Redeemed: {new Date(g.redeemed_at).toLocaleDateString()}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={g.status || "Pending Payment"} />
                      <SelectDropdown value={g.status || "Pending Payment"} onChange={v => updateGiftCardStatus(g.id, v)} options={GIFT_STATUSES.map(s => ({ value: s, label: s }))} />
                    </div>
                  </div>
                ))}
                {giftCards.length === 0 && (
                  <div className="text-center py-20">
                    <Gift className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                    <p className="font-body text-muted-foreground">No gift cards yet.</p>
                    <a href="/gift-cards" className="font-body text-sm text-primary hover:underline mt-2 block">View public gift card page →</a>
                  </div>
                )}
              </motion.div>
            )}

            {tab === "Guest Profiles" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <GuestProfilesTab />
              </motion.div>
            )}

            {tab === "NPS Feedback" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <GuestFeedbackTab />
              </motion.div>
            )}

            {tab === "Feedback" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <FeedbackManagementTab />
              </motion.div>
            )}

            {tab === "Scorecards" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <PromotionScorecardsTab />
              </motion.div>
            )}

            {tab === "Vendor Payments" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <VendorPaymentsTab />
              </motion.div>
            )}

            {tab === "P&L Summary" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <PnlSummaryTab />
              </motion.div>
            )}

            {tab === "Loyalty" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <LoyaltyAdminTab />
              </motion.div>
            )}

            {tab === "Referrals" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ReferralsSnapshotTab />
              </motion.div>
            )}

            {tab === "Chef Highlights" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <FeaturedDishesTab />
              </motion.div>
            )}

            {tab === "Team Members" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <TeamMembersTab />
              </motion.div>
            )}

            {tab === "Gallery" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <GalleryAdminTab />
              </motion.div>
            )}

            {tab === "Instagram" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <InstagramPostsTab />
              </motion.div>
            )}

            {tab === "LinkedIn" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <LinkedInEventsTab />
              </motion.div>
            )}

            {tab === "Promotions" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <PromotionsTab />
              </motion.div>
            )}

            {tab === "Social Posts" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <SocialPostsTab />
              </motion.div>
            )}

            {tab === "Email Marketing" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="bg-card border border-border rounded-2xl p-10 text-center">
                <h3 className="font-heading text-lg font-semibold mb-2">Email Marketing</h3>
                <p className="font-body text-sm text-muted-foreground mb-6 max-w-md mx-auto">
                  Create campaigns and send them to subscribers, past guests, VIPs, or your loyalty members.
                </p>
                <a href="/email-marketing" className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium hover:opacity-90">
                  Open Email Marketing
                </a>
              </motion.div>
            )}

            {tab === "SEO" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <SeoTab />
              </motion.div>
            )}

            {tab === "Ads" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <AdsRecommendationsTab />
              </motion.div>
            )}

            {tab === "Event SEO" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <SeoContentDraftsTab />
              </motion.div>
            )}

            {tab === "GBP Posts" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <GbpPostsTab />
              </motion.div>
            )}

            {tab === "Job Listings" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <CareersTab />
              </motion.div>
            )}

            {tab === "Audit Report" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <AuditReportTab />
              </motion.div>
            )}

            {tab === "Payment Events" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <PaymentEventsTab />
              </motion.div>
            )}

            {tab === "Reconciliation" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-8 text-center space-y-4">
                <p className="font-body text-muted-foreground">The Reconciliation Center is a dedicated workspace for matching bank transactions to invoices and vendor payments.</p>
                <a href="/reconciliation" className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-primary-foreground rounded-full font-body text-sm font-medium">
                  Open Reconciliation Center →
                </a>
              </motion.div>
            )}

            {tab === "Changelog" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <ChangeLogAdmin />
              </motion.div>
            )}

            {tab === "Profile" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="max-w-2xl space-y-6">
                <div className="bg-card border border-border rounded-2xl p-6">
                  <h3 className="font-heading text-lg font-semibold mb-4">Account Settings</h3>
                  <div className="space-y-4">
                    <div>
                      <p className="font-body text-xs text-muted-foreground mb-1">Email</p>
                      <p className="font-body text-sm font-medium">{user?.email}</p>
                    </div>
                    <div>
                      <p className="font-body text-xs text-muted-foreground mb-1">Full Name</p>
                      <p className="font-body text-sm font-medium">{user?.full_name}</p>
                    </div>
                    <div>
                      <p className="font-body text-xs text-muted-foreground mb-1">Role</p>
                      <p className="font-body text-sm font-medium capitalize">{user?.role}</p>
                    </div>
                  </div>
                </div>

                <InviteUserPanel />

                <div className="bg-red-50 border border-red-200 rounded-2xl p-6">
                  <h4 className="font-heading text-lg font-semibold text-red-900 mb-2">Danger Zone</h4>
                  <p className="font-body text-sm text-red-800 mb-4">This action cannot be undone. Your account and all associated data will be permanently deleted.</p>
                  <button
                    onClick={() => {
                      if (confirm("Are you absolutely sure? This will permanently delete your account.")) {
                        toast.success("Account deletion requested. Contact support to confirm.");
                      }
                    }}
                    className="px-6 py-2.5 bg-red-600 text-white rounded-lg font-body text-sm font-semibold hover:bg-red-700 transition-colors"
                  >
                    Delete Account
                  </button>
                </div>
              </motion.div>
            )}
          </>
        )}
      </div>
    </div>
  );
}