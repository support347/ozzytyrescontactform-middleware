require("dotenv").config();
const express = require("express");
const axios = require("axios");
const cors = require("cors");
const morgan = require("morgan");

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({ origin: "*" })); // Allows ozzytyres.com.au to POST here
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan("dev"));

// ─── Config ───────────────────────────────────────────────────────────────────
const HL_WEBHOOK_URL = process.env.HL_WEBHOOK_URL; // Your HighLevel inbound webhook URL

// Location → HighLevel Tag mapping
const LOCATION_TAGS = {
  "australian capital territory": "Location - ACT",
  act: "Location - ACT",
  "new south wales": "Location - NSW",
  nsw: "Location - NSW",
  "northern territory": "Location - NT",
  nt: "Location - NT",
  queensland: "Location - QLD",
  qld: "Location - QLD",
  "south australia": "Location - SA",
  sa: "Location - SA",
  tasmania: "Location - TAS",
  tas: "Location - TAS",
  victoria: "Location - VIC",
  vic: "Location - VIC",
  "western australia": "Location - WA",
  wa: "Location - WA",
};

// Form source → HighLevel Tag mapping
const FORM_TAGS = {
  contact: "Form - Contact Us",
  "caliper-paint": "Form - Caliper Paint",
  suspension: "Form - Suspension",
  "franchise-opportunity": "Form - Franchise Opportunity",
};

// ─── Helper: Resolve location tag ─────────────────────────────────────────────
function getLocationTag(locationValue) {
  if (!locationValue) return null;
  const normalized = locationValue.toLowerCase().trim();
  return LOCATION_TAGS[normalized] || `Location - ${locationValue}`;
}

// ─── Helper: Send to HighLevel ────────────────────────────────────────────────
async function pushToHighLevel(payload) {
  if (!HL_WEBHOOK_URL) {
    console.error("❌ HL_WEBHOOK_URL not set in environment variables.");
    return { success: false, error: "HL_WEBHOOK_URL not configured" };
  }

  try {
    const response = await axios.post(HL_WEBHOOK_URL, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 10000,
    });
    console.log("✅ Sent to HighLevel:", response.status);
    return { success: true, status: response.status };
  } catch (err) {
    console.error("❌ HighLevel push failed:", err.message);
    return { success: false, error: err.message };
  }
}

// ─── Helper: Build HL Payload ─────────────────────────────────────────────────
function buildPayload(formSource, body) {
  const tags = [];

  // Add form source tag
  if (FORM_TAGS[formSource]) tags.push(FORM_TAGS[formSource]);

  // Add location tag
  const locationTag = getLocationTag(body.location || body.state || body.region);
  if (locationTag) tags.push(locationTag);

  // Add vehicle tag if present
  if (body.vehicle_make || body.vehicleMake) {
    const make = body.vehicle_make || body.vehicleMake || "";
    const model = body.vehicle_model || body.vehicleModel || "";
    const year = body.vehicle_year || body.vehicleYear || "";
    tags.push(`Vehicle - ${[year, make, model].filter(Boolean).join(" ").trim()}`);
  }

  return {
    // ── Contact Fields ──
    firstName: body.first_name || body.firstName || extractFirstName(body.name) || "",
    lastName: body.last_name || body.lastName || extractLastName(body.name) || "",
    name: body.name || body.full_name || body.fullName || "",
    email: body.email || body.email_address || body.emailAddress || "",
    phone: body.phone || body.phone_number || body.phoneNumber || body.mobile || "",

    // ── Custom Fields ──
    customField: {
      form_source: formSource,
      vehicle_year: body.vehicle_year || body.vehicleYear || "",
      vehicle_make: body.vehicle_make || body.vehicleMake || "",
      vehicle_model: body.vehicle_model || body.vehicleModel || "",
      location: body.location || body.state || "",
      message: body.message || body.comments || body.comment || body.enquiry || "",
    },

    // ── Tags ──
    tags: tags,

    // ── Source ──
    source: `Ozzy Tyres - ${formSource}`,
  };
}

function extractFirstName(fullName) {
  if (!fullName) return "";
  return fullName.split(" ")[0] || "";
}

function extractLastName(fullName) {
  if (!fullName) return "";
  const parts = fullName.split(" ");
  return parts.length > 1 ? parts.slice(1).join(" ") : "";
}

// ─── ROUTES ───────────────────────────────────────────────────────────────────

// Health check (used by UptimeRobot to keep Render awake for free)
app.get("/", (req, res) => {
  res.json({ status: "✅ Ozzy Tyres Middleware is running", timestamp: new Date().toISOString() });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// ── Contact Us Form ──
app.post("/webhook/contact", async (req, res) => {
  console.log("📩 Contact Us form received:", req.body);
  const payload = buildPayload("contact", req.body);
  const result = await pushToHighLevel(payload);
  res.json({ received: true, ...result });
});

// ── Caliper Paint Form ──
app.post("/webhook/caliper-paint", async (req, res) => {
  console.log("📩 Caliper Paint form received:", req.body);
  const payload = buildPayload("caliper-paint", req.body);
  const result = await pushToHighLevel(payload);
  res.json({ received: true, ...result });
});

// ── Suspension Form ──
app.post("/webhook/suspension", async (req, res) => {
  console.log("📩 Suspension form received:", req.body);
  const payload = buildPayload("suspension", req.body);
  const result = await pushToHighLevel(payload);
  res.json({ received: true, ...result });
});

// ── Franchise Opportunity Form ──
app.post("/webhook/franchise-opportunity", async (req, res) => {
  console.log("📩 Franchise Opportunity form received:", req.body);
  const payload = buildPayload("franchise-opportunity", req.body);
  const result = await pushToHighLevel(payload);
  res.json({ received: true, ...result });
});

// ── Universal catch-all (in case Magento sends to a single endpoint) ──
app.post("/webhook/universal", async (req, res) => {
  const formSource = req.body.form_source || req.body.formSource || req.query.form || "contact";
  console.log(`📩 Universal webhook received [${formSource}]:`, req.body);
  const payload = buildPayload(formSource, req.body);
  const result = await pushToHighLevel(payload);
  res.json({ received: true, ...result });
});

// ─── Start Server ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 Ozzy Tyres Middleware running on port ${PORT}`);
  console.log(`   HL Webhook URL: ${HL_WEBHOOK_URL ? "✅ Set" : "❌ NOT SET - check .env"}`);
});
