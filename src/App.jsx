

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowRight, BadgeCheck, Building2, CheckCircle2, ChevronDown,
  CircleHelp, ClipboardList, FilePlus2, HardHat, LayoutDashboard, LogIn,
  LogOut, Menu, MessageSquare, Package, Plus, Search, ShieldCheck, Truck,
  UserRound, X, RefreshCw, FileSpreadsheet, Sun, Moon
} from "lucide-react";
import { hasSupabaseConfig, supabase } from "./lib/supabase";
import "./app.css";
import PublicMarketplaceHome from "./components/PublicMarketplaceHome";
import WorkspaceErrorBoundary from "./components/WorkspaceErrorBoundary";
import CookieConsent from "./components/CookieConsent";
const MessagingPanel = lazy(() => import("./MessagingPanel"));
const CompanyManagement = lazy(() => import("./components/CompanyManagement"));
const CompanyGovernance = lazy(() => import("./components/CompanyGovernance"));
const Dealbook = lazy(() => import("./components/Dealbook"));
const SubscriptionCenter = lazy(() => import("./components/SubscriptionCenter"));
const SuperAdminDashboard = lazy(() => import("./components/SuperAdminDashboard"));
import "./oreconnect-home.css";
import "./oreconnect-design.css";
import "./oreconnect-shipx.css";
import "./oreconnect-typography.css";
import "./oreconnect-text-contrast.css";
import "./oreconnect-redesign.css";
import "./oreconnect-theme.css";

const BUSINESS_TYPES = [
  ["mine_operator", "Mine operator"],
  ["mining_contractor", "Mining contractor"],
  ["equipment_supplier", "Equipment supplier"],
  ["consumables_supplier", "Consumables supplier"],
  ["logistics_provider", "Logistics provider"],
  ["assay_lab", "Assay laboratory"],
  ["professional_services", "Professional services"],
  ["rental_provider", "Equipment rental provider"],
  ["buyer_offtaker", "Buyer / offtaker"],
  ["other", "Other mining business"],
];

const CATEGORIES = [
  ["equipment", "Equipment & machinery"],
  ["supplies", "PPE & consumables"],
  ["logistics", "Transport & logistics"],
  ["services", "Mining services"],
  ["rentals", "Equipment rentals"],
];

const money = (amount, currency = "USD") => {
  if (amount === null || amount === undefined || amount === "") return "Price on request";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(amount));
};

const niceDate = (value) => value ? new Date(value).toLocaleDateString() : "Not specified";
const messageOf = (error) => error?.message || "Something went wrong. Please try again.";
const companyLabel = (company) => company?.trading_name || company?.legal_name || "Mining business";
const statusLabel = (value) => (value || "unknown").replaceAll("_", " ");

