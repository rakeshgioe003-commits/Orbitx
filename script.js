
/* =========================================
   ORBITX - SPACE INTELLIGENCE WEBSITE
   ========================================= */

const $ = (id) => document.getElementById(id);

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function localTime() {
  return new Date().toLocaleTimeString();
}

function setFeedStatus(message) {
  setText("mission-feed-status", message);
  setText("mission-updated", localTime());
  setText("mission-feed-detail", "Last checked at " + localTime());
}

function setHeroStatus(weather, feeds) {
  setText("hero-weather-status", weather);
  setText("hero-feed-status", feeds);
}

/* =========================================
   1. 3D EARTH USING THREE.JS
   ========================================= */

let earthScene;
let earthCamera;
let earthRenderer;
let earthMesh;
let earthAnimationId;
let earthDragging = false;
let earthPreviousX = 0;
let earthPreviousY = 0;
let earthRotationSpeed = 0.0015;

function initEarth() {
  const container = $("earth-container");

  if (!container || typeof THREE === "undefined") {
    setText("mission-globe", "Unavailable");
    return;
  }

  try {
    earthScene = new THREE.Scene();

    earthCamera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );

    earthCamera.position.z = 3.3;

    earthRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true
    });

    earthRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    earthRenderer.setSize(container.clientWidth, container.clientHeight);
    earthRenderer.outputEncoding = THREE.sRGBEncoding;
    container.innerHTML = "";
    container.appendChild(earthRenderer.domElement);

    const geometry = new THREE.SphereGeometry(1, 64, 64);

    const textureLoader = new THREE.TextureLoader();
    textureLoader.setCrossOrigin("anonymous");

    textureLoader.load(
      "https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg",
      (texture) => {
        texture.encoding = THREE.sRGBEncoding;

        const material = new THREE.MeshPhongMaterial({
          map: texture,
          shininess: 12
        });

        earthMesh.material = material;
        setText("mission-globe", "Online");
      },
      undefined,
      () => {
        setText("mission-globe", "Texture unavailable");
      }
    );

    const initialMaterial = new THREE.MeshPhongMaterial({
      color: 0x1762a0,
      shininess: 15
    });

    earthMesh = new THREE.Mesh(geometry, initialMaterial);
    earthScene.add(earthMesh);

    const atmosphereGeometry = new THREE.SphereGeometry(1.035, 64, 64);
    const atmosphereMaterial = new THREE.MeshBasicMaterial({
      color: 0x248bff,
      transparent: true,
      opacity: 0.13,
      side: THREE.BackSide
    });

    const atmosphere = new THREE.Mesh(
      atmosphereGeometry,
      atmosphereMaterial
    );

    earthScene.add(atmosphere);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    earthScene.add(ambientLight);

    const sunlight = new THREE.DirectionalLight(0xffffff, 1.4);
    sunlight.position.set(5, 3, 5);
    earthScene.add(sunlight);

    // Starfield
    const starGeometry = new THREE.BufferGeometry();
    const starPositions = [];

    for (let i = 0; i < 900; i++) {
      starPositions.push(
        (Math.random() - 0.5) * 30,
        (Math.random() - 0.5) * 30,
        (Math.random() - 0.5) * 30
      );
    }

    starGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(starPositions, 3)
    );

    const starMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.025
    });

    earthScene.add(new THREE.Points(starGeometry, starMaterial));

    // Mouse drag rotation
    container.addEventListener("pointerdown", (event) => {
      earthDragging = true;
      earthPreviousX = event.clientX;
      earthPreviousY = event.clientY;
      container.setPointerCapture(event.pointerId);
    });

    container.addEventListener("pointermove", (event) => {
      if (!earthDragging || !earthMesh) return;

      const deltaX = event.clientX - earthPreviousX;
      const deltaY = event.clientY - earthPreviousY;

      earthMesh.rotation.y += deltaX * 0.005;
      earthMesh.rotation.x += deltaY * 0.005;

      earthPreviousX = event.clientX;
      earthPreviousY = event.clientY;
    });

    container.addEventListener("pointerup", () => {
      earthDragging = false;
    });

    container.addEventListener("pointercancel", () => {
      earthDragging = false;
    });

    // Mouse wheel zoom
    container.addEventListener("wheel", (event) => {
      event.preventDefault();
      earthCamera.position.z += event.deltaY * 0.002;
      earthCamera.position.z = Math.max(
        2.2,
        Math.min(5, earthCamera.position.z)
      );
    }, { passive: false });

    function animateEarth() {
      earthAnimationId = requestAnimationFrame(animateEarth);

      if (earthMesh && !earthDragging) {
        earthMesh.rotation.y += earthRotationSpeed;
      }

      if (earthRenderer) {
        earthRenderer.render(earthScene, earthCamera);
      }
    }

    animateEarth();
    setText("mission-globe", "Online");

    window.addEventListener("resize", resizeEarth);
  } catch (error) {
    console.error("Earth initialization error:", error);
    setText("mission-globe", "Initialization failed");
  }
}

