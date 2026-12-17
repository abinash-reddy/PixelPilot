import type { ComponentSpec } from "@/lib/schemas/components";
import { VIEWPORTS, type DesignTokens, type Platform, type Requirements, type ScreenSpec } from "@/lib/schemas/design";

/**
 * Hand-authored example projects. They are rendered by the same ScreenRenderer
 * as generated work and are used ONLY for the landing page showcase and as
 * test fixtures — never as a substitute for generation.
 */
export interface ExampleProject {
  id: string;
  prompt: string;
  requirements: Requirements;
  tokens: DesignTokens;
  screens: ScreenSpec[];
}

type Draft = Omit<ComponentSpec, "tone" | "chartType" | "icon"> & { tone?: ComponentSpec["tone"]; chartType?: ComponentSpec["chartType"]; icon?: ComponentSpec["icon"] };

function screen(platform: Platform, slug: string, name: string, screenType: string, structure: ScreenSpec["layout"]["structure"], components: Draft[]): ScreenSpec {
  const viewport = VIEWPORTS[platform];
  return {
    slug, name, screenType,
    viewport: { platform, width: viewport.width, height: viewport.height },
    layout: { structure },
    components: components as ComponentSpec[],
  };
}

// ── 1. Food delivery (mobile) ────────────────────────────────────────────────
const saffron: ExampleProject = {
  id: "food-delivery",
  prompt: "Create a modern food delivery application with onboarding, login, restaurant discovery, menu, cart, checkout, order tracking and profile screens.",
  requirements: {
    projectName: "Saffron",
    appType: "Food delivery mobile app",
    summary: "A warm, fast food delivery app that helps busy city dwellers discover nearby restaurants, order in a few taps and follow their courier live.",
    platform: "mobile",
    targetAudience: ["Urban professionals aged 22–40", "Students ordering late", "Families planning weekend meals"],
    userGoals: ["Find something good nearby quickly", "Reorder favourites in seconds", "Know exactly when food arrives"],
    features: ["Restaurant discovery with filters", "Menus with customisation", "Cart and checkout", "Live order tracking", "Saved addresses and payment methods"],
    requiredScreens: [
      { name: "Discover", purpose: "Browse nearby restaurants and categories" },
      { name: "Menu", purpose: "View a restaurant's dishes and add them to the cart" },
      { name: "Order tracking", purpose: "Follow the courier and order status live" },
    ],
    designPreferences: { mood: "Warm, appetising, confident", colorDirection: "Saffron orange on warm cream", typographyDirection: "Friendly geometric sans" },
  },
  tokens: {
    name: "Saffron",
    rationale: "A saturated saffron primary on warm cream keeps food photography appetising, while rounded shapes and a geometric sans feel quick and friendly.",
    colors: {
      primary: "#C2410C", onPrimary: "#FFFFFF", secondary: "#2B2118", onSecondary: "#FFF8F0", accent: "#F4B740",
      background: "#FFF8F0", surface: "#FFFFFF", surfaceAlt: "#F6EBDD", text: "#2B2118", textMuted: "#7A6A5B", border: "#EADCCB",
      success: "#2F9E63", warning: "#E0A019", danger: "#D64545",
    },
    typography: { headingFont: "Sora", bodyFont: "DM Sans", baseSize: 15, scale: 1.22, headingWeight: 700, bodyWeight: 400, lineHeight: 1.45, letterSpacing: 0 },
    spacing: { unit: 4, density: "comfortable" },
    radii: { sm: 10, md: 16, lg: 24, pill: true },
    shadows: { style: "soft" },
    components: { button: { style: "solid", uppercase: false }, input: { style: "filled" }, card: { style: "elevated" }, navigation: { style: "floating" } },
  },
  screens: [
    screen("mobile", "discover", "Discover", "home", "stack", [
      { id: "top", type: "header", title: "24 Mercer Street", subtitle: "Deliver to", icon: "map-pin", actions: [{ label: "Notifications", icon: "bell" }] },
      { id: "search", type: "searchBar", placeholder: "Ramen, tacos, bakery…", items: [{ title: "All", active: true }, { title: "Pizza", icon: "flame" }, { title: "Healthy", icon: "leaf" }, { title: "Coffee", icon: "coffee" }] },
      { id: "promo", type: "banner", tone: "primary", icon: "gift", title: "Free delivery this week", text: "On orders over $15 from 40+ kitchens", actions: [{ label: "Browse", variant: "primary" }] },
      {
        id: "nearby", type: "list", variant: "media", title: "Popular near you", actions: [{ label: "See all" }],
        items: [
          { title: "Lumen Ramen Bar", subtitle: "Japanese · Noodles", rating: 4.8, meta: "20–30 min", price: "$$", imagePrompt: "Steaming bowl of tonkotsu ramen with soft egg on a dark wooden counter" },
          { title: "Casa Verde", subtitle: "Mexican · Bowls", rating: 4.6, meta: "15–25 min", price: "$", badge: "New", imagePrompt: "Colourful burrito bowl with avocado, corn and lime on a terracotta plate" },
          { title: "Bakehouse No. 9", subtitle: "Bakery · Brunch", rating: 4.9, meta: "25–35 min", price: "$$", imagePrompt: "Golden croissants and a flat white on a marble café table" },
        ],
      },
      { id: "tabs", type: "bottomNav", items: [{ title: "Discover", icon: "compass", active: true }, { title: "Search", icon: "search" }, { title: "Orders", icon: "bag" }, { title: "Profile", icon: "user" }] },
    ]),
    screen("mobile", "menu", "Menu", "detail", "stack", [
      { id: "top", type: "header", title: "Lumen Ramen Bar", icon: "back", actions: [{ label: "Save", icon: "heart" }, { label: "Share", icon: "share" }] },
      { id: "cover", type: "hero", variant: "cover", label: "Japanese · 4.8 ★", title: "Slow broth, fast delivery", subtitle: "20–30 min · $1.99 delivery", imagePrompt: "Moody overhead shot of ramen bowls, gyoza and chopsticks on a slate table" },
      { id: "cats", type: "tabs", items: [{ title: "Ramen" }, { title: "Small plates" }, { title: "Drinks" }], activeIndex: 0 },
      {
        id: "dishes", type: "list", variant: "media",
        items: [
          { title: "Tonkotsu Classic", subtitle: "18-hour pork broth, chashu, soft egg", price: "$14.50", badge: "Bestseller", imagePrompt: "Creamy tonkotsu ramen with chashu pork and a halved soft egg" },
          { title: "Spicy Miso", subtitle: "Red miso, chilli oil, corn, scallion", price: "$13.90", imagePrompt: "Spicy red miso ramen topped with corn and chilli oil" },
          { title: "Yuzu Shio (V)", subtitle: "Clear citrus broth, tofu, greens", price: "$12.90", imagePrompt: "Light clear ramen with tofu, bok choy and yuzu peel" },
        ],
      },
      { id: "cta", type: "button", label: "View cart · 2 items · $28.40", variant: "primary", icon: "bag" },
    ]),
    screen("mobile", "order-tracking", "Order tracking", "tracking", "stack", [
      { id: "top", type: "header", title: "Order #4821", subtitle: "Lumen Ramen Bar", icon: "back", actions: [{ label: "Help", icon: "help" }] },
      { id: "map", type: "map", title: "Arriving in 12 min", subtitle: "Dario is 1.2 km away on a bike" },
      { id: "steps", type: "progress", variant: "steps", title: "Status", items: [{ title: "Order confirmed", meta: "7:02 pm" }, { title: "Being prepared", meta: "7:06 pm" }, { title: "On the way", meta: "7:21 pm", active: true }, { title: "Delivered" }] },
      { id: "courier", type: "card", variant: "outline", icon: "truck", title: "Dario M.", subtitle: "Your courier · 4.9 ★", actions: [{ label: "Call", variant: "secondary", icon: "phone" }, { label: "Message", variant: "primary", icon: "message" }] },
    ]),
  ],
};

