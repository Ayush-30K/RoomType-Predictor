const API_BASE_URL = "https://roomtype-predictor-1-j8cp.onrender.com";

// Matches classes_ order in your RandomForestClassifier pipeline
const CLASS_LABELS = ["Entire home/apt", "Private room", "Shared room"];

const PRESETS = {
  manhattan: {
    neighbourhood_group: "Manhattan",
    neighbourhood: "Chelsea",
    latitude: 40.7465,
    longitude: -74.0014,
    price: 210,
    minimum_nights: 3,
    availability_365: 140,
    number_of_reviews: 42,
    reviews_per_month: 2.1,
    calculated_host_listings_count: 1,
  },
  brooklyn: {
    neighbourhood_group: "Brooklyn",
    neighbourhood: "Williamsburg",
    latitude: 40.7081,
    longitude: -73.9571,
    price: 85,
    minimum_nights: 5,
    availability_365: 220,
    number_of_reviews: 19,
    reviews_per_month: 0.85,
    calculated_host_listings_count: 3,
  },
  shared: {
    neighbourhood_group: "Queens",
    neighbourhood: "Astoria",
    latitude: 40.772,
    longitude: -73.9303,
    price: 38,
    minimum_nights: 1,
    availability_365: 310,
    number_of_reviews: 65,
    reviews_per_month: 3.4,
    calculated_host_listings_count: 6,
  },
};

const form = document.getElementById("predictForm");
const submitBtn = document.getElementById("submitBtn");
const resetBtn = document.getElementById("resetBtn");
const errorBanner = document.getElementById("errorBanner");
const emptyState = document.getElementById("emptyState");
const resultContent = document.getElementById("resultContent");
const predictedRoomTypeEl = document.getElementById("predictedRoomType");
const confidenceBadgeEl = document.getElementById("confidenceBadge");
const probListEl = document.getElementById("probList");
const rawJsonOutputEl = document.getElementById("rawJsonOutput");
const apiStatusPill = document.getElementById("apiStatus");
const apiStatusText = document.getElementById("apiStatusText");

// Check FastAPI health on load
async function checkApiHealth() {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, { method: "GET" });
    if (res.ok) {
      apiStatusPill.classList.remove("offline");
      apiStatusPill.classList.add("online");
      apiStatusText.textContent = "API Connected (:8000)";
      return;
    }
    throw new Error("Non-200 response");
  } catch {
    apiStatusPill.classList.remove("online");
    apiStatusPill.classList.add("offline");
    apiStatusText.textContent = "API Offline (:8000)";
  }
}

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.classList.add("visible");
}

function clearError() {
  errorBanner.textContent = "";
  errorBanner.classList.remove("visible");
}

function buildPayload() {
  const fd = new FormData(form);
  const payload = {
    latitude: Number(fd.get("latitude")),
    longitude: Number(fd.get("longitude")),
    price: Number(fd.get("price")),
    minimum_nights: Number(fd.get("minimum_nights")),
    number_of_reviews: Number(fd.get("number_of_reviews")),
    reviews_per_month: Number(fd.get("reviews_per_month")),
    calculated_host_listings_count: Number(fd.get("calculated_host_listings_count")),
    availability_365: Number(fd.get("availability_365")),
    neighbourhood_group: String(fd.get("neighbourhood_group") || "").trim(),
    neighbourhood: String(fd.get("neighbourhood") || "").trim(),
  };

  if (!payload.neighbourhood || !payload.neighbourhood_group) {
    throw new Error("Please select a neighbourhood group and enter a neighbourhood.");
  }
  if (Number.isNaN(payload.price) || payload.price <= 0) {
    throw new Error("Price per night must be greater than 0.");
  }
  if (payload.latitude < -90 || payload.latitude > 90) {
    throw new Error("Latitude must be between -90 and 90.");
  }
  if (payload.longitude < -180 || payload.longitude > 180) {
    throw new Error("Longitude must be between -180 and 180.");
  }
  if (payload.minimum_nights < 1 || payload.minimum_nights > 365) {
    throw new Error("Minimum nights must be between 1 and 365.");
  }
  if (payload.availability_365 < 0 || payload.availability_365 > 365) {
    throw new Error("Availability must be between 0 and 365.");
  }
  if (
    payload.number_of_reviews < 0 ||
    payload.reviews_per_month < 0 ||
    payload.calculated_host_listings_count < 0
  ) {
    throw new Error("Review counts and host listings cannot be negative.");
  }

  return payload;
}

function renderPrediction(payload, data) {
  const predictedLabel = data.Prediction_room_type;
  const probabilities = Array.isArray(data.Probability) ? data.Probability : [];

  const paired = CLASS_LABELS.map((label, idx) => ({
    label,
    prob: typeof probabilities[idx] === "number" ? probabilities[idx] : 0,
  })).sort((a, b) => b.prob - a.prob);

  const topProb = paired[0] ? (paired[0].prob * 100).toFixed(1) : "0.0";

  emptyState.classList.add("hidden");
  resultContent.classList.remove("hidden");

  // Re-trigger pop animation
  resultContent.style.animation = "none";
  void resultContent.offsetWidth;
  resultContent.style.animation = "";

  predictedRoomTypeEl.textContent = predictedLabel;
  confidenceBadgeEl.textContent = `Top Confidence: ${topProb}%`;

  probListEl.innerHTML = "";
  paired.forEach((item, index) => {
    const pct = (item.prob * 100).toFixed(1);
    const row = document.createElement("div");
    row.className = `prob-item ${index === 0 ? "is-top" : ""}`;
    row.innerHTML = `
      <div class="prob-meta">
        <span class="prob-name">${item.label}</span>
        <span class="prob-score">${pct}%</span>
      </div>
      <div class="prob-track">
        <div class="prob-fill" data-width="${pct}%"></div>
      </div>
    `;
    probListEl.appendChild(row);
  });

  // Animate bars after paint
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.querySelectorAll(".prob-fill").forEach((bar) => {
        bar.style.width = bar.dataset.width;
      });
    });
  });

  rawJsonOutputEl.textContent = JSON.stringify(
    { request: payload, response: data },
    null,
    2
  );
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();

  let payload;
  try {
    payload = buildPayload();
  } catch (err) {
    showError(err.message);
    return;
  }

  submitBtn.disabled = true;
  submitBtn.classList.add("loading");

  try {
    const response = await fetch(`${API_BASE_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.detail ? JSON.stringify(data.detail) : "Prediction request failed.");
    }

    apiStatusPill.classList.remove("offline");
    apiStatusPill.classList.add("online");
    apiStatusText.textContent = "API Connected (:8000)";

    renderPrediction(payload, data);
  } catch (err) {
    apiStatusPill.classList.remove("online");
    apiStatusPill.classList.add("offline");
    apiStatusText.textContent = "API Error (:8000)";
    showError(`Could not reach FastAPI server: ${err.message}`);
  } finally {
    submitBtn.disabled = false;
    submitBtn.classList.remove("loading");
  }
});

// Preset buttons
document.querySelectorAll(".chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = PRESETS[btn.dataset.preset];
    if (!preset) return;
    Object.entries(preset).forEach(([key, val]) => {
      const el = document.getElementById(key);
      if (el) el.value = val;
    });
    clearError();
  });
});

resetBtn.addEventListener("click", () => {
  form.reset();
  clearError();
  resultContent.classList.add("hidden");
  emptyState.classList.remove("hidden");
});

checkApiHealth();