function resizeEarth() {
  const container = $("earth-container");

  if (!container || !earthCamera || !earthRenderer) return;

  const width = container.clientWidth;
  const height = container.clientHeight;

  if (!width || !height) return;

  earthCamera.aspect = width / height;
  earthCamera.updateProjectionMatrix();
  earthRenderer.setSize(width, height);
}

/* =========================================
   2. SATELLITE TRACKING - CELESTRAK
   ========================================= */

const SATELLITE_URL =
  "https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=tle";

let satellites = [];
let selectedSatellite = null;
let satelliteTimer = null;

function parseTLE(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const result = [];

  for (let i = 0; i < lines.length - 2; i++) {
    if (lines[i + 1].startsWith("1 ") && lines[i + 2].startsWith("2 ")) {
      result.push({
        name: lines[i],
        line1: lines[i + 1],
        line2: lines[i + 2]
      });
      i += 2;
    }
  }

  return result;
}

async function loadSatellites() {
  const list = $("satellite-list");
  if (!list) return;

  list.innerHTML = '<p class="muted">Loading satellite records...</p>';
  setText("satellite-feed-note", "Connecting to CelesTrak...");

  try {
    let tleText = null;

    // Try the live data source first.
    const response = await fetch(SATELLITE_URL, { cache: "no-store" });

    if (!response.ok) {
      throw new Error("Satellite service returned " + response.status);
    }

    tleText = await response.text();

    if (!tleText.includes("\n1 ") && !tleText.includes("\r\n1 ")) {
      throw new Error("The satellite feed did not return valid TLE data.");
    }

    localStorage.setItem("orbitx-stations-tle", tleText);
    localStorage.setItem("orbitx-stations-time", Date.now().toString());

    satellites = parseTLE(tleText);
    setText("satellite-feed-note", "Live CelesTrak data loaded at " + localTime());
  } catch (error) {
    console.warn("Live satellite feed unavailable:", error);

    const cached = localStorage.getItem("orbitx-stations-tle");

    if (cached) {
      satellites = parseTLE(cached);
      setText("satellite-feed-note", "Showing cached satellite data. Live feed unavailable.");
    } else {
      list.innerHTML =
        '<p class="muted">Unable to load satellite data. Check your internet connection or try again later.</p>';
      setText("satellite-feed-note", "CelesTrak connection unavailable.");
      setText("mission-satellites", "Feed unavailable");
      setText("mission-satellite-time", "No satellite data loaded");
      setFeedStatus("Partial");
      updateOverallStatus();
      return;
    }
  }

  if (!satellites.length) {
    list.innerHTML = '<p class="muted">No satellite records found.</p>';
    return;
  }

  renderSatelliteList(satellites);

  setText(
    "mission-satellites",
    satellites.length + " records loaded"
  );

  setText("mission-satellite-time", "Updated " + localTime());
  setText("hero-satellite-count", satellites.length);

  if (!selectedSatellite || !satellites.some(s => s.name === selectedSatellite.name)) {
    selectSatellite(satellites[0]);
  } else {
    selectSatellite(
      satellites.find(s => s.name === selectedSatellite.name)
    );
  }

  updateOverallStatus();
}