// ── 2. E-commerce (desktop website) ──────────────────────────────────────────
const atelier: ExampleProject = {
  id: "ecommerce",
  prompt: "Design an e-commerce website for a sustainable furniture brand with a home page, product listing, product detail and checkout.",
  requirements: {
    projectName: "Nord Atelier",
    appType: "E-commerce website",
    summary: "An editorial online store for a sustainable furniture maker, focused on craftsmanship, material honesty and a calm buying experience.",
    platform: "desktop",
    targetAudience: ["Design-conscious homeowners aged 28–55", "Interior designers sourcing pieces"],
    userGoals: ["Understand quality and materials", "Compare pieces easily", "Check out without friction"],
    features: ["Editorial home page", "Filterable catalogue", "Rich product detail", "Guest checkout", "Delivery estimates"],
    requiredScreens: [
      { name: "Home", purpose: "Introduce the brand and featured collections" },
      { name: "Catalogue", purpose: "Browse and filter products" },
      { name: "Checkout", purpose: "Collect delivery and payment details" },
    ],
    designPreferences: { mood: "Calm, editorial, Scandinavian", colorDirection: "Forest green with oat neutrals", typographyDirection: "Elegant serif headings" },
  },
  tokens: {
    name: "Nord Atelier",
    rationale: "Deep forest green and oat neutrals echo the natural materials, and a high-contrast serif gives the catalogue an editorial, considered voice.",
    colors: {
      primary: "#22392C", onPrimary: "#F4EFE6", secondary: "#9C4F27", onSecondary: "#FFFFFF", accent: "#9C4F27",
      background: "#F4EFE6", surface: "#FBF8F2", surfaceAlt: "#E9E1D3", text: "#1D241F", textMuted: "#5E655F", border: "#D8CFBF",
      success: "#3C7A55", warning: "#B8862B", danger: "#B24A3A",
    },
    typography: { headingFont: "Fraunces", bodyFont: "Inter", baseSize: 16, scale: 1.28, headingWeight: 500, bodyWeight: 400, lineHeight: 1.55, letterSpacing: 0 },
    spacing: { unit: 4, density: "spacious" },
    radii: { sm: 2, md: 4, lg: 6, pill: false },
    shadows: { style: "none" },
    components: { button: { style: "solid", uppercase: true }, input: { style: "underline" }, card: { style: "outline" }, navigation: { style: "surface" } },
  },
  screens: [
    screen("desktop", "home", "Home", "landing", "grid", [
      { id: "nav", type: "navbar", title: "Nord Atelier", items: [{ title: "Living", active: true }, { title: "Dining" }, { title: "Bedroom" }, { title: "Journal" }], actions: [{ label: "Cart (2)", variant: "ghost", icon: "bag" }] },
      { id: "hero", type: "hero", variant: "split", label: "Autumn collection", title: "Furniture that outlives trends", subtitle: "Solid oak and ash pieces, made to order in small workshops and built to be repaired, not replaced.", actions: [{ label: "Shop the collection", variant: "primary" }, { label: "Our materials", variant: "ghost" }], imagePrompt: "Sunlit Scandinavian living room with an oak lounge chair, linen sofa and ceramic lamp" },
      { id: "values", type: "stats", items: [{ title: "FSC-certified timber", value: "100%", icon: "leaf" }, { title: "Repair guarantee", value: "25 yrs", icon: "shield" }, { title: "Made to order in", value: "3 wks", icon: "clock" }] },
      {
        id: "featured", type: "productGrid", variant: "four", title: "New this season", actions: [{ label: "View all" }],
        items: [
          { title: "Fjell Lounge Chair", subtitle: "Oak · Bouclé", price: "€1,240", badge: "New", imagePrompt: "Oak lounge chair with cream bouclé cushions on a plain backdrop" },
          { title: "Lund Dining Table", subtitle: "Solid ash · 220 cm", price: "€2,180", imagePrompt: "Minimal ash dining table with tapered legs in a bright room" },
          { title: "Stille Sideboard", subtitle: "Smoked oak", price: "€1,690", imagePrompt: "Low smoked oak sideboard with reeded doors against a plaster wall" },
          { title: "Vik Floor Lamp", subtitle: "Brass · Linen", price: "€420", imagePrompt: "Slim brass floor lamp with a linen shade beside an armchair" },
        ],
      },
      { id: "foot", type: "footer", title: "Nord Atelier", text: "Considered furniture, made slowly in Northern Europe.", items: [{ title: "Delivery" }, { title: "Care guides" }, { title: "Workshops" }, { title: "Contact" }] },
    ]),
    screen("desktop", "catalogue", "Catalogue", "list", "grid", [
      { id: "nav", type: "navbar", title: "Nord Atelier", items: [{ title: "Living", active: true }, { title: "Dining" }, { title: "Bedroom" }, { title: "Journal" }], actions: [{ label: "Cart (2)", variant: "ghost", icon: "bag" }] },
      { id: "title", type: "text", variant: "heading", label: "Living", title: "Seating", text: "Twenty-four pieces, each available in four timbers and twelve fabrics." },
      { id: "filters", type: "chips", items: [{ title: "All", active: true }, { title: "Lounge chairs" }, { title: "Sofas" }, { title: "Stools" }, { title: "In stock", icon: "check" }] },
      {
        id: "grid", type: "productGrid", variant: "three",
        items: [
          { title: "Fjell Lounge Chair", subtitle: "Oak · Bouclé", price: "€1,240", rating: 4.9, imagePrompt: "Oak lounge chair with cream bouclé cushions on a plain backdrop" },
          { title: "Holm Two-Seater", subtitle: "Ash · Wool", price: "€2,460", rating: 4.8, imagePrompt: "Compact two-seater sofa in grey wool with ash frame" },
          { title: "Bark Stool", subtitle: "Walnut", price: "€310", rating: 4.7, badge: "Low stock", imagePrompt: "Turned walnut stool on a concrete floor" },
        ],
      },
    ]),
    screen("desktop", "checkout", "Checkout", "checkout", "grid", [
      { id: "nav", type: "navbar", title: "Nord Atelier", items: [{ title: "Back to cart" }], actions: [{ label: "Secure checkout", variant: "ghost", icon: "lock" }] },
      { id: "steps", type: "progress", variant: "steps", items: [{ title: "Cart" }, { title: "Delivery", active: true }, { title: "Payment" }, { title: "Review" }] },
      {
        id: "form", type: "form", span: 7, title: "Delivery details",
        fields: [
          { label: "Full name", inputType: "text", value: "Ingrid Solberg" },
          { label: "Email", inputType: "email", placeholder: "you@example.com" },
          { label: "Address", inputType: "text", placeholder: "Street and number" },
          { label: "Delivery window", inputType: "select", placeholder: "Weekday mornings" },
          { label: "White-glove assembly (+€60)", inputType: "toggle", value: "true" },
        ],
        actions: [{ label: "Continue to payment", variant: "primary" }],
      },
      {
        id: "summary", type: "card", span: 5, variant: "filled", title: "Order summary", subtitle: "2 items · made to order",
        items: [{ title: "Fjell Lounge Chair", value: "€1,240" }, { title: "Vik Floor Lamp", value: "€420" }, { title: "Delivery & assembly", value: "€60" }, { title: "Total", value: "€1,720" }],
      },
    ]),
  ],
};