function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem("oreconnect-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [pendingInvitations, setPendingInvitations] = useState([]);
  const [activeCompanyId, setActiveCompanyId] = useState("");
  const [listings, setListings] = useState([]);
  const [rfqs, setRfqs] = useState([]);
  const [publicLoadErrors, setPublicLoadErrors] = useState({});
  const [quotes, setQuotes] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderEvents, setOrderEvents] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [tab, setTab] = useState("overview");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ type: "", text: "" });
  const [authMode, setAuthMode] = useState("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [confirmationPending, setConfirmationPending] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [showCompany, setShowCompany] = useState(false);
  const [showListing, setShowListing] = useState(false);
  const [showRfq, setShowRfq] = useState(false);
  const [listingCategory, setListingCategory] = useState("equipment");
  const [rfqCategory, setRfqCategory] = useState("equipment");
  const [showQuote, setShowQuote] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [focusConversationId, setFocusConversationId] = useState("");
  const [viewingCompanyId, setViewingCompanyId] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("oreconnect-theme", theme);
    } catch {
      // Theme remains available for this session when storage is unavailable.
    }
  }, [theme]);

  useEffect(() => {
    if (!mobileNav) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMobileNav(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileNav]);

  const activeCompany = useMemo(
    () => companies.find((item) => item.id === activeCompanyId) || companies[0] || null,
    [companies, activeCompanyId]
  );

  const flash = (text, type = "success") => {
    setNotice({ text, type });
    window.setTimeout(() => setNotice({ text: "", type: "" }), 5500);
  };

  const startCompanyChat = async (otherCompanyId, listingId = null) => {
    if (!session?.user?.id) {
      setAuthMode("signin"); setConfirmationPending(false); setShowAuth(true); return;
    }
    if (!activeCompany?.id) {
      flash("Create or join a company workspace before contacting another business.", "error");
      setShowCompany(true); return;
    }
    if (!otherCompanyId || otherCompanyId === activeCompany.id) {
      flash("Choose another company to start a conversation.", "error"); return;
    }
    try {
      const { data, error } = await supabase.rpc("start_company_conversation", {
        p_my_company_id: activeCompany.id, p_other_company_id: otherCompanyId, p_listing_id: listingId,
      });
      if (error) throw error;
      setFocusConversationId(data); setTab("messages");
      flash("Conversation ready. Send your first message.");
    } catch (error) { flash(messageOf(error), "error"); }
  };

  const loadPublic = useCallback(async () => {
    const [companyResult, listingResult, rfqResult] = await Promise.all([
      supabase.from("companies")
        .select("id,legal_name,trading_name,business_type,country_code,province,city,address,registration_number,description,website,logo_path,cover_path,verification_status,created_at")
        .eq("is_active", true).order("created_at", { ascending: false }).limit(60),
      supabase.from("listings")
        .select("id,company_id,category,title,description,price,currency,quantity,unit,location,status,created_at,companies!listings_company_id_fkey(id,legal_name,trading_name,business_type,city,province,verification_status)")
        .eq("status", "published").order("created_at", { ascending: false }).limit(60),
      supabase.from("rfqs")
        .select("id,buyer_company_id,category,title,description,quantity,unit,delivery_location,required_by,budget_min,budget_max,currency,status,created_at,companies!rfqs_buyer_company_id_fkey(id,legal_name,trading_name,city,province,verification_status)")
        .eq("visibility", "public").in("status", ["open", "under_review"])
        .order("created_at", { ascending: false }).limit(60),
    ]);

    setPublicLoadErrors({
      companies: companyResult.error?.message || "",
      listings: listingResult.error?.message || "",
      rfqs: rfqResult.error?.message || "",
    });

    if (!companyResult.error) {
      const companiesData = companyResult.data || [];
      const companyIds = companiesData.map((company) => company.id);
      const [mediaResult, contactsResult] = companyIds.length ? await Promise.all([
        supabase.from("company_media")
          .select("id,company_id,storage_path,caption,alt_text,display_order")
          .in("company_id", companyIds).order("display_order").limit(240),
        supabase.rpc("list_visible_company_contacts", { p_company_ids: companyIds }),
      ]) : [{ data: [] }, { data: [] }];
      const media = mediaResult.data || [];
      const contacts = contactsResult.data || [];
      setDirectory(companiesData.map((company) => ({
        ...company,
        gallery: media.filter((item) => item.company_id === company.id),
        public_contact: contacts.find((contact) => contact.company_id === company.id) || null,
      })));

    }
    if (!listingResult.error) setListings(listingResult.data || []);
    if (!rfqResult.error) setRfqs(rfqResult.data || []);
    if (companyResult.error) flash(`Company directory could not be loaded: ${messageOf(companyResult.error)}`, "error");
    if (listingResult.error) flash(`Marketplace listings could not be loaded: ${messageOf(listingResult.error)}`, "error");
    if (rfqResult.error) flash(`Procurement requests could not be loaded: ${messageOf(rfqResult.error)}`, "error");
  }, []);

  const loadPrivate = useCallback(async (userId) => {
    if (!userId) return;

    const [profileResult, memberResult, invitationResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("company_members")
        .select("company_id,role,status,companies(id,legal_name,trading_name,registration_number,business_type,country_code,province,city,address,description,website,logo_path,cover_path,verification_status,is_active)")
        .eq("user_id", userId).eq("status", "active"),
      supabase.from("company_members")
        .select("id,company_id,role,status,companies(legal_name,trading_name)")
        .eq("user_id", userId).eq("status", "invited"),
    ]);

    if (!profileResult.error) setProfile(profileResult.data);
    if (!invitationResult.error) setPendingInvitations(invitationResult.data || []);

    if (!memberResult.error) {
      const nextCompanies = (memberResult.data || []).map((row) => ({
        ...row.companies,
        member_role: row.role,
      }));

      setCompanies(nextCompanies);
      setActiveCompanyId((current) =>
        nextCompanies.some((c) => c.id === current)
          ? current
          : nextCompanies[0]?.id || ""
      );
    }
  }, []);

  // Refresh company records through the membership query, not the public
  // Directory's latest-60 query. This guarantees every Workspace company is
  // refreshed even when it is not currently in the public Directory results.
  const refreshCompanyData = useCallback(async () => {
    if (!session?.user?.id) return;
    await loadPrivate(session.user.id);
    await loadPublic();
  }, [session?.user?.id, loadPrivate, loadPublic]);

  // Keep Directory and Workspace synchronized whenever the canonical
  // companies row changes (including cover_path/profile image changes).
  const companyIdsKey = companies.map((company) => company.id).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!session?.user?.id || !companyIdsKey) return undefined;

    const companyIds = companyIdsKey.split(',');
    let channel = supabase.channel(`company-profile-sync-${session.user.id}`);

    companyIds.forEach((companyId) => {
      channel = channel.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'companies', filter: `id=eq.${companyId}` },
        (payload) => {
          const updatedCompany = payload.new;
          if (!updatedCompany?.id) return;

          setCompanies((current) => current.map((company) =>
            company.id === updatedCompany.id
              ? { ...company, ...updatedCompany, member_role: company.member_role }
              : company
          ));
          setDirectory((current) => current.map((company) =>
            company.id === updatedCompany.id ? { ...company, ...updatedCompany } : company
          ));
        }
      );
    });

    channel.subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session?.user?.id, companyIdsKey]);

  const loadWorkspace = useCallback(async () => {
    if (!session?.user?.id) return;

    const companyIds = companies.map((company) => company.id);

    if (!companyIds.length) {
      setQuotes([]);
      setOrders([]);
      setOrderEvents([]);
      return;
    }

    const [supplierQuoteResult, ownRfqResult, orderResult] = await Promise.all([
      supabase.from("quotes")
        .select("id,rfq_id,supplier_company_id,amount,currency,lead_time_days,validity_until,notes,status,created_at,rfqs(id,title,buyer_company_id,category)")
        .in("supplier_company_id", companyIds)
        .order("created_at", { ascending: false }).limit(80),
      supabase.from("rfqs").select("id").in("buyer_company_id", companyIds),
      supabase.from("orders")
        .select("id,rfq_id,quote_id,buyer_company_id,supplier_company_id,amount,currency,status,created_at")
        .or(`buyer_company_id.in.(${companyIds.join(",")}),supplier_company_id.in.(${companyIds.join(",")})`)
        .order("created_at", { ascending: false }).limit(80),
    ]);

    let buyerQuotes = [];
    const ownRfqIds = (ownRfqResult.data || []).map((row) => row.id);

    if (ownRfqIds.length) {
      const buyerQuoteResult = await supabase.from("quotes")
        .select("id,rfq_id,supplier_company_id,amount,currency,lead_time_days,validity_until,notes,status,created_at,rfqs(id,title,buyer_company_id,category)")
        .in("rfq_id", ownRfqIds)
        .order("created_at", { ascending: false }).limit(80);

      if (!buyerQuoteResult.error) buyerQuotes = buyerQuoteResult.data || [];
    }

    if (!supplierQuoteResult.error) {
      const merged = new Map();
      [...(supplierQuoteResult.data || []), ...buyerQuotes].forEach((quote) =>
        merged.set(quote.id, quote)
      );
      setQuotes([...merged.values()]);
    }

    if (!orderResult.error) {
      const loadedOrders = orderResult.data || [];
      setOrders(loadedOrders);
      if (loadedOrders.length) {
        const eventResult = await supabase.from("order_events")
          .select("id,order_id,actor_id,event_type,note,created_at")
          .in("order_id", loadedOrders.map((order) => order.id))
          .order("created_at", { ascending: true });
        if (!eventResult.error) setOrderEvents(eventResult.data || []);
      } else setOrderEvents([]);
    }
  }, [session, companies]);

  useEffect(() => {
    if (!hasSupabaseConfig) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;

      setSession(data.session);

      if (data.session?.user) {
        const adminCheck = await supabase.rpc("is_platform_admin");
        if (mounted) setIsPlatformAdmin(!adminCheck.error && adminCheck.data === true);
        await loadPrivate(data.session.user.id);
      } else {
        setIsPlatformAdmin(false);
      }

      await loadPublic();

      if (mounted) setLoading(false);
    }).catch(() => mounted && setLoading(false));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);

      if (nextSession?.user) {
        Promise.resolve().then(async () => {
          const adminCheck = await supabase.rpc("is_platform_admin");
          setIsPlatformAdmin(!adminCheck.error && adminCheck.data === true);
          await loadPrivate(nextSession.user.id);
        });
      } else {
        setIsPlatformAdmin(false);
        setProfile(null);
        setCompanies([]);
        setActiveCompanyId("");
        setQuotes([]);
        setOrders([]);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadPrivate, loadPublic]);

  useEffect(() => {
    if (session && companies.length) loadWorkspace();
  }, [session, companies, loadWorkspace]);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      flash(messageOf(error), "error");
    } else {
      flash("You have signed out.");
      setTab("overview");
      setMobileNav(false);
    }
  };

  // SIGNUP AND SIGN-IN
  const handleAuth = async (event) => {
    event.preventDefault();
    setBusy(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");

    // Keep the signup modal open when email confirmation is required.
    let keepAuthOpen = false;

    try {
      if (authMode === "signup") {
        const fullName = String(form.get("full_name") || "").trim();

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: "https://ore-connect-liart.vercel.app",
          },
        });

        if (error) throw error;

        if (data.session) {
          setSession(data.session);
          const adminCheck = await supabase.rpc("is_platform_admin");
          setIsPlatformAdmin(!adminCheck.error && adminCheck.data === true);
          await loadPrivate(data.user.id);
          setConfirmationPending(false);
          flash("Account created. Welcome to OreConnect.");
        } else {
          setAuthEmail(email);
          setConfirmationPending(true);
          keepAuthOpen = true;

          flash(
            "Account created. Check your email to confirm your address. You can resend the confirmation from this screen.",
            "info"
          );
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        setSession(data.session);
        const adminCheck = await supabase.rpc("is_platform_admin");
        setIsPlatformAdmin(!adminCheck.error && adminCheck.data === true);
        await loadPrivate(data.user.id);
        setConfirmationPending(false);
        flash("Welcome back.");
      }

      if (!keepAuthOpen) setShowAuth(false);
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  // RESEND CONFIRMATION EMAIL
  const resendConfirmation = async () => {
    const email = authEmail.trim();

    if (!email) {
      return flash("Enter your email address first.", "error");
    }

    setBusy(true);

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: "https://ore-connect-liart.vercel.app",
        },
      });

      if (error) throw error;

      flash(
        "If this address has an unconfirmed OreConnect account, a fresh confirmation email has been sent. Check your inbox and spam folder.",
        "info"
      );
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const createCompany = async (event) => {
    event.preventDefault();
    setBusy(true);

    const form = new FormData(event.currentTarget);

    try {
      const args = {
        p_legal_name: String(form.get("legal_name")).trim(),
        p_trading_name: String(form.get("trading_name") || "").trim() || null,
        p_business_type: String(form.get("business_type")),
        p_country_code: String(form.get("country_code") || "ZW").toUpperCase(),
        p_province: String(form.get("province") || "").trim() || null,
        p_city: String(form.get("city") || "").trim() || null,
        p_description: String(form.get("description") || "").trim() || null,
      };

      const { error } = await supabase.rpc("create_company", args);
      if (error) throw error;

      await loadPrivate(session.user.id);
      await loadPublic();
      setShowCompany(false);

      flash("Company profile created. It will appear as unverified until the OreConnect team reviews it.");
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const createListing = async (event) => {
    event.preventDefault();

    if (!activeCompany) {
      return flash("Create or select a company first.", "error");
    }

    setBusy(true);

    const form = new FormData(event.currentTarget);
    const rawPrice = String(form.get("price") || "").trim();
    const rawQuantity = String(form.get("quantity") || "").trim();

    const payload = {
      company_id: activeCompany.id,
      created_by: session.user.id,
      category: String(form.get("category")),
      title: String(form.get("title")).trim(),
      description: String(form.get("description") || "").trim() || null,
      price: rawPrice ? Number(rawPrice) : null,
      currency: String(form.get("currency") || "USD"),
      quantity: rawQuantity ? Number(rawQuantity) : null,
      unit: String(form.get("unit") || "").trim() || null,
      location: String(form.get("location") || "").trim() || null,
      status: "draft",
    };

    try {
      const { error } = await supabase.from("listings").insert(payload);
      if (error) throw error;

      setShowListing(false);
      flash("Listing saved as a draft. It can be published after your company is verified.");
      await loadPublic();
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const createRfq = async (event) => {
    event.preventDefault();

    if (!activeCompany) {
      return flash("Create or select a company first.", "error");
    }

    setBusy(true);

    const form = new FormData(event.currentTarget);
    const min = String(form.get("budget_min") || "").trim();
    const max = String(form.get("budget_max") || "").trim();
    const qty = String(form.get("quantity") || "").trim();

    const payload = {
      buyer_company_id: activeCompany.id,
      created_by: session.user.id,
      category: String(form.get("category")),
      title: String(form.get("title")).trim(),
      description: String(form.get("description")).trim(),
      quantity: qty ? Number(qty) : null,
      unit: String(form.get("unit") || "").trim() || null,
      delivery_location: String(form.get("delivery_location") || "").trim() || null,
      required_by: String(form.get("required_by") || "") || null,
      budget_min: min ? Number(min) : null,
      budget_max: max ? Number(max) : null,
      currency: String(form.get("currency") || "USD"),
      visibility: "public",
      status: "open",
    };

    try {
      const { error } = await supabase.from("rfqs").insert(payload);
      if (error) throw error;

      setShowRfq(false);
      flash("Request for quotation published.");
      await loadPublic();
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const submitQuote = async (event) => {
    event.preventDefault();

    if (!activeCompany || !showQuote) return;

    setBusy(true);

    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));

    try {
      const { error } = await supabase.from("quotes").insert({
        rfq_id: showQuote.id,
        supplier_company_id: activeCompany.id,
        created_by: session.user.id,
        amount,
        currency: String(form.get("currency") || "USD"),
        lead_time_days: form.get("lead_time_days")
          ? Number(form.get("lead_time_days"))
          : null,
        validity_until: String(form.get("validity_until") || "") || null,
        notes: String(form.get("notes") || "").trim() || null,
        status: "submitted",
      });

      if (error) throw error;

      setShowQuote(null);
      flash("Your quotation has been submitted.");
      await loadWorkspace();
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const respondToQuote = async (quoteId, decision) => {
    const label = decision === "shortlisted" ? "shortlist" : "reject";
    if (!window.confirm(`Are you sure you want to ${label} this quotation?`)) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("respond_to_quote", {
        p_quote_id: quoteId,
        p_decision: decision,
      });
      if (error) throw error;
      flash(decision === "shortlisted" ? "Quotation shortlisted." : "Quotation rejected.");
      await loadWorkspace();
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const updateOrderStatus = async (orderId, nextStatus) => {
    const note = window.prompt("Add an optional note for the order history:", "");
    if (note === null) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_order_status", {
        p_order_id: orderId,
        p_new_status: nextStatus,
        p_note: note.trim() || null,
      });
      if (error) throw error;
      flash(`Order updated: ${nextStatus.replaceAll("_", " ")}.`);
      await loadWorkspace();
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const updateRfqStatus = async (rfqId, status) => {
    if (!window.confirm(`Change this request status to ${status.replaceAll("_", " ")}?`)) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("rfqs")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", rfqId)
        .eq("buyer_company_id", activeCompany.id);
      if (error) throw error;
      flash("Request status updated.");
      await Promise.all([loadPublic(), loadWorkspace()]);
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const acceptQuote = async (quoteId) => {
    if (!window.confirm("Accept this quotation and create an order record? No payment or escrow will be taken.")) {
      return;
    }

    setBusy(true);

    try {
      const { data, error } = await supabase.rpc("accept_quote", {
        p_quote_id: quoteId,
      });

      if (error) throw error;

      flash(`Quotation accepted. Order ${String(data).slice(0, 8)} created. No payment was processed.`);
      await Promise.all([loadWorkspace(), loadPublic()]);
    } catch (error) {
      flash(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const markNotificationRead = async (id) => {
    await supabase.from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id);
  };

  const filteredCompanies = directory.filter((company) => {
    const text = `${companyLabel(company)} ${company.business_type} ${company.city || ""} ${company.province || ""} ${company.description || ""}`.toLowerCase();

    const categoryTypes = {
      equipment: ["equipment_supplier"],
      supplies: ["consumables_supplier"],
      logistics: ["logistics_provider"],
      services: ["professional_services", "assay_lab", "mining_contractor"],
      rentals: ["rental_provider"],
    };

    const typesForCategory = categoryTypes[categoryFilter];

    return text.includes(query.toLowerCase()) &&
      (!categoryFilter || !typesForCategory || typesForCategory.includes(company.business_type));
  });

  const filteredListings = listings.filter((item) => {
    const text = `${item.title} ${item.description || ""} ${item.companies?.trading_name || ""} ${item.companies?.legal_name || ""} ${item.location || ""} ${item.companies?.city || ""} ${item.companies?.province || ""}`.toLowerCase();

    return text.includes(query.toLowerCase()) &&
      (!categoryFilter || item.category === categoryFilter);
  });

  const filteredRfqs = rfqs.filter((item) => {
    const text = `${item.title} ${item.description || ""} ${item.companies?.trading_name || ""} ${item.companies?.legal_name || ""} ${item.delivery_location || ""} ${item.companies?.city || ""} ${item.companies?.province || ""}`.toLowerCase();

    return text.includes(query.toLowerCase()) &&
      (!categoryFilter || item.category === categoryFilter);
  });

  if (!hasSupabaseConfig) return <ConfigScreen />;

  if (loading) {
    return (
      <div className="loading-screen">
        <img className="brand-logo" src="/oreconnect-logo.png" alt="OreConnect" />
        <p>Loading OreConnect…</p>
      </div>
    );
  }

  const navItems = [
    ["overview", "Overview", LayoutDashboard],
    ["directory", "Company directory", Building2],
    ["listings", "Marketplace listings", Package],
    ["rfqs", "Requests for quotation", ClipboardList],
    ["messages", "Messages", MessageSquare],
    ["workspace", "My workspace", Activity],
    ["dealbook", "Dealbook", FileSpreadsheet],
    ["subscriptions", "Subscriptions", ShieldCheck],
    ...(isPlatformAdmin ? [["super_admin", "Super Admin", ShieldCheck]] : []),
  ];

  return (
    <div className={`app-shell ${session ? "authenticated" : "public-mode"}`} data-theme={theme}>
      <header className="topbar">
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setTab("overview");
            setMobileNav(false);
          }}
        >
          <img className="brand-logo" src="/oreconnect-logo.png" alt="" />
          <span>Ore<span>Connect</span></span>
        </a>

        <div className="topbar-right">
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={theme === "dark"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
            <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
          {session ? (
            <>
              {companies.length > 0 && (
                <select
                  className="company-switch"
                  value={activeCompanyId}
                  onChange={(e) => setActiveCompanyId(e.target.value)}
                  aria-label="Active company"
                >
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {companyLabel(company)}
                    </option>
                  ))}
                </select>
              )}

              <span className="user-chip">
                <UserRound size={15} />
                {profile?.full_name || session.user.email}
              </span>

            </>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => {
                setAuthMode("signin");
                setShowAuth(true);
              }}
            >
              Sign in <LogIn size={16} />
            </button>
          )}

          {session && (
            <button
              className="icon-btn mobile-menu"
              type="button"
              onClick={() => setMobileNav((open) => !open)}
              aria-label={mobileNav ? "Close navigation" : "Open navigation"}
              aria-expanded={mobileNav}
              aria-controls="oreconnect-primary-navigation"
            >
              {mobileNav ? <X /> : <Menu />}
            </button>
          )}
        </div>
      </header>

      <div className="app-body">
        <aside
          id="oreconnect-primary-navigation"
          className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}
          aria-label="Primary navigation"
        >
          <div className="sidebar-label">WORKSPACE</div>

          {navItems.map(([id, label, Icon]) => (
            <button
              key={id}
              className={`nav-link ${tab === id ? "active" : ""}`}
              onClick={() => {
                setTab(id);
                setMobileNav(false);
              }}
            >
              <Icon size={18} />
              {label}
              {id === "workspace" && orders.length > 0 && (
                <span className="nav-count">{orders.length}</span>
              )}
            </button>
          ))}

          <div className="sidebar-divider" />
          <div className="sidebar-label">YOUR BUSINESS</div>

          <button className="nav-link" onClick={() => { setShowCompany(true); setMobileNav(false); }}>
            <Plus size={18} /> Add a company
          </button>

          {session && (
            <button className="nav-link sidebar-logout" type="button" onClick={signOut}>
              <LogOut size={18} /> Log Out
            </button>
          )}

          <div className="sidebar-card">
            <ShieldCheck size={20} />
            <strong>Trust starts with verification</strong>
            <p>Complete your company profile and submit documents for review.</p>
            <button onClick={() => { setTab("workspace"); setMobileNav(false); }}>
              View verification <ArrowRight size={14} />
            </button>
          </div>

          <p className="sidebar-foot">ORECONNECT · ZIMBABWE</p>
        </aside>

        {session && mobileNav && (
          <button
            className="sidebar-backdrop"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNav(false)}
          />
        )}

        <main className="main-content">
          <div className="mobile-brand-row">
            <span>ORECONNECT / {tab.replaceAll("_", " ")}</span>
          </div>

          {notice.text && (
            <div className={`notice ${notice.type}`}>
              <span>{notice.text}</span>
              <button onClick={() => setNotice({ text: "", type: "" })}>
                <X size={16} />
              </button>
            </div>
          )}

          {session && pendingInvitations.length > 0 && (
            <div className="cm-invitation-banner">
              <div><strong>You have {pendingInvitations.length} company invitation{pendingInvitations.length === 1 ? "" : "s"}.</strong><span>Accept an invitation to access another company workspace.</span></div>
              <button onClick={() => setTab("workspace")}>Review invitations <ArrowRight size={15}/></button>
            </div>
          )}

          {!session ? (
            <PublicMarketplaceHome
              companies={filteredCompanies}
              listings={filteredListings}
              rfqs={filteredRfqs}
              loadErrors={publicLoadErrors}
              query={query}
              setQuery={setQuery}
              categoryFilter={categoryFilter}
              setCategoryFilter={setCategoryFilter}
              onSignIn={() => {
                setAuthMode("signin");
                setConfirmationPending(false);
                setShowAuth(true);
              }}
              onSignUp={() => {
                setAuthMode("signup");
                setConfirmationPending(false);
                setShowAuth(true);
              }}
              onRefresh={loadPublic}
            />
          ) : (
            <>
              {tab === "overview" && (
                <Overview
                  session={session}
                  profile={profile}
                  companies={companies}
                  activeCompany={activeCompany}
                  listings={listings}
                  rfqs={rfqs}
                  orders={orders}
                  onAddCompany={() => setShowCompany(true)}
                  onCreateListing={() => setShowListing(true)}
                  onCreateRfq={() => setShowRfq(true)}
                  onNavigate={setTab}
                />
              )}

              {tab === "directory" && (
                <Directory
                  companies={filteredCompanies}
                  query={query}
                  setQuery={setQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  onRefresh={loadPublic}
                  onMessageCompany={(company) => startCompanyChat(company.id)}
                  onViewCompany={(company) => setViewingCompanyId(company.id)}
                  selectedCompany={directory.find((company) => company.id === viewingCompanyId) || null}
                  onBackToDirectory={() => setViewingCompanyId("")}
                />
              )}

              {tab === "listings" && (
                <ListingsPage
                  listings={filteredListings}
                  query={query}
                  setQuery={setQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  onCreate={() => setShowListing(true)}
                  onRefresh={loadPublic}
                  onMessageListing={(item) => startCompanyChat(item.company_id, item.id)}
                />
              )}

              {tab === "rfqs" && (
                <RfqPage
                  rfqs={filteredRfqs}
                  query={query}
                  setQuery={setQuery}
                  categoryFilter={categoryFilter}
                  setCategoryFilter={setCategoryFilter}
                  onCreate={() => setShowRfq(true)}
                  onQuote={setShowQuote}
                  activeCompany={activeCompany}
                />
              )}

              {tab === "messages" && (
                <div className="page">
                  <PageHeading eyebrow="BUSINESS COMMUNICATION" title="Messages" subtitle="Communicate directly with mining companies, suppliers and service providers." />
                  {activeCompany ? (
                    <Suspense fallback={<div className="loading-inline">Loading messages…</div>}>
                      <MessagingPanel session={session} companies={companies} activeCompany={activeCompany} rfqs={rfqs} quotes={quotes} flash={(text, type) => flash(text, type)} initialConversationId={focusConversationId} />
                    </Suspense>
                  ) : (
                    <div className="panel"><p>Create or join a company workspace to start business conversations.</p><button className="btn btn-primary" onClick={() => setShowCompany(true)}>Add company</button></div>
                  )}
                </div>
              )}

              {tab === "workspace" && (
                <WorkspaceErrorBoundary section="My workspace">
                  <Workspace
                    session={session}
                    profile={profile}
                    companies={companies}
                    activeCompany={activeCompany}
                    quotes={quotes}
                    orders={orders}
                    orderEvents={orderEvents}
                    rfqs={rfqs}
                    onRespondToQuote={respondToQuote}
                    onUpdateOrder={updateOrderStatus}
                    onUpdateRfq={updateRfqStatus}
                    onAddCompany={() => setShowCompany(true)}
                    onAcceptQuote={acceptQuote}
                    onNotice={(type, text) => flash(text, type)}
                    onRefreshCompanies={refreshCompanyData}
                    busy={busy}
                  />
                </WorkspaceErrorBoundary>
              )}
              {tab === "subscriptions" && (
                <Suspense fallback={<div className="loading-state">Loading subscriptions…</div>}>
                  <SubscriptionCenter session={session} company={activeCompany} />
                </Suspense>
              )}

              {tab === "super_admin" && isPlatformAdmin && (
                <Suspense fallback={<div className="loading-state">Loading Super Admin…</div>}>
                  <SuperAdminDashboard onNavigate={setTab} onNotice={(type, text) => flash(text, type)} />
                </Suspense>
              )}

              {tab === "dealbook" && (
                <Suspense fallback={<div className="loading-inline">Loading Dealbook…</div>}>
                  <Dealbook activeCompany={activeCompany} session={session} onNotice={(type, text) => flash(text, type)} />
                </Suspense>
              )}
            </>
          )}
        </main>
      </div>

      {/* AUTHENTICATION MODAL */}
      {showAuth && (
        <Modal
          title={authMode === "signin" ? "Sign in to OreConnect" : "Create your OreConnect account"}
          onClose={() => setShowAuth(false)}
        >
          <form className="form-stack" onSubmit={handleAuth}>
            {authMode === "signup" && (
              <Field label="Full name">
                <input
                  name="full_name"
                  required
                  minLength="2"
                  placeholder="Your full name"
                />
              </Field>
            )}

            <Field label="Email address">
              <input
                name="email"
                type="email"
                required
                placeholder="you@company.com"
                autoComplete="email"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
              />
            </Field>

            <Field label="Password">
              <input
                name="password"
                type="password"
                required
                minLength="8"
                placeholder="At least 8 characters"
                autoComplete={authMode === "signup" ? "new-password" : "current-password"}
              />
            </Field>

            <button className="btn btn-primary btn-wide" disabled={busy}>
              {busy
                ? "Please wait…"
                : authMode === "signin"
                  ? "Sign in"
                  : "Create account"}
            </button>

            <p className="form-switch">
              {authMode === "signin" ? "New to OreConnect?" : "Already registered?"}{" "}
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === "signin" ? "signup" : "signin");
                  setConfirmationPending(false);
                }}
              >
                {authMode === "signin" ? "Create an account" : "Sign in"}
              </button>
            </p>

            {/* RESEND BUTTON ONLY AFTER SIGNUP REQUIRES CONFIRMATION */}
            {authMode === "signup" && confirmationPending && (
              <button
                type="button"
                className="btn btn-secondary btn-wide"
                onClick={resendConfirmation}
                disabled={busy || !authEmail.trim()}
              >
                {busy ? "Please wait…" : "Resend confirmation email"}
              </button>
            )}
          </form>
        </Modal>
      )}

      {showCompany && (
        <Modal title="Register a company" onClose={() => setShowCompany(false)}>
          {!session ? (
            <SignInPrompt
              onClick={() => {
                setShowCompany(false);
                setShowAuth(true);
              }}
            />
          ) : (
            <form className="form-stack" onSubmit={createCompany}>
              <p className="muted small">
                Use the company's registered legal name. Your profile will be marked unverified until reviewed.
              </p>

              <Field label="Legal company name">
                <input name="legal_name" required minLength="2" placeholder="Registered company name" />
              </Field>

              <Field label="Trading name (optional)">
                <input name="trading_name" placeholder="Name customers know you by" />
              </Field>

              <Field label="Business type">
                <select name="business_type" required defaultValue="other">
                  {BUSINESS_TYPES.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>

              <div className="form-grid">
                <Field label="Country code">
                  <input name="country_code" defaultValue="ZW" maxLength="2" required />
                </Field>
                <Field label="Province">
                  <input name="province" placeholder="e.g. Mashonaland West" />
                </Field>
              </div>

              <Field label="City / town">
                <input name="city" placeholder="e.g. Kwekwe" />
              </Field>

              <Field label="Business description">
                <textarea name="description" rows="3" placeholder="What does your company do in the mining sector?" />
              </Field>

              <button className="btn btn-primary btn-wide" disabled={busy}>
                {busy ? "Creating…" : "Create company profile"}
              </button>
            </form>
          )}
        </Modal>
      )}

      {showListing && (
        <Modal title="Create a marketplace listing" onClose={() => setShowListing(false)}>
          {!activeCompany ? (
            <SignInPrompt
              text="Register a company before creating a listing."
              onClick={() => setShowCompany(true)}
            />
          ) : (
            <form className="form-stack" onSubmit={createListing}>
              <p className="muted small">
                Listings are saved as drafts. Publishing is restricted to verified companies. Mineral trading is not enabled in this first release.
              </p>

              <Field label="Category">
                <select name="category" value={listingCategory} onChange={(event) => setListingCategory(event.target.value)} required>
                  {CATEGORIES.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>

              <Field label="Listing title">
                <input name="title" required minLength="3" placeholder="e.g. 20-ton excavator available for hire" />
              </Field>

              <Field label={listingCategory === "logistics" ? "Transport service details" : "Description"}>
                <textarea
                  name="description"
                  rows="4"
                  placeholder={listingCategory === "logistics"
                    ? "Describe truck types (ADT, rigid tipper, lowbed, etc.), payload capacity, operating routes, materials handled, availability, site access limits and pricing basis."
                    : "Describe specifications, condition, availability and terms."}
                />
              </Field>
              {listingCategory === "logistics" && (
                <p className="muted small">
                  Help miners compare providers: include fleet size, tonnes per load, service areas, collection and delivery routes, and whether rates are per trip, tonne or kilometre.
                </p>
              )}

              <div className="form-grid">
                <Field label="Price (optional)">
                  <input name="price" type="number" min="0" step="0.01" placeholder="0.00" />
                </Field>
                <Field label="Currency">
                  <select name="currency">
                    <option>USD</option>
                    <option>ZiG</option>
                    <option>ZAR</option>
                  </select>
                </Field>
              </div>

              <div className="form-grid">
                <Field label={listingCategory === "logistics" ? "Available fleet / capacity (optional)" : "Quantity (optional)"}>
                  <input name="quantity" type="number" min="0" step="0.01" />
                </Field>
                <Field label="Unit">
                  <input name="unit" placeholder={listingCategory === "logistics" ? "trucks, tonnes per load, trips…" : "units, tonnes, days…"} />
                </Field>
              </div>

              <Field label="Location">
                <input name="location" placeholder="Town / province" />
              </Field>

              <button className="btn btn-primary btn-wide" disabled={busy}>
                {busy ? "Saving…" : "Save as draft"}
              </button>
            </form>
          )}
        </Modal>
      )}

      {showRfq && (
        <Modal title="Create a request for quotation" onClose={() => setShowRfq(false)}>
          {!activeCompany ? (
            <SignInPrompt
              text="Register a company before requesting quotations."
              onClick={() => setShowCompany(true)}
            />
          ) : (
            <form className="form-stack" onSubmit={createRfq}>
              <p className="muted small">
                Describe what your business needs. Public RFQs can be discovered by eligible suppliers.
              </p>

              <Field label="Category">
                <select name="category" value={rfqCategory} onChange={(event) => setRfqCategory(event.target.value)} required>
                  {CATEGORIES.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Field>

              <Field label="Request title">
                <input name="title" required minLength="3" placeholder="e.g. Request for 2 x 30-ton excavators" />
              </Field>

              <Field label={rfqCategory === "logistics" ? "Haulage / transport requirements" : "Requirements"}>
                <textarea
                  name="description"
                  rows="4"
                  required
                  minLength="10"
                  placeholder={rfqCategory === "logistics"
                    ? "State material/load type, estimated tonnage, required truck type and payload, pickup point, destination/route, site access conditions, loading arrangements and delivery schedule."
                    : "Specifications, quality requirements, quantities and commercial terms…"}
                />
              </Field>
              {rfqCategory === "logistics" && (
                <p className="muted small">
                  Include the pickup point and destination in the requirements so transport providers can assess distance, access and pricing accurately.
                </p>
              )}

              <div className="form-grid">
                <Field label={rfqCategory === "logistics" ? "Estimated tonnage / loads" : "Quantity"}>
                  <input name="quantity" type="number" min="0" step="0.01" />
                </Field>
                <Field label="Unit">
                  <input name="unit" placeholder={rfqCategory === "logistics" ? "tonnes, loads, trips…" : "units, tonnes, loads…"} />
                </Field>
              </div>

              <Field label="Delivery location">
                <input name="delivery_location" placeholder="Mine site / town / province" />
              </Field>

              <Field label="Required by">
                <input name="required_by" type="date" />
              </Field>

              <div className="form-grid">
                <Field label="Minimum budget">
                  <input name="budget_min" type="number" min="0" step="0.01" />
                </Field>
                <Field label="Maximum budget">
                  <input name="budget_max" type="number" min="0" step="0.01" />
                </Field>
              </div>

              <Field label="Currency">
                <select name="currency">
                  <option>USD</option>
                  <option>ZiG</option>
                  <option>ZAR</option>
                </select>
              </Field>

              <button className="btn btn-primary btn-wide" disabled={busy}>
                {busy ? "Publishing…" : "Publish RFQ"}
              </button>
            </form>
          )}
        </Modal>
      )}

      {showQuote && (
        <Modal title="Submit a quotation" onClose={() => setShowQuote(null)}>
          {!activeCompany ? (
            <SignInPrompt
              text="Register a supplier company before submitting a quote."
              onClick={() => setShowCompany(true)}
            />
          ) : (
            <form className="form-stack" onSubmit={submitQuote}>
              <div className="quote-context">
                <strong>{showQuote.title}</strong>
                <span>{companyLabel(showQuote.companies)}</span>
              </div>

              <Field label="Your quoted total">
                <input name="amount" type="number" min="0.01" step="0.01" required />
              </Field>

              <Field label="Currency">
                <select name="currency">
                  <option>USD</option>
                  <option>ZiG</option>
                  <option>ZAR</option>
                </select>
              </Field>

              <Field label="Estimated lead time (days)">
                <input name="lead_time_days" type="number" min="1" />
              </Field>

              <Field label="Quote valid until">
                <input name="validity_until" type="date" />
              </Field>

              <Field label="Notes / commercial terms">
                <textarea name="notes" rows="3" placeholder="Delivery, warranty, payment terms, exclusions…" />
              </Field>

              <button className="btn btn-primary btn-wide" disabled={busy}>
                {busy ? "Submitting…" : "Submit quotation"}
              </button>
            </form>
          )}
        </Modal>
      )}
      <footer className="ore-legal-footer">
        <span>© {new Date().getFullYear()} OreConnect</span>
        <nav aria-label="Legal">
          <a href="/legal/privacy.html">Privacy Policy</a>
          <a href="/legal/terms.html">Terms & Conditions</a>
          <button type="button" onClick={() => window.dispatchEvent(new Event("oreconnect:cookie-settings"))}>Cookie settings</button>
        </nav>
      </footer>
      <CookieConsent />
    </div>
  );
}

function ConfigScreen() {
  return (
    <div className="config-screen">
      <div className="config-card">
        <img className="brand-logo" src="/oreconnect-logo.png" alt="OreConnect" />
        <p className="eyebrow">ORECONNECT SETUP</p>
        <h1>Connect your Supabase project</h1>
        <p>
          The frontend is ready, but Vercel has not supplied the required environment variables to this deployment.
        </p>
        <div className="code-note">
          <b>VITE_SUPABASE_URL</b>
          <b>VITE_SUPABASE_ANON_KEY</b>
        </div>
        <p className="muted">
          In Vercel, set both as Config variables for Production, Preview and Development, then redeploy. Use the Supabase project URL and Publishable key only.
        </p>
      </div>
    </div>
  );
}

function PublicHome({
  companies, listings, rfqs, query, setQuery, categoryFilter,
  setCategoryFilter, onSignIn, onSignUp, onRefresh,
}) {
  return (
    <div className="public-home">
      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow light">THE MINING BUSINESS NETWORK</span>
          <h1>Find the right partners.<br /><em>Build stronger mines.</em></h1>
          <p>
            Discover mining companies, equipment suppliers, contractors, logistics providers and professional services in one connected marketplace.
          </p>
          <div className="hero-actions">
            <button className="btn btn-gold" onClick={onSignUp}>
              Join OreConnect <ArrowRight size={17} />
            </button>
            <button className="btn btn-outline-light" onClick={onSignIn}>
              Sign in
            </button>
          </div>
          <div className="hero-proof">
            <span><ShieldCheck size={16} /> Company verification workflow</span>
            <span><MessageSquare size={16} /> RFQs and supplier quotations</span>
          </div>
        </div>

        <div className="hero-art">
          <div className="mine-image" />
          <div className="hero-art-caption">
            <span className="pulse-dot" /> Built for the mining value chain
          </div>
        </div>
      </section>

      <section className="public-search">
        <div>
          <span className="eyebrow">DISCOVER THE ECOSYSTEM</span>
          <h2>What does your operation need?</h2>
        </div>

        <div className="search-controls">
          <div className="search-box">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search companies, services, equipment…"
            />
          </div>

          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </section>

      <section className="public-grid">
        <div className="public-section">
          <SectionHeading label="COMPANIES" title="Mining businesses" action={onRefresh} />
          <div className="company-grid">
            {companies.slice(0, 6).map((company) => (
              <CompanyCard key={company.id} company={company} />
            ))}
            {companies.length === 0 && (
              <Empty text="No matching companies yet. Be among the first to register." />
            )}
          </div>
        </div>

        <div className="public-section">
          <SectionHeading label="MARKETPLACE" title="Recent listings" action={onRefresh} />
          <div className="stack-cards">
            {listings.slice(0, 5).map((item) => (
              <ListingCard key={item.id} item={item} />
            ))}
            {listings.length === 0 && (
              <Empty text="No published listings yet. Listings appear after company verification and approval." />
            )}
          </div>
        </div>

        <div className="public-section">
          <SectionHeading label="PROCUREMENT" title="Open requests" action={onRefresh} />
          <div className="stack-cards">
            {rfqs.slice(0, 5).map((item) => (
              <RfqCard key={item.id} item={item} />
            ))}
            {rfqs.length === 0 && <Empty text="No public requests at the moment." />}
          </div>
        </div>
      </section>

      <div className="public-cta">
        <div>
          <span className="eyebrow light">ONE CONNECTED INDUSTRY</span>
          <h2>Your next mining partner could be here.</h2>
          <p>Create a company profile to discover opportunities and respond to procurement needs.</p>
        </div>
        <button className="btn btn-gold" onClick={onSignUp}>
          Create your account <ArrowRight size={16} />
        </button>
      </div>

      <footer className="public-footer">
        <span>© {new Date().getFullYear()} OreConnect</span>
        <span>Zimbabwe-first mining business ecosystem</span>
        <span>Verification is subject to review. No payments or escrow are currently processed.</span>
      </footer>
    </div>
  );
}

function Overview({
  session, profile, companies, activeCompany, listings, rfqs, orders,
  onAddCompany, onCreateListing, onCreateRfq, onNavigate,
}) {
  const ownListings = listings.filter((item) =>
    companies.some((c) => c.id === item.company_id)
  );

  const ownRfqs = rfqs.filter((item) =>
    companies.some((c) => c.id === item.buyer_company_id)
  );

  return (
    <div className="page">
      <PageHeading
        eyebrow="YOUR ORECONNECT"
        title={`Good to see you${profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.`}
        subtitle="Your mining business activity, all in one place."
      />

      {!activeCompany ? (
        <div className="welcome-panel">
          <div className="welcome-icon"><Building2 size={28} /></div>
          <div>
            <h2>Start by registering your company</h2>
            <p>
              OreConnect is designed around verified business profiles. Register your company to list services, request quotations and connect with suppliers.
            </p>
            <button className="btn btn-primary" onClick={onAddCompany}>
              Register company <ArrowRight size={16} />
            </button>
          </div>
        </div>
      ) : (
        <div className="company-banner">
          <div className="company-avatar"><Building2 size={24} /></div>
          <div className="company-banner-copy">
            <span className="eyebrow">ACTIVE COMPANY</span>
            <h2>{companyLabel(activeCompany)}</h2>
            <p>
              {activeCompany.city || "Location not set"}
              {activeCompany.province ? `, ${activeCompany.province}` : ""}
              {" · "}
              {BUSINESS_TYPES.find(([v]) => v === activeCompany.business_type)?.[1] || activeCompany.business_type}
            </p>
          </div>
          <StatusPill value={activeCompany.verification_status} />
        </div>
      )}

      <div className="metric-grid">
        <Metric label="Your companies" value={companies.length} icon={Building2} />
        <Metric label="Your draft / live listings" value={ownListings.length} icon={Package} />
        <Metric label="Your open RFQs" value={ownRfqs.length} icon={ClipboardList} />
        <Metric label="Your orders" value={orders.length} icon={Activity} />
      </div>

      <div className="section-title-row">
        <div>
          <span className="eyebrow">QUICK ACTIONS</span>
          <h2>Move business forward</h2>
        </div>
      </div>

      <div className="action-grid">
        <ActionCard icon={FilePlus2} title="Create a listing" text="Offer equipment, supplies, transport or mining services." onClick={onCreateListing} />
        <ActionCard icon={ClipboardList} title="Request quotations" text="Tell suppliers what your mine or operation needs." onClick={onCreateRfq} />
        <ActionCard icon={Building2} title="Find a company" text="Discover service providers and other mining businesses." onClick={() => onNavigate("directory")} />
        <ActionCard icon={MessageSquare} title="Manage quotations" text="Review supplier responses and accepted orders." onClick={() => onNavigate("workspace")} />
      </div>

      <div className="notice info">
        <CircleHelp size={18} />
        <span>Listings stay in draft until a company is verified. Mineral buying and selling, payments and escrow are not enabled in this release.</span>
      </div>
    </div>
  );
}

function Directory({ companies, query, setQuery, categoryFilter, setCategoryFilter, onRefresh, onMessageCompany, onViewCompany, selectedCompany, onBackToDirectory }) {
  if (selectedCompany) {
    return <CompanyProfile company={selectedCompany} onBack={onBackToDirectory} onMessage={() => onMessageCompany?.(selectedCompany)} />;
  }
  return (
    <div className="page">
      <PageHeading eyebrow="DISCOVER PARTNERS" title="Company directory" subtitle="Search mining businesses and service providers across the network."
        action={<button className="btn btn-secondary" onClick={onRefresh}><RefreshCw size={15} /> Refresh</button>} />
      <div className="toolbar">
        <div className="search-box"><Search size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by company, service or location…" /></div>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All business types</option>
          {BUSINESS_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div className="company-grid">
        {companies.map((company) => <CompanyCard key={company.id} company={company} onMessage={() => onMessageCompany?.(company)} onView={() => onViewCompany?.(company)} />)}
      </div>
      {companies.length === 0 && <Empty text="No companies match your search. Try another term or clear the filter." />}
    </div>
  );
}

function CompanyProfile({ company, onBack, onMessage }) {
  const type = BUSINESS_TYPES.find(([value]) => value === company.business_type)?.[1] || company.business_type || "Mining business";
  const logoUrl = company.logo_path ? supabase.storage.from("company-media").getPublicUrl(company.logo_path).data.publicUrl : "";
  const coverUrl = company.cover_path ? supabase.storage.from("company-media").getPublicUrl(company.cover_path).data.publicUrl : "";
  const gallery = (company.gallery || []).map((photo) => ({ ...photo, url: supabase.storage.from("company-media").getPublicUrl(photo.storage_path).data.publicUrl }));
  return (
    <div className="page company-profile-page">
      <div className="company-profile-toolbar">
        <button type="button" className="btn btn-secondary btn-small" onClick={onBack}><ArrowRight className="company-back-icon" size={15} /> Back to companies</button>
        <span className="eyebrow">ORECONNECT COMPANY PROFILE</span>
      </div>
      <section className="company-profile-hero">
        <div className={`company-profile-cover ${coverUrl ? "has-cover" : ""}`}
          style={coverUrl ? { backgroundImage: `linear-gradient(90deg, rgba(12,25,19,.88), rgba(12,25,19,.46) 58%, rgba(12,25,19,.18)), url("${coverUrl}")` } : undefined}>
          <div className="company-profile-hero-copy">
            <span className="company-profile-kicker">MINING & INDUSTRIAL NETWORK</span>
            <h1>{companyLabel(company)}</h1>
            <p>{company.city || "Location not specified"}{company.province ? `, ${company.province}` : ""}{company.country_code ? ` · ${company.country_code}` : ""}</p>
            <div className="company-profile-hero-tags"><span>{type}</span><StatusPill value={company.verification_status} /></div>
          </div>
        </div>
        <div className="company-profile-identity">
          <div className="company-profile-logo">{logoUrl ? <img src={logoUrl} alt={`${companyLabel(company)} logo`} /> : <Building2 size={32} />}</div>
          <div className="company-profile-identity-copy"><span className="eyebrow">COMPANY PROFILE</span><strong>{companyLabel(company)}</strong><small>{type}</small></div>
          <button type="button" className="btn btn-primary company-profile-message" onClick={onMessage}><MessageSquare size={16} /> Message company</button>
        </div>
      </section>
      <div className="company-profile-content">
        <section className="panel company-profile-about"><div className="panel-heading"><div><span className="eyebrow">ABOUT THE BUSINESS</span><h2>Company overview</h2></div></div><p>{company.description || "This company has not added a public description yet."}</p></section>
        <section className="panel company-profile-details">
          <div className="panel-heading"><div><span className="eyebrow">BUSINESS INFORMATION</span><h2>Company details</h2></div></div>
          <div className="company-profile-detail-grid">
            <div><span>Business type</span><strong>{type}</strong></div>
            <div><span>Location</span><strong>{[company.city, company.province, company.country_code].filter(Boolean).join(", ") || "Not provided"}</strong></div>
            <div><span>Registration number</span><strong>{company.registration_number || "Not publicly provided"}</strong></div>
            <div><span>Verification</span><strong>{statusLabel(company.verification_status)}</strong></div>
            <div><span>Website</span><strong>{company.website ? <a href={company.website} target="_blank" rel="noreferrer">{company.website}</a> : "Not provided"}</strong></div>
            <div><span>Member since</span><strong>{niceDate(company.created_at)}</strong></div>
          </div>
        </section>
        {company.public_contact && <section className="panel company-profile-contact">
          <div className="panel-heading"><div><span className="eyebrow">GET IN TOUCH</span><h2>Public business contacts</h2></div></div>
          <div className="company-profile-detail-grid">
            {company.public_contact.contact_person && <div><span>Contact person</span><strong>{company.public_contact.contact_person}</strong></div>}
            {company.public_contact.contact_email && <div><span>Email</span><strong><a href={`mailto:${company.public_contact.contact_email}`}>{company.public_contact.contact_email}</a></strong></div>}
            {company.public_contact.phone && <div><span>Phone</span><strong><a href={`tel:${company.public_contact.phone}`}>{company.public_contact.phone}</a></strong></div>}
            {company.public_contact.whatsapp && <div><span>WhatsApp</span><strong><a href={`https://wa.me/${company.public_contact.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer">{company.public_contact.whatsapp}</a></strong></div>}
          </div>
        </section>}
        <section className="panel company-profile-gallery-panel">
          <div className="panel-heading"><div><span className="eyebrow">OPERATIONS & FACILITIES</span><h2>Company gallery</h2></div></div>
          {gallery.length ? <div className="company-profile-gallery">{gallery.map((photo) => <figure key={photo.id}><img src={photo.url} alt={photo.alt_text || photo.caption || `${companyLabel(company)} operations`} /><figcaption>{photo.caption || "Company operations"}</figcaption></figure>)}</div> : <p className="muted small">This company has not added gallery photos yet.</p>}
        </section>
      </div>
    </div>
  );
}

function ListingsPage({ listings, query, setQuery, categoryFilter, setCategoryFilter, onCreate, onRefresh, onMessageListing }) {
  return (
    <div className="page">
      <PageHeading
        eyebrow="MARKETPLACE"
        title="Equipment, supplies & services"
        subtitle="Browse published offers from mining businesses."
        action={
          <button className="btn btn-primary" onClick={onCreate}>
            <Plus size={16} /> Create listing
          </button>
        }
      />

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search published listings…" />
        </div>

        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>

        <button className="icon-btn bordered" onClick={onRefresh} title="Refresh">
          <RefreshCw size={17} />
        </button>
      </div>

      <div className="listing-grid">
        {listings.map((item) => <ListingCard key={item.id} item={item} large onMessage={() => onMessageListing?.(item)} />)}
      </div>

      {listings.length === 0 && (
        <Empty text="No published listings match your filters. Verified companies can create listings from this page." />
      )}
    </div>
  );
}

function RfqPage({ rfqs, query, setQuery, categoryFilter, setCategoryFilter, onCreate, onQuote, activeCompany }) {
  return (
    <div className="page">
      <PageHeading
        eyebrow="PROCUREMENT BOARD"
        title="Requests for quotation"
        subtitle="Find open procurement needs and submit a structured supplier quote."
        action={
          <button className="btn btn-primary" onClick={onCreate}>
            <Plus size={16} /> Create RFQ
          </button>
        }
      />

      <div className="toolbar">
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search requests…" />
        </div>

        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      <div className="stack-cards">
        {rfqs.map((item) => (
          <RfqCard
            key={item.id}
            item={item}
            onQuote={
              activeCompany && activeCompany.id !== item.buyer_company_id
                ? () => onQuote(item)
                : null
            }
          />
        ))}
      </div>

      {rfqs.length === 0 && <Empty text="No matching open RFQs." />}
    </div>
  );
}

function Workspace({ session, profile, companies, activeCompany, quotes, orders, orderEvents, rfqs, onAddCompany, onAcceptQuote, onRespondToQuote, onUpdateOrder, onUpdateRfq, onNotice, onRefreshCompanies, busy }) {
  const companyIds = companies.map((c) => c.id);

  const relevantQuotes = quotes.filter((quote) =>
    companyIds.includes(quote.supplier_company_id) ||
    companyIds.includes(quote.rfqs?.buyer_company_id)
  );

  return (
    <div className="page">
      <PageHeading
        eyebrow="BUSINESS OPERATIONS"
        title="My workspace"
        subtitle="Track quotations and order records connected to your companies."
        action={
          <button className="btn btn-secondary" onClick={onAddCompany}>
            <Plus size={16} /> Add company
          </button>
        }
      />

      <Suspense fallback={<div className="loading-inline">Loading company tools…</div>}>
        <WorkspaceErrorBoundary section="Company management">
          <CompanyManagement
            key={`${activeCompany?.id || "no-company"}-${activeCompany?.logo_path || ""}-${activeCompany?.cover_path || ""}`}
            company={activeCompany}
            session={session}
            onNotice={onNotice}
            onRefreshCompanies={onRefreshCompanies}
          />
        </WorkspaceErrorBoundary>
        <WorkspaceErrorBoundary section="Company verification">
          <CompanyGovernance
            company={activeCompany}
            session={session}
            onNotice={onNotice}
            onRefreshCompanies={onRefreshCompanies}
          />
        </WorkspaceErrorBoundary>
      </Suspense>

      <div className="workspace-grid">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">COMPANY PROFILES</span>
              <h2>Your companies</h2>
            </div>
          </div>

          {companies.length === 0 ? (
            <Empty text="No company profiles yet." />
          ) : (
            companies.map((company) => (
              <div className="company-row" key={company.id}>
                <div className="company-avatar small"><Building2 size={18} /></div>
                <div className="grow">
                  <strong>{companyLabel(company)}</strong>
                  <p>{company.member_role} · {company.city || "Location not set"}</p>
                </div>
                <StatusPill value={company.verification_status} />
              </div>
            ))
          )}
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">ACCOUNT</span>
              <h2>Profile details</h2>
            </div>
          </div>

          <div className="detail-list">
            <div><span>Email</span><strong>{session.user.email}</strong></div>
            <div><span>Name</span><strong>{profile?.full_name || "Not added"}</strong></div>
            <div><span>Member since</span><strong>{niceDate(session.user.created_at)}</strong></div>
          </div>
        </div>
      </div>

      <div className="panel table-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">SUPPLIER RESPONSES</span>
            <h2>Quotations</h2>
          </div>
        </div>

        {relevantQuotes.length === 0 ? (
          <Empty text="No quotations yet. Suppliers can submit quotes against open RFQs." />
        ) : (
          <div className="responsive-table">
            <table>
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Amount</th>
                  <th>Supplier</th>
                  <th>Lead time</th>
                  <th>Valid until</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {relevantQuotes.map((quote) => (
                  <tr key={quote.id}>
                    <td>
                      <strong>{quote.rfqs?.title || "RFQ"}</strong>
                      <small>{niceDate(quote.created_at)}</small>
                    </td>
                    <td>{money(quote.amount, quote.currency)}</td>
                    <td>
                      {companies.find((c) => c.id === quote.supplier_company_id)
                        ? companyLabel(companies.find((c) => c.id === quote.supplier_company_id))
                        : "Supplier company"}
                    </td>
                    <td>{quote.lead_time_days ? `${quote.lead_time_days} days` : "Not stated"}</td>
                    <td>{niceDate(quote.validity_until)}</td>
                    <td><StatusPill value={quote.validity_until && new Date(quote.validity_until) < new Date(new Date().toDateString()) && ["submitted", "shortlisted"].includes(quote.status) ? "expired" : quote.status} /></td>
                    <td>
                      {["submitted", "shortlisted"].includes(quote.status) && activeCompany?.id === quote.rfqs?.buyer_company_id ? (
                        <div className="ore-inline-actions">
                          <button className="btn btn-small btn-primary" onClick={() => onAcceptQuote(quote.id)} disabled={busy || (quote.validity_until && new Date(quote.validity_until) < new Date(new Date().toDateString()))}>Accept</button>
                          {quote.status !== "shortlisted" && <button className="btn btn-small btn-secondary" onClick={() => onRespondToQuote(quote.id, "shortlisted")} disabled={busy}>Shortlist</button>}
                          <button className="btn btn-small btn-secondary" onClick={() => onRespondToQuote(quote.id, "rejected")} disabled={busy}>Reject</button>
                        </div>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel table-panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">ORDER TRACKING</span>
            <h2>Orders</h2>
          </div>
        </div>

        {orders.length === 0 ? (
          <Empty text="Orders will appear here after a buyer accepts a supplier quotation." />
        ) : (
          <div className="responsive-table">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Amount</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Next step</th>
                  <th>History</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td><strong>#{order.id.slice(0, 8).toUpperCase()}</strong></td>
                    <td>{money(order.amount, order.currency)}</td>
                    <td>{companyIds.includes(order.buyer_company_id) ? "Buyer" : "Supplier"}</td>
                    <td><StatusPill value={order.status} /></td>
                    <td>{niceDate(order.created_at)}</td>
                    <td>
                      {(() => {
                        const buyer = activeCompany?.id === order.buyer_company_id;
                        const supplier = activeCompany?.id === order.supplier_company_id;
                        const next = supplier && !buyer ? ({
                          awaiting_confirmation: "confirmed",
                          confirmed: "in_progress",
                          in_progress: "ready_for_dispatch",
                          ready_for_dispatch: "dispatched",
                        })[order.status] : buyer && !supplier ? ({
                          awaiting_confirmation: "cancelled",
                          confirmed: "cancelled",
                          dispatched: "delivered",
                          delivered: "completed",
                        })[order.status] : null;
                        return next ? <button className="btn btn-small btn-secondary" disabled={busy} onClick={() => onUpdateOrder(order.id, next)}>{next.replaceAll("_", " ")}</button> : "—";
                      })()}
                    </td>
                    <td>
                      <details className="ore-order-history">
                        <summary>{orderEvents.filter((event) => event.order_id === order.id).length} events</summary>
                        {orderEvents.filter((event) => event.order_id === order.id).map((event) => (
                          <p key={event.id}><strong>{event.event_type.replaceAll("_", " ")}</strong> · {niceDate(event.created_at)}<br />{event.actor_id === session.user.id ? "You" : "Company team"}{event.note ? ` — ${event.note}` : ""}</p>
                        ))}
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel table-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">REQUEST MANAGEMENT</span><h2>Your RFQs</h2></div>
        </div>
        {rfqs.filter((rfq) => rfq.buyer_company_id === activeCompany?.id).length === 0 ? (
          <Empty text="Requests you create will appear here for status management." />
        ) : rfqs.filter((rfq) => rfq.buyer_company_id === activeCompany?.id).map((rfq) => (
          <div className="company-row" key={rfq.id}>
            <div className="grow"><strong>{rfq.title}</strong><p>{rfq.category} · Required by {niceDate(rfq.required_by)}</p></div>
            <StatusPill value={rfq.required_by && new Date(rfq.required_by) < new Date(new Date().toDateString()) && ["open", "under_review"].includes(rfq.status) ? "past_due" : rfq.status} />
            {rfq.status === "open" && <button className="btn btn-small btn-secondary" disabled={busy} onClick={() => onUpdateRfq(rfq.id, "under_review")}>Review</button>}
            {["open", "under_review"].includes(rfq.status) && <button className="btn btn-small btn-secondary" disabled={busy} onClick={() => onUpdateRfq(rfq.id, "closed")}>Close RFQ</button>}
          </div>
        ))}
      </div>

      <Suspense fallback={<div className="loading-inline">Loading messages…</div>}>
        <MessagingPanel session={session} companies={companies} activeCompany={activeCompany} rfqs={rfqs} quotes={quotes} flash={onNotice} />
      </Suspense>

      <div className="notice info">
        <CircleHelp size={18} />
        <span>Accepting a quotation creates an order record only. OreConnect is not processing payments, holding funds or providing escrow at this stage.</span>
      </div>
    </div>
  );
}

function CompanyCard({ company, onMessage, onView }) {
  const type = BUSINESS_TYPES.find(([v]) => v === company.business_type)?.[1] || company.business_type;
  const logoUrl = company.logo_path ? supabase.storage.from("company-media").getPublicUrl(company.logo_path).data.publicUrl : "";
  const gallery = (company.gallery || []).slice(0, 3).map((photo) => ({ ...photo, url: supabase.storage.from("company-media").getPublicUrl(photo.storage_path).data.publicUrl }));
  return (
    <article className="company-card">
      {company.cover_path && <div className="company-card-cover" style={{ backgroundImage: `url(${supabase.storage.from("company-media").getPublicUrl(company.cover_path).data.publicUrl})` }} />}
      <div className="company-card-top"><div className="company-avatar">{logoUrl ? <img src={logoUrl} alt={`${companyLabel(company)} logo`} /> : <Building2 size={22} />}</div><StatusPill value={company.verification_status} /></div>
      <h3>{companyLabel(company)}</h3><p className="company-type">{type}</p>
      <p className="company-description">{company.description || "Mining sector business profile."}</p>
      <div className="card-meta"><span>⌖ {company.city || "Zimbabwe"}{company.province ? `, ${company.province}` : ""}</span><span>{company.country_code || "ZW"}</span></div>
      {gallery.length > 0 && <div className="company-card-gallery">{gallery.map((photo) => <img key={photo.id} src={photo.url} alt={photo.alt_text || photo.caption || `${companyLabel(company)} company photo`} loading="lazy" />)}</div>}
      {company.public_contact && <div className="company-card-contact">{company.public_contact.contact_person && <span>{company.public_contact.contact_person}</span>}{company.public_contact.contact_email && <a href={`mailto:${company.public_contact.contact_email}`}>{company.public_contact.contact_email}</a>}{company.public_contact.phone && <a href={`tel:${company.public_contact.phone}`}>{company.public_contact.phone}</a>}{company.public_contact.whatsapp && <a href={`https://wa.me/${company.public_contact.whatsapp.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer">WhatsApp</a>}</div>}
      <div className="company-card-actions">
        <button type="button" className="btn btn-secondary btn-small" onClick={onView}>View profile <ArrowRight size={14} /></button>
        {onMessage && <button type="button" className="btn btn-primary btn-small" onClick={onMessage}><MessageSquare size={14}/> Message company</button>}
      </div>
    </article>
  );
}

function ListingCard({ item, large = false, onMessage }) {
  return (
    <article className={`listing-card ${large ? "listing-card-large" : ""}`}>
      <div className="listing-card-head">
        <span className="category-tag">
          {CATEGORIES.find(([v]) => v === item.category)?.[1] || item.category}
        </span>
        <span className="listing-price">{money(item.price, item.currency)}</span>
      </div>
      <h3>{item.title}</h3>
      <p className="listing-desc">
        {item.description || "Contact the company through OreConnect for more details."}
      </p>
      <div className="card-meta">
        <span>{companyLabel(item.companies)}</span>
        <span>{item.location || item.companies?.city || "Zimbabwe"}</span>
      </div>
      <div className="listing-foot">
        <span>{item.quantity ? `${item.quantity} ${item.unit || ""}` : "Quantity on request"}</span>
        <span>{niceDate(item.created_at)}</span>
      </div>
      {onMessage && <button type="button" className="btn btn-secondary btn-small ore-card-message" onClick={onMessage}><MessageSquare size={14}/> Message supplier</button>}
    </article>
  );
}

function RfqCard({ item, onQuote }) {
  return (
    <article className="rfq-card">
      <div className="rfq-main">
        <div className="rfq-card-top">
          <span className="category-tag">
            {CATEGORIES.find(([v]) => v === item.category)?.[1] || item.category}
          </span>
          <StatusPill value={item.status} />
        </div>
        <h3>{item.title}</h3>
        <p>{item.description}</p>
        <div className="card-meta">
          <span>{companyLabel(item.companies)}</span>
          <span>{item.delivery_location || item.companies?.city || "Location flexible"}</span>
          <span>Required by: {niceDate(item.required_by)}</span>
        </div>
      </div>

      <div className="rfq-side">
        <strong>
          {item.budget_min || item.budget_max
            ? `${money(item.budget_min, item.currency)} – ${money(item.budget_max, item.currency)}`
            : "Budget not disclosed"}
        </strong>
        <span>{item.quantity ? `${item.quantity} ${item.unit || ""}` : "Quantity not stated"}</span>
        {onQuote && (
          <button className="btn btn-primary btn-small" onClick={onQuote}>
            Submit quote <ArrowRight size={14} />
          </button>
        )}
      </div>
    </article>
  );
}

function PageHeading({ eyebrow, title, subtitle, action }) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function SectionHeading({ label, title, action }) {
  return (
    <div className="section-heading">
      <div>
        <span className="eyebrow">{label}</span>
        <h2>{title}</h2>
      </div>
      <button className="icon-btn bordered" onClick={action} title="Refresh">
        <RefreshCw size={16} />
      </button>
    </div>
  );
}

function Metric({ label, value, icon: Icon }) {
  return (
    <div className="metric-card">
      <div className="metric-icon"><Icon size={19} /></div>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function ActionCard({ icon: Icon, title, text, onClick }) {
  return (
    <button className="action-card" onClick={onClick}>
      <span className="action-icon"><Icon size={21} /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      <span className="action-arrow"><ArrowRight size={17} /></span>
    </button>
  );
}

function StatusPill({ value }) {
  const status = value || "unknown";
  return <span className={`status-pill status-${status}`}>{statusLabel(status)}</span>;
}

function Empty({ text }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Package size={20} /></div>
      <p>{text}</p>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="modal-card">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function SignInPrompt({ text = "Sign in to continue.", onClick }) {
  return (
    <div className="empty-state">
      <p>{text}</p>
      <button className="btn btn-primary" onClick={onClick}>
        Continue <ArrowRight size={15} />
      </button>
    </div>
  );
}

export default App;