function renderSatelliteList(items) {
  const list = $("satellite-list");
  if (!list) return;

  list.innerHTML = "";

  items.forEach((satelliteData) => {
    const button = document.createElement("button");
    button.className = "satellite-item";

    if (
      selectedSatellite &&
      selectedSatellite.name === satelliteData.name
    ) {
      button.classList.add("active");
    }

    const title = document.createElement("strong");
    title.textContent = satelliteData.name;

    const subtitle = document.createElement("span");
    subtitle.textContent = "NORAD ID: " + satelliteData.line1.substring(2, 7).trim();

    button.appendChild(title);
    button.appendChild(subtitle);

    button.addEventListener("click", () => {
      selectSatellite(satelliteData);
    });

    list.appendChild(button);
  });
}

function selectSatellite(satelliteData) {
  if (!satelliteData) return;

  selectedSatellite = satelliteData;

  setText("selected-name", satelliteData.name);
  setText(
    "selected-description",
    "Orbital information calculated from the satellite's latest available TLE data."
  );

  const noradId = satelliteData.line1.substring(2, 7).trim();
  setText("sat-id", noradId);

  const inclination = Number(
    satelliteData.line2.substring(8, 16).trim()
  );

  setText(
    "sat-inclination",
    Number.isFinite(inclination) ? inclination.toFixed(2) + "°" : "--"
  );

  setText("sat-source", "Source: CelesTrak TLE data. Position is an estimate.");

  renderSatelliteList(
    satellites.filter(s =>
      s.name.toLowerCase().includes(
        ($("satellite-search")?.value || "").toLowerCase()
      )
    )
  );

  updateSatellitePosition();
}

function updateSatellitePosition() {
  if (!selectedSatellite || typeof satellite === "undefined") return;

  try {
    const satrec = satellite.twoline2satrec(
      selectedSatellite.line1,
      selectedSatellite.line2
    );

    const now = new Date();
    const positionAndVelocity = satellite.propagate(satrec, now);

    const positionEci = positionAndVelocity.position;

    if (
      !positionEci ||
      typeof positionEci.x !== "number" ||
      !Number.isFinite(positionEci.x)
    ) {
      throw new Error("Satellite position is not available.");
    }

    const gmst = satellite.gstime(now);
    const geodetic = satellite.eciToGeodetic(positionEci, gmst);

    const latitude = satellite.degreesLat(geodetic.latitude);
    const longitude = satellite.degreesLong(geodetic.longitude);
    const altitude = geodetic.height;

    setText("sat-latitude", latitude.toFixed(2) + "°");
    setText("sat-longitude", longitude.toFixed(2) + "°");
    setText("sat-altitude", altitude.toFixed(1) + " km");
    setText("sat-position-time", localTime());
    setText("sat-source", "Estimated position calculated from TLE data at " + localTime());

  } catch (error) {
    console.warn("Satellite position error:", error);
    setText("sat-latitude", "--");
    setText("sat-longitude", "--");
    setText("sat-altitude", "--");
    setText("sat-position-time", "Unavailable");
  }
}

function startSatelliteTimer() {
  if (satelliteTimer) clearInterval(satelliteTimer);

  satelliteTimer = setInterval(() => {
    updateSatellitePosition();
  }, 5000);
}

/* =========================================
   3. NASA EARTH OBSERVATION GALLERY
   ========================================= */

const NASA_EPIC_URL = "https://epic.gsfc.nasa.gov/api/natural";

async function loadEarthImage() {
  const image = $("earth-image");

  if (!image) return;

  setText("image-status", "Requesting the latest available NASA EPIC image...");

  try {
    const response = await fetch(NASA_EPIC_URL, { cache: "no-store" });

    if (!response.ok) {
      throw new Error("NASA EPIC returned " + response.status);
    }

    const images = await response.json();

    if (!Array.isArray(images) || images.length === 0) {
      throw new Error("No image records were returned.");
    }

    const latest = images[images.length - 1];
    const dateParts = latest.date.split(" ")[0].split("-");

    const year = dateParts[0];
    const month = dateParts[1];
    const day = dateParts[2];

    const imageUrl =
      `https://epic.gsfc.nasa.gov/archive/natural/${year}/${month}/${day}/jpg/${latest.image}.jpg`;

    image.onload = () => {
      setText("image-status", "NASA EPIC image loaded successfully.");
      setText("mission-imagery", "Available");
      setText("mission-imagery-time", "Loaded " + localTime());
      updateOverallStatus();
    };

    image.onerror = () => {
      setText("image-status", "NASA returned image information, but the image could not be loaded.");
      setText("mission-imagery", "Image unavailable");
      updateOverallStatus();
    };

    image.src = imageUrl;

    setText("image-caption", "Earth Observation - " + latest.image);
    setText("image-description", "Natural-colour Earth observation image from NASA's EPIC service.");
    setText("image-date", "Image date: " + latest.date);

    const link = $("image-link");
    if (link) link.href = "https://epic.gsfc.nasa.gov/";

    setText("mission-imagery", "Loading image...");
  } catch (error) {
    console.error("NASA EPIC error:", error);
    setText("image-status", "NASA EPIC is unavailable right now. Please try again later.");
    setText("mission-imagery", "Feed unavailable");
    setText("mission-imagery-time", "No image loaded");
    updateOverallStatus();
  }
}