// ── 3. SaaS analytics dashboard (desktop app) ────────────────────────────────
const pulse: ExampleProject = {
  id: "saas-analytics",
  prompt: "Build a SaaS analytics dashboard for subscription businesses with an overview, customers table and a reports screen.",
  requirements: {
    projectName: "Pulseboard",
    appType: "SaaS analytics dashboard",
    summary: "A revenue analytics workspace that gives subscription teams a live view of MRR, churn and customer health with drill-down reports.",
    platform: "desktop",
    targetAudience: ["Founders and finance leads at SaaS companies", "Growth and customer-success managers"],
    userGoals: ["See revenue health at a glance", "Spot churn risk early", "Share reports with the team"],
    features: ["KPI overview", "Revenue and churn charts", "Customer table with health status", "Scheduled reports"],
    requiredScreens: [
      { name: "Overview", purpose: "Key metrics and trends" },
      { name: "Customers", purpose: "Searchable customer table with plan and health" },
      { name: "Reports", purpose: "Saved and scheduled reports" },
    ],
    designPreferences: { mood: "Precise, technical, calm dark interface", colorDirection: "Graphite with electric violet", typographyDirection: "Modern grotesk" },
  },
  tokens: {
    name: "Pulseboard",
    rationale: "A graphite dark theme keeps dense data comfortable for long sessions, and a single electric violet marks what is interactive or important.",
    colors: {
      primary: "#8B7CFF", onPrimary: "#0E0F14", secondary: "#2A2D3A", onSecondary: "#E8E9F0", accent: "#3DD6B5",
      background: "#0E0F14", surface: "#171922", surfaceAlt: "#1F222E", text: "#E8E9F0", textMuted: "#9498AB", border: "#2A2D3A",
      success: "#3DD6B5", warning: "#F2B84B", danger: "#FF6B6B",
    },
    typography: { headingFont: "Space Grotesk", bodyFont: "Inter", baseSize: 14, scale: 1.2, headingWeight: 600, bodyWeight: 400, lineHeight: 1.5, letterSpacing: 0 },
    spacing: { unit: 4, density: "compact" },
    radii: { sm: 6, md: 8, lg: 12, pill: false },
    shadows: { style: "none" },
    components: { button: { style: "solid", uppercase: false }, input: { style: "outline" }, card: { style: "outline" }, navigation: { style: "surface" } },
  },
  screens: [
    screen("desktop", "overview", "Overview", "dashboard", "sidebar", [
      { id: "side", type: "sidebar", title: "Pulseboard", subtitle: "Acme Inc · Growth plan", items: [{ title: "Overview", icon: "grid", active: true }, { title: "Customers", icon: "users" }, { title: "Revenue", icon: "dollar" }, { title: "Reports", icon: "file", badge: "3" }, { title: "Settings", icon: "settings" }] },
      { id: "title", type: "text", variant: "heading", span: 8, title: "Good morning, Priya", text: "Revenue is up 8.4% month over month. Two enterprise accounts need attention." },
      { id: "range", type: "tabs", span: 4, items: [{ title: "7d" }, { title: "30d" }, { title: "Quarter" }, { title: "Year" }], activeIndex: 1 },
      { id: "kpis", type: "stats", items: [{ title: "MRR", value: "$184.2k", meta: "+8.4%", icon: "dollar" }, { title: "Active customers", value: "2,418", meta: "+126", icon: "users" }, { title: "Net churn", value: "1.9%", meta: "-0.3 pts", icon: "trending-down" }, { title: "ARPA", value: "$76.18", meta: "+2.1%", icon: "activity" }] },
      { id: "mrr", type: "chart", span: 8, title: "Monthly recurring revenue", subtitle: "New, expansion and churned", chartType: "area", xLabels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"], series: [{ label: "MRR", values: [121, 128, 134, 139, 151, 160, 171, 184] }, { label: "Forecast", values: [118, 124, 131, 140, 148, 158, 166, 176] }] },
      { id: "plans", type: "chart", span: 4, title: "Revenue by plan", chartType: "donut", xLabels: ["Starter", "Growth", "Enterprise"], series: [{ label: "Plans", values: [22, 46, 32] }] },
      { id: "risk", type: "table", title: "Accounts at risk", columns: ["Account", "Plan", "MRR", "Health", "Owner"], rows: [["Northwind Labs", "Enterprise", "$4,200", "Declining usage", "A. Chen"], ["Halcyon Health", "Growth", "$1,150", "Payment failed", "M. Okafor"], ["Brightside Media", "Growth", "$980", "Seats reduced", "A. Chen"]] },
    ]),
    screen("desktop", "customers", "Customers", "list", "sidebar", [
      { id: "side", type: "sidebar", title: "Pulseboard", subtitle: "Acme Inc · Growth plan", items: [{ title: "Overview", icon: "grid" }, { title: "Customers", icon: "users", active: true }, { title: "Revenue", icon: "dollar" }, { title: "Reports", icon: "file", badge: "3" }, { title: "Settings", icon: "settings" }] },
      { id: "title", type: "text", variant: "heading", span: 8, title: "Customers", text: "2,418 active accounts across three plans." },
      { id: "add", type: "buttonGroup", span: 4, actions: [{ label: "Export CSV", variant: "secondary", icon: "download" }, { label: "Add customer", variant: "primary", icon: "plus" }] },
      { id: "search", type: "searchBar", placeholder: "Search by company, domain or owner", items: [{ title: "All", active: true }, { title: "Enterprise" }, { title: "Growth" }, { title: "Starter" }, { title: "At risk", icon: "flame" }] },
      { id: "table", type: "table", columns: ["Company", "Plan", "Seats", "MRR", "Renewal", "Health"], rows: [["Northwind Labs", "Enterprise", "140", "$4,200", "12 Oct", "At risk"], ["Kestrel Robotics", "Enterprise", "96", "$3,360", "03 Nov", "Healthy"], ["Juniper & Co", "Growth", "24", "$720", "28 Sep", "Healthy"], ["Halcyon Health", "Growth", "31", "$1,150", "19 Sep", "At risk"], ["Tidewater Studio", "Starter", "5", "$95", "30 Sep", "New"]] },
    ]),
    screen("desktop", "reports", "Reports", "list", "sidebar", [
      { id: "side", type: "sidebar", title: "Pulseboard", subtitle: "Acme Inc · Growth plan", items: [{ title: "Overview", icon: "grid" }, { title: "Customers", icon: "users" }, { title: "Revenue", icon: "dollar" }, { title: "Reports", icon: "file", badge: "3", active: true }, { title: "Settings", icon: "settings" }] },
      { id: "title", type: "text", variant: "heading", title: "Reports", text: "Saved views your team can subscribe to." },
      { id: "cohort", type: "chart", span: 6, title: "Signups by week", chartType: "bar", xLabels: ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"], series: [{ label: "Signups", values: [64, 71, 58, 83, 92, 88, 104, 117] }] },
      { id: "churn", type: "chart", span: 6, title: "Churn rate", chartType: "line", xLabels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"], series: [{ label: "Logo churn", values: [3.1, 2.9, 2.8, 2.6, 2.7, 2.3, 2.1, 1.9] }] },
      { id: "saved", type: "list", variant: "cards", title: "Scheduled", items: [{ title: "Board revenue summary", subtitle: "Monthly · 6 recipients", icon: "file", meta: "Next: 1 Sep", badge: "PDF" }, { title: "Churn watchlist", subtitle: "Weekly · Customer success", icon: "flame", meta: "Next: Monday" }, { title: "Plan migration cohort", subtitle: "On demand", icon: "layers", meta: "Last run 2d ago" }] },
    ]),
  ],
};

export const EXAMPLES: ExampleProject[] = [saffron, atelier, pulse];