/* =========================================
   4. NOAA SPACE WEATHER CENTER
   ========================================= */

const NOAA_URLS = {
  solar: "https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json",
  kp: "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
  xray: "https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json"
};

let weatherFeedsAvailable = 0;
let weatherFeedChecked = false;
let latestWeather = {
  solar: null,
  kp: null,
  xray: null
};

async function fetchNOAA(url) {
  const response = await fetch(url, { cache: "no-store" });

  if (!response.ok) {
    throw new Error("NOAA response: " + response.status);
  }

  return response.json();
}

// NOAA feeds can use either object records or a header row followed by arrays.
function getNOAARows(data) {
  if (!Array.isArray(data) || data.length === 0) return [];

  if (Array.isArray(data[0])) {
    const headers = data[0].map(value =>
      String(value).trim().toLowerCase()
    );

    return data.slice(1).map(row => {
      const object = {};
      headers.forEach((header, index) => {
        object[header] = row[index];
      });
      return object;
    });
  }

  return data.filter(row => row && typeof row === "object");
}

function findNumber(row, possibleKeys) {
  if (!row) return null;

  const keys = Object.keys(row);

  for (const possibleKey of possibleKeys) {
    const foundKey = keys.find(
      key => key.toLowerCase() === possibleKey.toLowerCase()
    );

    if (foundKey !== undefined) {
      const value = Number(row[foundKey]);

      if (row[foundKey] !== "" && row[foundKey] !== null && Number.isFinite(value)) {
        return value;
      }
    }
  }

  return null;
}

function findValue(row, possibleKeys) {
  if (!row) return null;

  const keys = Object.keys(row);

  for (const possibleKey of possibleKeys) {
    const foundKey = keys.find(
      key => key.toLowerCase() === possibleKey.toLowerCase()
    );

    if (foundKey !== undefined && row[foundKey] !== undefined) {
      return row[foundKey];
    }
  }

  return null;
}

function formatReadingTime(row) {
  const value = findValue(row, [
    "time_tag",
    "time",
    "timestamp",
    "date"
  ]);

  return value ? String(value) : "Source timestamp unavailable";
}

function getWeatherAssessment(kp) {
  if (kp === null) return "Geomagnetic assessment unavailable.";

  if (kp < 4) return "Quiet geomagnetic conditions.";
  if (kp < 5) return "Unsettled geomagnetic conditions.";
  if (kp < 6) return "Minor geomagnetic storm conditions.";
  if (kp < 7) return "Moderate geomagnetic storm conditions.";
  if (kp < 8) return "Strong geomagnetic storm conditions.";

  return "Very strong geomagnetic storm conditions.";
}

async function loadWeather() {
  setText("weather-message", "Fetching NOAA space weather measurements...");
  setText("weather-updated", "Checking feeds at " + localTime());

  const results = await Promise.allSettled([
    fetchNOAA(NOAA_URLS.solar),
    fetchNOAA(NOAA_URLS.kp),
    fetchNOAA(NOAA_URLS.xray)
  ]);

  weatherFeedsAvailable = 0;

  // Solar wind speed
  if (results[0].status === "fulfilled") {
    try {
      const data = results[0].value;
      const rows = getNOAARows(data);
      const row = rows.length ? rows[rows.length - 1] : data;

      const speed = findNumber(row, [
        "proton_speed",
        "speed",
        "wind_speed",
        "value"
      ]);

      if (speed !== null) {
        latestWeather.solar = speed;
        weatherFeedsAvailable++;

        setText("solar-speed", speed.toFixed(1));
        setText("solar-updated", formatReadingTime(row));
      } else {
        throw new Error("Solar speed value not found.");
      }
    } catch (error) {
      setText("solar-speed", "Unavailable");
      setText("solar-updated", "Could not read feed");
      console.warn(error);
    }
  } else {
    setText("solar-speed", "Unavailable");
    setText("solar-updated", "Feed connection failed");
  }

  // Planetary Kp index
  if (results[1].status === "fulfilled") {
    try {
      const rows = getNOAARows(results[1].value);
      const row = rows.length ? rows[rows.length - 1] : null;

      const kp = findNumber(row, [
        "kp",
        "kp_index",
        "estimated_kp",
        "k_index"
      ]);

      if (kp !== null && kp >= 0 && kp <= 9) {
        latestWeather.kp = kp;
        weatherFeedsAvailable++;

        setText("kp-index", kp.toFixed(1));
        setText("kp-updated", formatReadingTime(row));
      } else {
        throw new Error("Kp value not found or invalid.");
      }
    } catch (error) {
      setText("kp-index", "Unavailable");
      setText("kp-updated", "Could not read feed");
      console.warn(error);
    }
  } else {
    setText("kp-index", "Unavailable");
    setText("kp-updated", "Feed connection failed");
  }

  // GOES X-ray flux
  if (results[2].status === "fulfilled") {
    try {
      const rows = getNOAARows(results[2].value);

      const preferredRows = rows.filter(row => {
        const energy = findValue(row, ["energy"]);
        return energy && String(energy).includes("0.1-0.8");
      });

      const candidates = preferredRows.length ? preferredRows : rows;
      const validRows = candidates.filter(row =>
        findNumber(row, ["flux"]) !== null
      );

      const row = validRows.length
        ? validRows[validRows.length - 1]
        : null;

      const flux = findNumber(row, ["flux"]);

      if (flux !== null && flux >= 0) {
        latestWeather.xray = flux;
        weatherFeedsAvailable++;

        setText("xray-value", flux.toExponential(2));
        setText("xray-updated", formatReadingTime(row));
      } else {
        throw new Error("X-ray flux value not found.");
      }
    } catch (error) {
      setText("xray-value", "Unavailable");
      setText("xray-updated", "Could not read feed");
      console.warn(error);
    }
  } else {
    setText("xray-value", "Unavailable");
    setText("xray-updated", "Feed connection failed");
  }

  // Overall weather assessment
  setText("weather-message", getWeatherAssessment(latestWeather.kp));
  setText("weather-updated", "Last checked: " + localTime());

  setText(
    "mission-weather",
    weatherFeedsAvailable + " / 3 feeds available"
  );

  setText("mission-weather-time", "Checked " + localTime());

  setHeroStatus(
    latestWeather.kp === null ? "Unavailable" :
      latestWeather.kp < 5 ? "Quiet" : "Active",
    weatherFeedsAvailable + " / 3"
  );

  weatherFeedChecked = true;

  updateOverallStatus();
}

/* =========================================
   5. MISSION DASHBOARD STATUS
   ========================================= */

function updateOverallStatus() {
  const checks = [];

  // Satellite data
  checks.push(satellites.length > 0);

  // Weather data
  checks.push(weatherFeedsAvailable > 0);

  // NASA image
  const image = $("earth-image");
  checks.push(Boolean(image && image.complete && image.naturalWidth > 0));

  const available = checks.filter(Boolean).length;

  if (available === 3) {
    setFeedStatus("All systems available");
  } else if (available > 0) {
    setFeedStatus("Partial");
  } else {
    setFeedStatus("Unavailable");
  }

  setText("mission-feed-detail", available + " of 3 main services available");
}

/* =========================================
   6. ORBITX SPACE ASSISTANT
   ========================================= */

function addChatMessage(message, type) {
  const chat = $("chat-messages");
  if (!chat) return;

  const bubble = document.createElement("div");
  bubble.className = "message " +
    (type === "user" ? "user-message" : "bot-message");

  // textContent keeps user input from being interpreted as HTML.
  bubble.textContent = message;

  chat.appendChild(bubble);
  chat.scrollTop = chat.scrollHeight;
}

function getAssistantReply(question) {
  const q = question.toLowerCase();

  if (q.includes("satellite") || q.includes("norad") || q.includes("orbit")) {
    return "A satellite is an object that travels around a planet or another body. Artificial satellites are used for communication, navigation, weather forecasting and Earth observation. OrbitX uses CelesTrak orbital data to show satellite information.";
  }

  if (q.includes("earth") || q.includes("epic") || q.includes("gallery")) {
    return "Earth observation means studying our planet using satellites and space-based instruments. NASA's EPIC instrument captures images of the sunlit side of Earth.";
  }

  if (q.includes("solar wind") || q.includes("wind speed")) {
    return "Solar wind is a stream of charged particles released by the Sun. It travels through space and interacts with Earth's magnetic environment. OrbitX displays measurements from NOAA's solar wind data feed.";
  }

  if (q.includes("kp") || q.includes("geomagnetic")) {
    return "The Kp index is a scale from 0 to 9 used to describe geomagnetic activity. Higher values indicate stronger disturbances in Earth's magnetic field. It is reported in 3-hour intervals.";
  }

  if (q.includes("xray") || q.includes("x-ray") || q.includes("flare")) {
    return "Solar X-ray measurements help scientists monitor solar activity. Strong solar flares can affect radio communications and parts of Earth's space environment.";
  }

  if (q.includes("noaa")) {
    return "NOAA's Space Weather Prediction Center monitors solar activity and space weather. OrbitX uses public NOAA data feeds for solar wind, Kp index and GOES X-ray readings.";
  }

  if (q.includes("nasa")) {
    return "NASA is the United States space agency. It conducts space exploration, Earth science, astronomy and technology research. OrbitX uses NASA's EPIC service for Earth imagery.";
  }

  if (q.includes("iss") || q.includes("international space station")) {
    return "The International Space Station is a research laboratory in low Earth orbit. It supports scientific experiments and international cooperation in space.";
  }

  if (q.includes("who are you") || q.includes("what are you")) {
    return "I am the OrbitX educational Space Assistant. I can explain basic topics about satellites, Earth observation, NASA, NOAA and space weather.";
  }

  if (q.includes("hello") || q.includes("hi ") || q === "hi" || q.includes("hey")) {
    return "Hello! Welcome to OrbitX. What would you like to explore about space today?";
  }

  return "That's an interesting space question! I can currently explain satellites, orbital data, NASA Earth imagery, solar wind, the Kp index, X-ray flux and space exploration. Try asking about one of these topics.";
}

function setupAssistant() {
  const form = $("chat-form");
  const input = $("chat-input");

  if (!form || !input) return;

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const question = input.value.trim();
    if (!question) return;

    addChatMessage(question, "user");
    input.value = "";

    const reply = getAssistantReply(question);

    setTimeout(() => {
      addChatMessage(reply, "bot");
    }, 350);
  });
}

/* =========================================
   7. SEARCH AND BUTTON EVENTS
   ========================================= */

function setupEvents() {
  $("refresh-satellites")?.addEventListener("click", loadSatellites);
  $("refresh-weather")?.addEventListener("click", loadWeather);
  $("refresh-image")?.addEventListener("click", loadEarthImage);

  $("satellite-search")?.addEventListener("input", (event) => {
    const query = event.target.value.toLowerCase();

    const filtered = satellites.filter(item =>
      item.name.toLowerCase().includes(query)
    );

    renderSatelliteList(filtered);
  });

  setupAssistant();
}

/* =========================================
   8. AUTOMATIC DATA REFRESH
   ========================================= */

function startAutomaticUpdates() {
  // Refresh NOAA feeds every 2 minutes.
  // The source itself may publish some readings less frequently.
  setInterval(() => {
    loadWeather();
  }, 120000);

  // Refresh NASA imagery every 15 minutes.
  setInterval(() => {
    loadEarthImage();
  }, 900000);

  // Refresh satellite catalogue every 30 minutes.
  setInterval(() => {
    loadSatellites();
  }, 1800000);
}

/* =========================================
   9. START ORBITX
   ========================================= */

function startOrbitX() {
  initEarth();
  setupEvents();

  loadSatellites();
  loadEarthImage();
  loadWeather();

  startSatelliteTimer();
  startAutomaticUpdates();
}

document.addEventListener("DOMContentLoaded", startOrbitX);
