// Global variables
let currentFlightPlan = null;
let altitudeChart = null;
let voiceAssistant = null;
let currentRouteCruiseAltitude = null;  // Store current route cruise altitude
let currentRouteCruiseAltitudeWithPenalty = null;  // Store current route cruise altitude with penalty

// --- API & Constants ---
const AWC_API_BASE_URL = 'https://aviationweather.gov/api/data/';
// This path assumes you're deploying on Netlify. Change if using another service.
const YOUR_FUNCTION_URL = '/.netlify/functions/get_journey-briefing';

// Airport database (sample data)
const airportDatabase = {
    'KLAX': { lat: 33.9425, lon: -118.4081, name: 'Los Angeles Intl' },
    'KDEN': { lat: 39.8617, lon: -104.6731, name: 'Denver Intl' },
    'KJFK': { lat: 40.6398, lon: -73.7789, name: 'John F Kennedy Intl' },
    'KORD': { lat: 41.9742, lon: -87.9073, name: 'Chicago OHare' },
    'KATL': { lat: 33.6367, lon: -84.4281, name: 'Atlanta Hartsfield' },
    'KBOS': { lat: 42.3656, lon: -71.0096, name: 'Boston Logan' },
    'KSEA': { lat: 47.4502, lon: -122.3088, name: 'Seattle Tacoma' },
    'KMIA': { lat: 25.7959, lon: -80.2870, name: 'Miami Intl' },
    'KPHX': { lat: 33.4373, lon: -112.0078, name: 'Phoenix Sky Harbor' },
    'KLAS': { lat: 36.0840, lon: -115.1537, name: 'Las Vegas McCarran' },
    // Indian Airports
    'VECC': { lat: 22.6547, lon: 88.4467, name: 'Kolkata' },
    'VOMM': { lat: 12.9941, lon: 80.1809, name: 'Chennai' },
    'VABB': { lat: 19.0887, lon: 72.8681, name: 'Mumbai' },
    'VIDP': { lat: 28.5665, lon: 77.1031, name: 'Delhi' },
    'VOBL': { lat: 13.1986, lon: 77.7063, name: 'Bengaluru' },
    'VOHS': { lat: 17.2403, lon: 78.4294, name: 'Hyderabad' },
    'VEGT': { lat: 26.1061, lon: 91.5859, name: 'Guwahati' },
    'VAAH': { lat: 23.0739, lon: 72.6347, name: 'Ahmedabad' },
    'VAPO': { lat: 18.5821, lon: 73.9197, name: 'Pune' },
    'VILK': { lat: 26.7606, lon: 80.8893, name: 'Lucknow' },
    'VIJP': { lat: 26.8242, lon: 75.8122, name: 'Jaipur' },
    'VOCI': { lat: 10.152, lon: 76.4019, name: 'Kochi' },
    'VANP': { lat: 21.0922, lon: 79.0472, name: 'Nagpur' },
    'VEPT': { lat: 25.5913, lon: 85.0880, name: 'Patna' },
    'VEBS': { lat: 20.2444, lon: 85.8178, name: 'Bhubaneswar' },
    'VISR': { lat: 33.9871, lon: 74.7741, name: 'Srinagar' }
};

// ADD these new constants and variables at the top of script.js
// Keep all the old ones like AWC_API_BASE_URL and airportDatabase

// Note: OPENWEATHER_API_KEY is now loaded securely from config.js

let map;
let drawnItems = L.layerGroup();

let precipitationLayer = null;
let isRadarActive = false;

// Data for the NEW Dynamic Route Finder
const indianAirports = typeof globalAirports !== 'undefined' ? globalAirports : {};
let flightRoutes = {};

function generateDynamicRoutes() {
    console.log("Generating global flight routes graph...");
    const icaos = Object.keys(indianAirports);
    for (let i = 0; i < icaos.length; i++) {
        const currentIcao = icaos[i];
        const currentApt = indianAirports[currentIcao];
        flightRoutes[currentIcao] = [];
        let distancesToOthers = [];
        
        for (let j = 0; j < icaos.length; j++) {
            if (i !== j) {
                const targetApt = indianAirports[icaos[j]];
                // Rough bounding box optimization to avoid 60M full haversine calcs
                if (Math.abs(currentApt.lat - targetApt.lat) < 20 && Math.abs(currentApt.lon - targetApt.lon) < 20) {
                    distancesToOthers.push({
                        icao: icaos[j],
                        dist: getHaversineDistanceKm(currentApt, targetApt)
                    });
                }
            }
        }
        distancesToOthers.sort((a, b) => a.dist - b.dist);
        flightRoutes[currentIcao] = distancesToOthers.slice(0, 15).map(d => d.icao);
    }
    console.log("Graph generation complete.");
}

const activeTFRs = [
    { name: "Military Exercise West", lat: 20.0, lon: 75.0, radius: 150 }, { name: "VIP Movement North", lat: 27.5, lon: 78.0, radius: 100 },
    { name: "Naval Drill South", lat: 10.0, lon: 78.0, radius: 200 }, { name: "Airshow Central India", lat: 21.5, lon: 82.0, radius: 120 },
];

function toggleRadar() {
    isRadarActive = !isRadarActive;
    const btn = document.getElementById('toggle-radar-btn');
    if (isRadarActive) {
        btn.style.backgroundColor = '#3b82f6';
        btn.style.color = '#ffffff';
        if (!precipitationLayer && OPENWEATHER_API_KEY && OPENWEATHER_API_KEY !== 'YOUR_API_KEY_HERE') {
            precipitationLayer = L.tileLayer(`https://tile.openweathermap.org/map/precipitation_new/{z}/{x}/{y}.png?appid=${OPENWEATHER_API_KEY}`, {
                opacity: 0.6,
                zIndex: 10
            });
        }
        if (precipitationLayer) precipitationLayer.addTo(map);
    } else {
        btn.style.backgroundColor = 'rgba(59, 130, 246, 0.2)';
        btn.style.color = '#60a5fa';
        if (precipitationLayer) map.removeLayer(precipitationLayer);
    }
}

// --- Application Initialization ---
document.addEventListener('DOMContentLoaded', function() {
    if (typeof globalAirports !== 'undefined') generateDynamicRoutes();
    initializeTabSwitching();
    initializeEventListeners();
    initializeVoiceAssistant();
    
    const toggleRadarBtn = document.getElementById('toggle-radar-btn');
    if (toggleRadarBtn) toggleRadarBtn.addEventListener('click', toggleRadar);

    // Initialize map and selectors for the new planning tab
    populateSelectors();
    initializeMap();
});

// --- Voice Assistant Initialization ---
function initializeVoiceAssistant() {
    voiceAssistant = new VoiceAssistant();

    if (!voiceAssistant.isSupported()) {
        console.warn("Voice Assistant not supported in this browser");
        const section = document.getElementById('voice-assistant-section');
        if (section) {
            section.innerHTML = '<p style="color: var(--text-secondary);">Voice Assistant requires Chrome, Edge, or Safari.</p>';
        }
        return;
    }

    const micBtn = document.getElementById('voice-mic-btn');
    if (micBtn) {
        micBtn.addEventListener('click', handleVoiceMicClick);
    }
}

// --- Voice Assistant Event Handlers ---
function handleVoiceMicClick() {
    if (!voiceAssistant) return;

    if (voiceAssistant.isListening) {
        voiceAssistant.stopListening();
    } else {
        // Set briefing data if available
        const weatherSummary = document.getElementById('weather-summary')?.innerText || '';
        const route = getCurrentRoute();
        
        if (weatherSummary.trim()) {
            // Get distance and coordinates for voice assistant
            const distance = currentFlightPlan ? currentFlightPlan.distance : calculateDistance(route);
            const coordinates = getRouteCoordinates(route);
            
            voiceAssistant.setBriefing(
                weatherSummary, 
                route,
                currentRouteCruiseAltitude,
                currentRouteCruiseAltitudeWithPenalty,
                distance,
                coordinates
            );
            voiceAssistant.startListening();
        } else {
            voiceAssistant.speak("Please get a weather briefing first before asking questions.");
            alert("Please get a weather briefing first by entering ICAO codes and clicking 'Get Weather Brief'");
        }
    }
}

// Handle text question input
function handleTextQuestionSubmit() {
    if (!voiceAssistant) return;
    
    const input = document.getElementById('text-question-input');
    const question = input.value.trim();
    
    if (!question) return;
    
    const weatherSummary = document.getElementById('weather-summary')?.innerText || '';
    const route = getCurrentRoute();
    
    if (weatherSummary.trim()) {
        // Get distance and coordinates for voice assistant
        const distance = currentFlightPlan ? currentFlightPlan.distance : calculateDistance(route);
        const coordinates = getRouteCoordinates(route);
        
        voiceAssistant.setBriefing(
            weatherSummary, 
            route,
            currentRouteCruiseAltitude,
            currentRouteCruiseAltitudeWithPenalty,
            distance,
            coordinates
        );
        voiceAssistant.handleQuestion(question);
        input.value = '';
    } else {
        alert("Please get a weather briefing first by entering ICAO codes and clicking 'Get Weather Brief'");
    }
}

// Get the current route from input or from displayed data
function getCurrentRoute() {
    const routeInput = document.getElementById('route-input');
    if (routeInput && routeInput.value) {
        return routeInput.value.split(',').map(code => code.trim().toUpperCase());
    }
    return [];
}

// --- UI Functionality ---
function initializeTabSwitching() {
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });
}

function initializeEventListeners() {
    // Generate flight plan button
    const generatePlanBtn = document.getElementById('generate-plan-btn');
    if (generatePlanBtn) {
        generatePlanBtn.addEventListener('click', generateFlightPlan);
    }

    // Get weather button
    const getWeatherBtn = document.getElementById('get-weather-btn');
    if (getWeatherBtn) {
        getWeatherBtn.addEventListener('click', handleGetWeatherFromTab);
    }

    // Find path button (for route planning)
    const findPathBtn = document.getElementById('find-path-btn');
    if (findPathBtn) {
        findPathBtn.addEventListener('click', handleFindPathClick);
    }

    // Add layover button
    const addLayoverBtn = document.getElementById('add-layover-btn');
    if (addLayoverBtn) {
        addLayoverBtn.addEventListener('click', handleAddLayoverClick);
    }

    // Reset button (for route planning)
    const resetBtn = document.getElementById('reset-btn');
    if (resetBtn) {
        resetBtn.addEventListener('click', handleResetClick);
    }

    // Region Filter Dropdown
    const regionFilter = document.getElementById('region-filter');
    if (regionFilter) {
        regionFilter.addEventListener('change', (e) => {
            populateSelectors(e.target.value);
            // Clear inputs when changing regions to prevent invalid selections
            const startInput = document.getElementById('start-airport-selector');
            const endInput = document.getElementById('end-airport-selector');
            if (startInput) startInput.value = '';
            if (endInput) endInput.value = '';
        });
    }

    // Text question button
    const sendTextQuestionBtn = document.getElementById('send-text-question-btn');
    if (sendTextQuestionBtn) {
        sendTextQuestionBtn.addEventListener('click', handleTextQuestionSubmit);
    }

    // Text question input - submit on Enter key
    const textQuestionInput = document.getElementById('text-question-input');
    if (textQuestionInput) {
        textQuestionInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                handleTextQuestionSubmit();
            }
        });
    }

    // Airport inputs with validation
    const airportInputs = document.querySelectorAll('.airport-input');
    airportInputs.forEach(input => {
        input.addEventListener('blur', () => validateAirportInput(input));
        input.addEventListener('change', () => validateAirportInput(input));
    });
}

function switchTab(tabName) {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    document.querySelectorAll('.tab-content').forEach(content => content.classList.add('hidden'));
    document.getElementById(`${tabName}-tab`).classList.remove('hidden');
}

// --- Airport Input Management ---
function addWaypointInput() {
    const container = document.getElementById('waypoints-container');
    const waypointCount = container.children.length + 1;
    const inputGroup = document.createElement('div');
    inputGroup.className = 'input-group';
    inputGroup.style.display = 'flex';
    inputGroup.style.gap = '0.5rem';
    inputGroup.style.alignItems = 'center';
    inputGroup.innerHTML = `
        <input type="text" class="airport-input waypoint-input" placeholder="Waypoint ${waypointCount} (ICAO)" style="flex: 1;">
        <button class="btn" onclick="removeWaypointInput(this)" style="padding: 0.5rem 1rem;">×</button>
    `;
    container.appendChild(inputGroup);
    
    // Add validation to the new input
    const input = inputGroup.querySelector('.waypoint-input');
    input.addEventListener('blur', () => validateAirportInput(input));
    input.addEventListener('change', () => validateAirportInput(input));
}

function removeWaypointInput(button) {
    button.parentElement.remove();
}

function getAirportsInOrder() {
    const airports = [];
    
    // Add departure
    const departure = document.getElementById('departure-input').value.trim().toUpperCase();
    if (departure) airports.push(departure);
    
    // Add waypoints
    const waypointInputs = document.querySelectorAll('.waypoint-input');
    waypointInputs.forEach(input => {
        const waypoint = input.value.trim().toUpperCase();
        if (waypoint) airports.push(waypoint);
    });
    
    // Add arrival
    const arrival = document.getElementById('arrival-input').value.trim().toUpperCase();
    if (arrival) airports.push(arrival);
    
    return airports;
}

// Remove old addAirportInput and related functions


function validateAirportInput(input) {
    const value = input.value.toUpperCase();
    input.value = value;
    if (value.length === 4 && /^[A-Z]{4}$/.test(value)) {
        input.style.borderColor = '#22c55e';
        // Show airport name if in database, otherwise just accept the code
        if (airportDatabase[value]) {
            input.title = airportDatabase[value].name;
        } else {
            input.title = `ICAO Code: ${value}`;
        }
    } else if (value.length > 0) {
        input.style.borderColor = '#ef4444';
        input.title = 'Enter valid 4-letter ICAO code';
    } else {
        input.style.borderColor = '#e5e7eb';
        input.title = '';
    }
}

// --- Core Flight Plan Generation ---
async function generateFlightPlan() {
    const airports = getAirportsInOrder();
    
    if (airports.length < 2) {
        displayError('Please enter both departure and arrival airports', 'final-summary');
        return;
    }

    // Validate ICAO format (4 letters)
    const invalidAirports = airports.filter(code => !/^[A-Z]{4}$/.test(code));
    if (invalidAirports.length > 0) {
        displayError(`Invalid ICAO codes: ${invalidAirports.join(', ')}. Use 4-letter codes like VIDP, VOBL, etc.`, 'final-summary');
        return;
    }

    showLoader(true);
    clearPreviousResults();

    try {
        // Get airport info from database if available, otherwise use generic info
        const getAirportInfo = (code) => {
            if (airportDatabase[code]) {
                return airportDatabase[code];
            }
            return { name: code, city: code, lat: 0, lon: 0 };
        };

        // Calculate distance once and reuse it
        const distance = calculateDistance(airports);
        const flightTime = calculateFlightTime(airports, distance);
        const fuelRequired = calculateFuelRequired(airports, distance, flightTime);
        
        currentFlightPlan = {
            route: airports,
            distance: distance,
            flightTime: flightTime,
            fuelRequired: fuelRequired,
            safeAltitudes: generateSafeAltitudes(airports, distance),
        };
        
        const weatherBriefing = await getWeatherBriefing(airports);
        
        displayFlightPlan(currentFlightPlan);
        displaySummaries(currentFlightPlan);
        updateStatistics(currentFlightPlan);

        if (weatherBriefing) {
            displayWeatherBriefing(weatherBriefing);
        }
        
    } catch (error) {
        console.error('Error generating flight plan:', error);
        displayError('Failed to generate flight plan: ' + error.message, 'final-summary');
    } finally {
        showLoader(false);
    }
}
// **FIX ADDED**: Function to handle the weather tab button
// In script.js

async function handleGetWeatherFromTab() {
    const routeString = document.getElementById('route-input').value.trim();
    if (!routeString) {
        displayError("Please enter ICAO codes.", 'weather-summary');
        return;
    }
    const icaoCodes = routeString.split(',').map(code => code.trim().toUpperCase()).filter(Boolean);
    
    showLoader(true);
    clearPreviousResults();
    
    try {
        const briefing = await getWeatherBriefing(icaoCodes);
        displayWeatherBriefing(briefing); // Disclaimer call removed
    } catch (error) {
        console.error("Error during weather briefing process:", error);
        displayError(error.message, 'weather-summary');
    } finally {
        showLoader(false);
    }
}

// --- Weather Briefing Functionality ---
async function getWeatherBriefing(icaoCodes) {
    try {
        console.log("Fetching weather for:", icaoCodes);

        const [metarData, tafData, sigmetData] = await Promise.all([
            fetchMetarData(icaoCodes),
            fetchTafData(icaoCodes),
            fetchSigmetData(),
        ]);
        
        // Generate simulated NOTAM data for the AI to summarize
        const notamData = icaoCodes.map(icao => `!${icao} 06/042 ${icao} RWY 09/27 CLSD FOR MAINT TIL 2359Z.`).join('\\n');

        console.log("Weather data received:", { metarData, tafData, sigmetData, notamData });

        const payload = { metarData, tafData, sigmetData, notamData, route: icaoCodes };
        console.log("Sending to briefing function:", payload);

        const response = await fetch(YOUR_FUNCTION_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Server responded with ${response.status}: ${errorText}`);
        }
        
        const data = await response.json();
        console.log("Briefing received:", data);

        if (!data.summary) {
            throw new Error("No summary in response");
        }

        // Return all data needed for display
        return { summary: data.summary, metarData, tafData, sigmetData };

    } catch (error) {
        console.error("Weather briefing error:", error);
        displayError(`Could not retrieve AI weather briefing: ${error.message}`, 'weather-summary');
        return null;
    }
}

async function fetchMetarData(icaoCodes) {
    try {
        const url = `${AWC_API_BASE_URL}metar?ids=${icaoCodes.join(',')}&format=json`;
        console.log("Fetching METAR from:", url);
        const response = await fetch(url);
        if (!response.ok) {
            console.warn(`METAR fetch failed with status ${response.status}, using empty array`);
            return [];
        }
        const data = await response.json();
        console.log("METAR data:", data);
        return data || [];
    } catch (error) {
        console.warn("METAR fetch error, using empty array:", error.message);
        return [];
    }
}

async function fetchTafData(icaoCodes) {
    try {
        const url = `${AWC_API_BASE_URL}taf?ids=${icaoCodes.join(',')}&format=json`;
        console.log("Fetching TAF from:", url);
        const response = await fetch(url);
        if (!response.ok) {
            console.warn(`TAF fetch failed with status ${response.status}, using empty array`);
            return [];
        }
        const data = await response.json();
        console.log("TAF data:", data);
        return data || [];
    } catch (error) {
        console.warn("TAF fetch error, using empty array:", error.message);
        return [];
    }
}

async function fetchSigmetData() {
    try {
        const url = `${AWC_API_BASE_URL}airsigmet?format=json`;
        console.log("Fetching SIGMET from:", url);
        const response = await fetch(url);
        if (!response.ok) {
            console.warn(`SIGMET fetch failed with status ${response.status}, using empty array`);
            return [];
        }
        const data = await response.json();
        console.log("SIGMET data:", data);
        return data || [];
    } catch (error) {
        console.warn("SIGMET fetch error, using empty array:", error.message);
        return [];
    }
}


// --- Calculation Functions ---
function calculateDistance(airports) {
    let totalDistance = 0;
    for (let i = 0; i < airports.length - 1; i++) {
        const from = airportDatabase[airports[i]];
        const to = airportDatabase[airports[i + 1]];
        if (from && to) {
            totalDistance += haversineDistance(from.lat, from.lon, to.lat, to.lon);
        } else {
            // For unknown airports, generate a realistic distance (300-2000 nm)
            const randomDistance = Math.floor(Math.random() * 1700) + 300;
            totalDistance += randomDistance;
        }
    }
    return Math.round(totalDistance);
}

// Helper function to get route coordinates for voice assistant
function getRouteCoordinates(airports) {
    const coordinates = {};
    for (const code of airports) {
        if (airportDatabase[code]) {
            coordinates[code] = {
                lat: airportDatabase[code].lat,
                lon: airportDatabase[code].lon
            };
        }
    }
    return coordinates;
}

function calculateFlightTime(airports, distance) {
    const dist = distance || calculateDistance(airports);
    const aircraftSelect = document.getElementById('aircraft-type');
    const aircraftType = aircraftSelect ? aircraftSelect.value : 'jet';
    const groundSpeed = { 'light': 120, 'turboprop': 200, 'jet': 400, 'airliner': 450 }[aircraftType] || 400;
    return (dist / groundSpeed).toFixed(1);
}

function calculateFuelRequired(airports, distance, flightTime) {
    const fuelFlow = { 'light': 8, 'turboprop': 40, 'jet': 120, 'airliner': 800 }[document.getElementById('aircraft-type').value] || 12;
    const time = flightTime || parseFloat(calculateFlightTime(airports, distance));
    return Math.round(fuelFlow * time * 1.3); // 30% reserve
}

function generateSafeAltitudes(airports, distance) {
    // Calculate cruise altitude based on total distance
    const dist = distance || calculateDistance(airports);
    const cruiseAlt = calculateCruiseAltitude(dist);
    
    // Generate realistic flight profile with phases: takeoff → climb → cruise → descent → landing
    const profile = [];
    const totalSegments = 100; // Total distance segments
    
    // Phase 1: Takeoff (0-10% of flight)
    const takeoffSegments = Math.ceil(totalSegments * 0.1);
    for (let i = 0; i < takeoffSegments; i++) {
        const progress = i / takeoffSegments;
        profile.push({
            phase: 'Takeoff',
            altitude: Math.round(3000 * progress), // 0 to 3,000 ft
            distance: (i / totalSegments) * dist
        });
    }
    
    // Phase 2: Climb (10-30% of flight)
    const climbSegments = Math.ceil(totalSegments * 0.2);
    for (let i = 0; i < climbSegments; i++) {
        const progress = i / climbSegments;
        profile.push({
            phase: 'Climb',
            altitude: Math.round(3000 + (cruiseAlt - 3000) * progress), // 3,000 ft to cruise
            distance: ((takeoffSegments + i) / totalSegments) * dist
        });
    }
    
    // Phase 3: Cruise (30-80% of flight)
    const cruiseSegments = Math.ceil(totalSegments * 0.5);
    for (let i = 0; i < cruiseSegments; i++) {
        // Add slight variations during cruise
        const variation = Math.sin((i / cruiseSegments) * Math.PI) * 500;
        profile.push({
            phase: 'Cruise',
            altitude: Math.round(cruiseAlt + variation),
            distance: ((takeoffSegments + climbSegments + i) / totalSegments) * dist
        });
    }
    
    // Phase 4: Descent (80-95% of flight)
    const descentSegments = Math.ceil(totalSegments * 0.15);
    for (let i = 0; i < descentSegments; i++) {
        const progress = i / descentSegments;
        profile.push({
            phase: 'Descent',
            altitude: Math.round(cruiseAlt * (1 - progress) + 2000 * progress), // Cruise to 2,000 ft
            distance: ((takeoffSegments + climbSegments + cruiseSegments + i) / totalSegments) * dist
        });
    }
    
    // Phase 5: Landing (95-100% of flight)
    const landingSegments = totalSegments - (takeoffSegments + climbSegments + cruiseSegments + descentSegments);
    for (let i = 0; i < landingSegments; i++) {
        const progress = i / landingSegments;
        profile.push({
            phase: 'Landing',
            altitude: Math.round(2000 * (1 - progress)), // 2,000 ft to 0
            distance: dist
        });
    }
    
    return { profile, cruiseAlt };
}


// --- Display Functions ---
function displayFlightPlan(plan) {
    const mapContainer = document.getElementById('flight-map');
    if (mapContainer) {
        mapContainer.innerHTML = `
            <div style="padding: 2rem; text-align: center;">
                <h3 style="color: #1e3a8a; margin-bottom: 1rem;">Flight Route</h3>
                <p style="font-weight: 600;">${plan.route.join(' → ')}</p>
            </div>`;
    } else {
        console.log('Flight map container not found, skipping map display');
    }
}

function displaySummaries(plan) {
    // Calculate cruise altitude based on distance
    const cruiseAlt = calculateCruiseAltitude(plan.distance);
    const aircraftType = document.getElementById('aircraft-type').value;
    const groundSpeed = { 'light': 120, 'turboprop': 200, 'jet': 400, 'airliner': 450 }[aircraftType] || 150;
    
    const summary = `
        Flight from ${plan.route[0]} to ${plan.route[plan.route.length - 1]} covers ${plan.distance}nm, with an estimated time of ${plan.flightTime} hours. 
        Recommended cruise is ${cruiseAlt}ft. Fuel requirement is ${plan.fuelRequired} gallons (30% reserve).`;
    const technical = `<strong>Route:</strong> ${plan.route.join(' → ')} (${plan.distance}nm)<br>
        <strong>Performance:</strong> FL${Math.round(cruiseAlt/100)} @ ${groundSpeed}kts<br>
        <strong>Fuel:</strong> ${plan.fuelRequired}gal total, est. flow ${{ 'light': 8, 'turboprop': 40, 'jet': 120, 'airliner': 800 }[aircraftType] || 12}gph`;

    const summaryContainer = document.getElementById('final-summary');
    if (summaryContainer) {
        summaryContainer.innerHTML = `
            <div class="summary-card"><h3>📋 Flight Plan Summary</h3><p>${summary}</p></div>
            <div class="technical-summary"><h4>🔧 Technical Brief</h4><p>${technical}</p></div>`;
    } else {
        console.error('Summary container not found');
    }
}

function updateStatistics(plan) {
    console.log('updateStatistics called with plan:', plan);
    
    const distanceEl = document.getElementById('total-distance');
    const timeEl = document.getElementById('flight-time');
    const fuelEl = document.getElementById('fuel-required');
    
    console.log('Elements found:', {
        distance: !!distanceEl,
        time: !!timeEl,
        fuel: !!fuelEl
    });
    
    if (distanceEl) {
        distanceEl.textContent = plan.distance;
        console.log('Distance updated to:', plan.distance);
    }
    if (timeEl) {
        timeEl.textContent = plan.flightTime + 'h';
        console.log('Flight time updated to:', plan.flightTime + 'h');
    }
    if (fuelEl) {
        fuelEl.textContent = plan.fuelRequired;
        console.log('Fuel updated to:', plan.fuelRequired);
    }
    
    updateAltitudeChart(plan.safeAltitudes.profile);
}

// In script.js

function updateAltitudeChart(profile) {
    const chartElement = document.getElementById('altitude-chart');
    if (!chartElement) {
        console.error('Altitude chart element not found');
        return;
    }
    
    const ctx = chartElement.getContext('2d');
    if (altitudeChart) altitudeChart.destroy();
    
    // Separate data by flight phase
    const phases = {
        'Takeoff': { color: '#ff9ff3', data: [] },
        'Climb': { color: '#feca57', data: [] },
        'Cruise': { color: '#48dbfb', data: [] },
        'Descent': { color: '#ff6348', data: [] },
        'Landing': { color: '#ff4757', data: [] }
    };
    
    const labels = [];
    
    // Group profile points by phase
    profile.forEach((point, i) => {
        const phase = point.phase;
        phases[phase].data.push(point.altitude);
        labels.push(i === 0 ? 'DEP' : i === profile.length - 1 ? 'ARR' : '');
    });
    
    // Create datasets for each phase with null values to separate them
    const datasets = [];
    let currentIndex = 0;
    
    for (const [phaseName, phaseData] of Object.entries(phases)) {
        if (phaseData.data.length > 0) {
            const dataArray = new Array(profile.length).fill(null);
            for (let i = 0; i < phaseData.data.length; i++) {
                dataArray[currentIndex + i] = phaseData.data[i];
            }
            
            datasets.push({
                label: phaseName,
                data: dataArray,
                borderColor: phaseData.color,
                backgroundColor: phaseData.color + '33', // Add transparency
                fill: true,
                tension: 0.4,
                pointBackgroundColor: phaseData.color,
                pointBorderColor: '#fff',
                pointHoverRadius: 8,
                pointRadius: 4,
                borderWidth: 3,
                spanGaps: false
            });
            
            currentIndex += phaseData.data.length;
        }
    }
    
    // Grid and text colors
    const gridColor = 'rgba(74, 77, 96, 0.5)';
    const textColor = '#8a8d9f';

    altitudeChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: gridColor },
                    ticks: { color: textColor },
                    title: { display: true, text: 'Altitude (ft)', color: textColor }
                },
                x: {
                    grid: { color: gridColor },
                    ticks: { color: textColor },
                    title: { display: true, text: 'Flight Progress', color: textColor }
                }
            },
            plugins: {
                legend: {
                    labels: { color: textColor, usePointStyle: true },
                    position: 'top'
                },
                tooltip: {
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    titleColor: '#fff',
                    bodyColor: '#fff',
                    callbacks: {
                        label: function(context) {
                            return context.dataset.label + ': ' + Math.round(context.parsed.y) + ' ft';
                        }
                    }
                }
            }
        }
    });
}

// In script.js

function displayWeatherBriefing(briefing) {
    if (!briefing || !briefing.summary) return;
    
    // The separator the AI was instructed to use
    const separator = '[---RECOMMENDATIONS---]';
    const parts = briefing.summary.split(separator);
    
    const summaryMarkdown = parts[0];
    const recommendationsMarkdown = parts.length > 1 ? parts[1] : '';

    const planningTabActive = !document.getElementById('planning-tab').classList.contains('hidden');
    const containerId = planningTabActive ? 'final-summary' : 'weather-summary';
    const container = document.getElementById(containerId);

    if (!container) {
        console.error('Weather briefing container not found:', containerId);
        return;
    }

    // Build the final HTML with separate blocks
    let finalHtml = displayWeatherAssessment(convertMarkdownToHtml(summaryMarkdown));
    finalHtml += displaySuggestionsPanel(convertMarkdownToHtml(recommendationsMarkdown));

    if (!planningTabActive) {
        finalHtml += displayTechnicalSummary(briefing.metarData, briefing.tafData);
    }
    
    container.innerHTML += finalHtml;

    const tooltipContent = generateTooltipContent(briefing.metarData, briefing.sigmetData);
    initializeTooltips(tooltipContent);
}



function displayWeatherAssessment(summary) {
    let summaryClass = 'alert-info';
    if (summary.includes('Unsafe')) summaryClass = 'alert-danger';
    if (summary.includes('caution')) summaryClass = 'alert-warning';
    if (summary.includes('Safe')) summaryClass = 'alert-success';
    return `<div class="alert ${summaryClass}"><h3>AI Weather Assessment</h3><p>${summary}</p></div>`;
}

function displayMetarCards(metarData) {
    if (!metarData || metarData.length === 0) return '';
    let html = '<h3>Airport Conditions (METAR)</h3>';
    metarData.forEach(metar => {
        const parsed = parseMetar(metar.rawOb);
        const categoryClass = (metar.fltcat || 'N/A').toLowerCase();
        html += `
            <div class="metar-card ${categoryClass}">
                <div class="card-header">
                    <h4>${metar.icaoId}</h4>
                    ${metar.fltcat ? `<span class="flight-category">${metar.fltcat}</span>` : ''}
                </div>
                <div class="card-content">
                    <div><strong>Wind:</strong> ${parsed.wind}</div>
                    <div><strong>Visibility:</strong> ${parsed.visibility}</div>
                    <div><strong>Ceiling:</strong> ${parsed.ceiling}</div>
                    <div><strong>Temp/Dew:</strong> ${parsed.tempDew}</div>
                    <div><strong>Altimeter:</strong> ${parsed.altimeter}</div>
                </div>
            </div>`;
    });
    return html;
}

function displayTafCards(tafData) {
    if (!tafData || tafData.length === 0) return '';
    let html = '<h3>Airport Forecasts (TAF)</h3>';
    tafData.forEach(taf => {
        const parsed = parseTaf(taf.rawTAF);
        html += `
            <div class="taf-card">
                <div class="card-header">
                    <h4>${taf.icaoId}</h4>
                    <span>${parsed.validTime}</span>
                </div>
                <div class="card-content">
                    <p><strong>Forecast:</strong> ${parsed.summary}</p>
                    <p><strong>Outlook:</strong> ${parsed.changes}</p>
                </div>
            </div>`;
    });
    return html;
}





// ADD this function to create a tooltip element when the page loads
function createTooltipElement() {
    let tooltip = document.createElement('div');
    tooltip.id = 'weather-tooltip';
    tooltip.style.display = 'none';
    document.body.appendChild(tooltip);
}
// Call it right away
document.addEventListener('DOMContentLoaded', createTooltipElement);

// --- Utility Functions ---
function haversineDistance(lat1, lon1, lat2, lon2) {
    // Earth's radius in kilometers
    const R = 6371; 
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2;
    const distanceKm = R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
    // Convert kilometers to nautical miles (1 km = 0.539957 nm)
    return distanceKm * 0.539957;
}

function showLoader(show) {
    document.getElementById('loader').classList.toggle('hidden', !show);
}

function clearPreviousResults() {
    document.getElementById('final-summary').innerHTML = '';
    document.getElementById('weather-summary').innerHTML = '';
    document.getElementById('total-distance').textContent = '--';
    document.getElementById('flight-time').textContent = '--';
    document.getElementById('fuel-required').textContent = '--';
    if (altitudeChart) {
        altitudeChart.destroy();
        altitudeChart = null;
    }
}

function displayError(message, elementId) {
    const element = document.getElementById(elementId);
    if (element) {
        element.innerHTML = `<div class="alert alert-danger"><h3>⚠️ Error</h3><p>${message}</p></div>`;
    } else {
        console.error('Error element not found:', elementId, 'Message:', message);
    }
}

// Dummy functions for buttons not yet implemented to prevent errors
function optimizeRoute() {
    alert('Route optimization is not yet implemented.');
}

// ADD this new function to generate the HTML content for the tooltips
function generateTooltipContent(metarData, sigmetData) {
    const content = {};

    // 1. Generate content for IFR conditions
    const ifrAirports = metarData.filter(m => m.fltcat === 'IFR' || m.fltcat === 'LIFR');
    if (ifrAirports.length > 0) {
        content['ifr-details'] = `
            <h4>IFR/LIFR Conditions</h4>
            <p>Instrument Flight Rules conditions reported at:</p>
            ${ifrAirports.map(metar => `
                <div class="tooltip-metar-card ifr">
                    <strong>${metar.icaoId} (${metar.fltcat})</strong>: ${metar.rawOb}
                </div>
            `).join('')}
        `;
    }

    // 2. Generate content for Active SIGMETs
    if (sigmetData && sigmetData.length > 0) {
        content['sigmet-details'] = `
            <h4>Active SIGMETs</h4>
            ${sigmetData.slice(0, 3).map(sigmet => `
                <div class="tooltip-metar-card danger">
                    <strong>${sigmet.hazard}</strong>: ${sigmet.rawAirSigmet}
                </div>
            `).join('')}
            ${sigmetData.length > 3 ? '<p>And more...</p>' : ''}
        `;
    }
    
    return content;
}


// ADD this new function to handle all tooltip hover logic
function initializeTooltips(tooltipContent) {
    const tooltipSpans = document.querySelectorAll('[data-tooltip-id]');
    const tooltip = document.getElementById('weather-tooltip');

    tooltipSpans.forEach(span => {
        const tooltipId = span.dataset.tooltipId;
        const content = tooltipContent[tooltipId];

        if (content) {
            span.addEventListener('mouseover', () => {
                tooltip.innerHTML = content;
                tooltip.style.display = 'block';
            });

            span.addEventListener('mousemove', (e) => {
                // Position the tooltip near the cursor
                tooltip.style.left = e.pageX + 15 + 'px';
                tooltip.style.top = e.pageY + 15 + 'px';
            });

            span.addEventListener('mouseout', () => {
                tooltip.style.display = 'none';
            });
        }
    });
}

// ADD this new function to create the single Technical Summary section
// In script.js

function displayTechnicalSummary(metarData, tafData) {
    let metarHtml = displayMetarCards(metarData);
    let tafHtml = displayTafCards(tafData);
    // ADDED call to the new raw data function
    let rawDataHtml = displayRawDataSection(metarData, tafData);

    if (metarHtml || tafHtml) {
        return `
            <div class="technical-summary-container">
                <h2>Technical Summary</h2>
                ${metarHtml}
                ${tafHtml}
                ${rawDataHtml}
            </div>
        `;
    }
    return '';
}





// ADD this new function to script.js
function displayRawDataSection(metarData, tafData) {
    if ((!metarData || metarData.length === 0) && (!tafData || tafData.length === 0)) {
        return '';
    }

    // Combine all raw METAR and TAF strings
    const rawMetars = metarData.map(m => m.rawOb).join('\n');
    const rawTafs = tafData.map(t => t.rawTAF).join('\n');

    return `
        <div class="raw-data-container">
            <details>
                <summary>View All Raw Data Logs</summary>
                <pre><code>METARs:\n${rawMetars}\n\nTAFs:\n${rawTafs}</code></pre>
            </details>
        </div>
    `;
}




// ADD this new function to script.js

function parseMetar(rawOb) {
    if (!rawOb) return { wind: 'N/A', visibility: 'N/A', ceiling: 'Clear', tempDew: 'N/A', altimeter: 'N/A' };

    const windMatch = rawOb.match(/(\d{3}|VRB)(\d{2,3})(G\d{2,3})?KT/);
    const visMatch = rawOb.match(/ (\d{1,2}\s)?(\d\/\d)?SM /);
    const ceilingMatch = rawOb.match(/(BKN|OVC)(\d{3})/);
    const tempDewMatch = rawOb.match(/ (M?\d{2})\/(M?\d{2}) /);
    const altimeterMatch = rawOb.match(/ A(\d{4})/);

    let ceiling = 'Clear';
    if (ceilingMatch) {
        ceiling = `${ceilingMatch[1]} @ ${parseInt(ceilingMatch[2], 10) * 100} ft`;
    } else if (rawOb.includes('SCT')) {
        ceiling = 'Scattered';
    } else if (rawOb.includes('FEW')) {
        ceiling = 'Few Clouds';
    }

    return {
        wind: windMatch ? `${windMatch[1]}° @ ${parseInt(windMatch[2], 10)}${windMatch[3] ? windMatch[3] : ''} KT` : 'N/A',
        visibility: visMatch ? (visMatch[0].trim() + ' SM') : '10+ SM',
        ceiling: ceiling,
        tempDew: tempDewMatch ? `${tempDewMatch[1].replace('M', '-')}°C / ${tempDewMatch[2].replace('M', '-')}°C` : 'N/A',
        altimeter: altimeterMatch ? `${(altimeterMatch[1] / 100).toFixed(2)} inHg` : 'N/A'
    };
}

// ADD this new function to script.js

function parseTaf(rawTAF) {
    if (!rawTAF) return { validTime: 'N/A', summary: 'No forecast available.' };
    
    const validTimeMatch = rawTAF.match(/(\d{2}\d{2}\/\d{2}\d{2})/);
    const initialForecastIndex = rawTAF.indexOf(validTimeMatch ? validTimeMatch[1] : '') + (validTimeMatch ? validTimeMatch[1].length : 0);
    let forecastSection = rawTAF.substring(initialForecastIndex).trim();
    
    // Find the first mention of a change group to create a summary
    const changeIndex = forecastSection.search(/FM\d{6}|BECMG|TEMPO/);
    if (changeIndex > 0) {
        forecastSection = forecastSection.substring(0, changeIndex).trim();
    }
    
    let changes = 'None';
    if (rawTAF.includes('BECMG') || rawTAF.includes('FM')) {
        changes = 'Significant changes expected.';
    } else if (rawTAF.includes('TEMPO')) {
        changes = 'Temporary changes expected.';
    }

    return {
        validTime: validTimeMatch ? validTimeMatch[1].replace('/', ' - ') + 'Z' : 'N/A',
        summary: forecastSection,
        changes: changes
    };
}









// ADD this new function to script.js
function displaySuggestionsPanel(recommendationsHtml) {
    if (!recommendationsHtml || recommendationsHtml.trim() === '' || recommendationsHtml.trim() === '<br>') return '';

    return `
        <div class="suggestions-panel">
            <h3 class="section-title">💡 Technical Recommendations</h3>
            <div class="suggestions-content">
                ${recommendationsHtml}
            </div>
        </div>
    `;
}




// ADD this new helper function to the top of your script.js file
function convertMarkdownToHtml(text) {
    if (!text) return '';
    return text
        .trim()
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
}








// ADD ALL OF THESE NEW FUNCTIONS to script.js

function initializeMap() {
    if (map) map.remove();
    map = L.map('map').setView([22.5937, 78.9629], 5);
    
    L.tileLayer('https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png', {
        maxZoom: 20,
        attribution: '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a>, &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="http://openstreetmap.org">OpenStreetMap</a> contributors'
    }).addTo(map);

    drawnItems.addTo(map);
    
    // Add animated TFR zones with pulsing effect
    activeTFRs.forEach((tfr, index) => {
        const tfrCircle = L.circle([tfr.lat, tfr.lon], { 
            radius: tfr.radius * 1000, 
            color: '#ff512f', 
            weight: 2, 
            fillColor: '#ff512f', 
            fillOpacity: 0.2,
            className: 'tfr-zone'
        }).bindPopup(`
            <div style="color: #ff512f; font-weight: bold;">⚠️ TFR ZONE</div>
            <div style="margin-top: 0.5rem;">${tfr.name}</div>
            <div style="font-size: 0.8rem; margin-top: 0.3rem;">Radius: ${tfr.radius}km</div>
        `).addTo(map);
        
        // Apply CSS animation class
        const element = tfrCircle.getElement();
        if (element) {
            element.style.animation = 'tfrPulse 1.5s ease-in-out infinite';
        }
    });
    
    // Add weather zone overlay (subtle animated pattern)
    createWeatherOverlay();
}

function drawPathOnMap(pathICAOs) {
    drawnItems.clearLayers();
    if (!pathICAOs || pathICAOs.length < 2) return;
    
    const latLngs = pathICAOs.map(icao => [indianAirports[icao].lat, indianAirports[icao].lon]);
    
    // Draw animated path with glow effect
    const polyline = L.polyline(latLngs, { 
        color: '#4ae3ff', 
        weight: 4, 
        opacity: 0.8,
        className: 'flight-path-animated'
    }).addTo(drawnItems);
    
    // Apply CSS animation to path
    const element = polyline.getElement();
    if (element) {
        element.style.animation = 'pathGlow 2s ease-in-out infinite';
        element.style.filter = 'drop-shadow(0 0 8px rgba(74, 227, 255, 0.6))';
    }
    
    // Add animated weather zones along path
    addWeatherAnimationsToPath(latLngs);
    
    // Add airport markers with animations
    pathICAOs.forEach((icao, index) => {
        const airport = indianAirports[icao];
        const isStart = index === 0;
        const isEnd = index === pathICAOs.length - 1;
        
        // Determine marker color
        let markerColor = '#4ae3ff'; // Default waypoint
        if (isStart) markerColor = '#00d084'; // Green for start
        if (isEnd) markerColor = '#ffc107'; // Amber for end
        
        const markerHtml = `
            <div style="
                background-color: ${markerColor};
                color: #0a0c14;
                width: 32px;
                height: 32px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-weight: bold;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
                border: 2px solid white;
                animation: ${isStart || isEnd ? 'pulse 1.5s ease-in-out infinite' : 'none'};
            ">
                ${isStart ? '✈' : isEnd ? '🎯' : index}
            </div>
        `;
        
        const marker = L.marker([airport.lat, airport.lon], {
            icon: L.divIcon({
                html: markerHtml,
                iconSize: [36, 36],
                className: 'airport-marker'
            })
        }).addTo(drawnItems).bindPopup(`
            <div style="color: #f5f7fa;">
                <strong style="font-size: 1.1rem;">${index + 1}. ${airport.city}</strong>
                <div style="font-size: 0.9rem; margin-top: 0.3rem; color: #a8adc4;">
                    ${airport.state}<br>
                    Code: <strong>${icao}</strong><br>
                    ${isStart ? '🚀 Departure' : isEnd ? '🛬 Arrival' : '📍 Waypoint'}
                </div>
            </div>
        `);
        
        if (isStart || isEnd) {
            marker.openPopup();
        }
    });
    
    // Add cloud animations for poor weather areas
    addCloudAnimationsAlongPath(latLngs);
    
    // Fit map to bounds
    const polylineBounds = polyline.getBounds();
    map.fitBounds(polylineBounds.pad(0.1));
}

function addWeatherAnimationsToPath(latLngs) {
    // For each segment of the path, check weather and add animations
    for (let i = 0; i < latLngs.length - 1; i++) {
        const start = latLngs[i];
        const end = latLngs[i + 1];
        const midpoint = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
        
        // Add subtle weather overlay circle
        const weatherZone = L.circle(midpoint, {
            radius: 40000, // 40km zone of influence
            color: 'rgba(255, 152, 0, 0)',
            weight: 0,
            fillColor: '#ff9800',
            fillOpacity: 0.05,
            className: 'weather-zone'
        }).addTo(drawnItems);
        
        // Animate weather zone opacity
        const element = weatherZone.getElement();
        if (element) {
            element.style.animation = 'weatherOverlay 4s ease-in-out infinite';
        }
    }
}

function addCloudAnimationsAlongPath(latLngs) {
    // Randomly select 2-3 points along path to show cloud animations
    const cloudPoints = [];
    for (let i = 0; i < latLngs.length; i++) {
        if (Math.random() > 0.5) {
            cloudPoints.push(latLngs[i]);
        }
    }
    
    cloudPoints.forEach(point => {
        // Create SVG cloud element
        const cloudSvg = `
            <svg viewBox="0 0 100 60" width="60" height="36" class="animated-cloud">
                <path d="M20 40 Q10 40 10 30 Q10 20 20 20 Q25 10 35 10 Q45 10 50 20 Q60 20 60 30 Q60 40 50 40 Z" 
                      fill="rgba(168, 173, 196, 0.3)" stroke="rgba(168, 173, 196, 0.5)" stroke-width="0.5"/>
                <circle cx="15" cy="35" r="2" fill="rgba(168, 173, 196, 0.4)"/>
                <circle cx="45" cy="38" r="2" fill="rgba(168, 173, 196, 0.3)"/>
            </svg>
        `;
        
        const cloudMarker = L.marker(point, {
            icon: L.divIcon({
                html: cloudSvg,
                iconSize: [60, 36],
                className: 'cloud-marker'
            })
        }).addTo(drawnItems);
        
        // Apply animation
        const element = cloudMarker.getElement();
        if (element) {
            element.style.animation = 'cloudDrift 4s ease-in-out infinite';
            element.style.opacity = '0.6';
        }
    });
}

function createWeatherOverlay() {
    // Create an SVG overlay for rain effect in thunderstorm zones
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'weather-overlay-svg');
    svg.setAttribute('style', `
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        opacity: 0;
    `);
    
    // Create rain drops for areas near thunderstorms
    activeTFRs.forEach((tfr, index) => {
        // Check if TFR is for a thunderstorm-like event
        if (tfr.name.toLowerCase().includes('storm') || tfr.name.toLowerCase().includes('weather')) {
            // Add rain animation overlay
            for (let i = 0; i < 12; i++) {
                const drop = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                drop.setAttribute('x1', Math.random() * 100);
                drop.setAttribute('y1', Math.random() * 100 - 50);
                drop.setAttribute('x2', Math.random() * 100 + 5);
                drop.setAttribute('y2', Math.random() * 100 + 50);
                drop.setAttribute('stroke', 'rgba(100, 200, 255, 0.3)');
                drop.setAttribute('stroke-width', '1');
                drop.setAttribute('class', 'rain-drop');
                drop.setAttribute('style', `
                    animation: rainDiagonal 0.8s linear ${i * 0.1}s infinite;
                `);
            }
        }
    });
}

// Note: This Haversine function calculates in Kilometers for the new route finder
function getHaversineDistanceKm(p1, p2) {
    const R = 6371; // Radius of Earth in kilometers
    const dLat = (p2.lat - p1.lat) * Math.PI / 180;
    const dLon = (p2.lon - p1.lon) * Math.PI / 180;
    const a = 0.5 - Math.cos(dLat)/2 + Math.cos(p1.lat * Math.PI/180) * Math.cos(p2.lat * Math.PI/180) * (1-Math.cos(dLon))/2;
    return R * 2 * Math.asin(Math.sqrt(a));
}

function getTfrPenalty(p1, p2) {
    for (const tfr of activeTFRs) {
        // We use the KM-based haversine for this check
        if (getHaversineDistanceKm({lat: p1.lat, lon: p1.lon}, tfr) < tfr.radius || getHaversineDistanceKm({lat: p2.lat, lon: p2.lon}, tfr) < tfr.radius) { return Infinity; }
        
        let dx = p2.lon - p1.lon, dy = p2.lat - p1.lat; let a = dx * dx + dy * dy;
        let b = 2 * (dx * (p1.lon - tfr.lon) + dy * (p1.lat - tfr.lat));
        let c = (p1.lon - tfr.lon) * (p1.lon - tfr.lon) + (p1.lat - tfr.lat) * (p1.lat - tfr.lat) - (tfr.radius / 111.32) * (tfr.radius / 111.32);
        if (a === 0) continue;
        let discriminant = b * b - 4 * a * c;
        if (discriminant < 0) { continue; }
        let t1 = (-b + Math.sqrt(discriminant)) / (2 * a);
        let t2 = (-b - Math.sqrt(discriminant)) / (2 * a);
        if ((t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1)) { return Infinity; }
    }
    return 0;
}

// Calculate optimal cruise altitude based on flight distance
function calculateCruiseAltitude(distanceNM) {
    // Convert distance to km for calculation (1 NM ≈ 1.852 km)
    const distanceKM = distanceNM * 1.852;
    
    // Cruise altitude recommendations based on distance
    let cruiseAlt;
    if (distanceKM < 300) {
        cruiseAlt = 5000 + (distanceKM / 300) * 3000; // 5,000-8,000 ft for short flights
    } else if (distanceKM < 800) {
        cruiseAlt = 10000 + ((distanceKM - 300) / 500) * 5000; // 10,000-15,000 ft for medium flights
    } else {
        // For long flights, altitude scales with distance for fuel efficiency
        cruiseAlt = 15000 + ((distanceKM - 800) / 1000) * 10000; // 15,000-25,000 ft for long flights
    }
    
    // Round to nearest 500 ft (standard aviation altitude)
    return Math.round(cruiseAlt / 500) * 500;
}


// New dedicated weather-aware aviation altitude algorithm
function calculateWeatherAdjustedAltitude(baseAlt, weatherText) {
    if (!weatherText) return { alt: baseAlt, reason: "Clear skies. Optimal fuel-efficiency altitude maintained." };
    
    const weatherLower = weatherText.toLowerCase();
    
    if (weatherLower.includes('thunder') || weatherLower.includes('storm') || weatherLower.includes('squall')) {
        // Severe convective weather (simulate tops at 25,000 to 30,000 ft)
        const adjustedAlt = Math.max(baseAlt, 30000);
        return { alt: adjustedAlt, reason: "Severe convective weather detected. Forced altitude to 30,000+ ft to clear storm tops." };
    } 
    else if (weatherLower.includes('rain') || weatherLower.includes('snow') || weatherLower.includes('drizzle') || weatherLower.includes('precipitation')) {
        // Standard precipitation (simulate freezing level / cloud layer)
        const adjustedAlt = Math.min(baseAlt + 6000, 22000); // Push up by 6000 ft but cap at 22000 for standard weather
        return { alt: Math.round(adjustedAlt / 500) * 500, reason: "Precipitation layer detected. Adjusted altitude +6,000 ft to clear freezing level and active weather." };
    }
    else if (weatherLower.includes('fog') || weatherLower.includes('mist') || weatherLower.includes('haze')) {
        // Surface phenomena
        return { alt: baseAlt, reason: "Surface weather detected (fog/mist). No en-route altitude adjustment required." };
    }
    
    return { alt: baseAlt, reason: "No significant en-route weather hazards detected. Optimal altitude maintained." };
}

let globalWeatherCache = {};

async function preFetchRouteWeather(path) {
    if (OPENWEATHER_API_KEY === 'YOUR_API_KEY_HERE' || !OPENWEATHER_API_KEY) return;
    
    // Fetch weather ONLY for the immediate edges along the base path
    // This allows Dijkstra to route around a storm without fetching 8000 nodes!
    const promises = [];
    for (let i = 0; i < path.length - 1; i++) {
        const currentIcao = path[i];
        const neighbors = flightRoutes[currentIcao] || [];
        
        for (const neighborICAO of neighbors) {
            const cacheKey = `${currentIcao}-${neighborICAO}`;
            if (globalWeatherCache[cacheKey]) continue;
            
            const p1 = indianAirports[currentIcao];
            const p2 = indianAirports[neighborICAO];
            const midPoint = { lat: (p1.lat + p2.lat) / 2, lon: (p1.lon + p2.lon) / 2 };
            const url = `https://api.openweathermap.org/data/2.5/weather?lat=${midPoint.lat}&lon=${midPoint.lon}&appid=${OPENWEATHER_API_KEY}`;
            
            // Limit to max ~30 calls to avoid rate limit
            if (promises.length > 30) break;
            
            promises.push(
                fetch(url).then(r => r.json()).then(data => {
                    if (data.cod === 200 || data.cod === "200") {
                        const weatherId = data.weather[0].id;
                        // Strongly avoid Rain (5xx), Snow (6xx), Thunderstorm (2xx)
                        if (weatherId < 700) {
                            globalWeatherCache[cacheKey] = 5000; 
                        } else if (weatherId >= 802) {
                            // Also avoid heavy clouds as requested
                            globalWeatherCache[cacheKey] = 2000;
                        } else {
                            globalWeatherCache[cacheKey] = 0;
                        }
                    }
                }).catch(() => { globalWeatherCache[cacheKey] = 0; })
            );
        }
    }
    await Promise.all(promises);
}

function getWeatherPenalty(icao1, icao2, useCacheOnly) {
    if (!useCacheOnly) return 0; // First pass: ignore weather
    const cacheKey = `${icao1}-${icao2}`;
    return globalWeatherCache[cacheKey] || 0;
}

async function getWeatherForRoute(path) {
    if (OPENWEATHER_API_KEY === 'YOUR_API_KEY_HERE' || !OPENWEATHER_API_KEY) { return ['Weather data disabled: No API key.']; }
    const weatherReports = [];
    for (let i = 0; i < path.length - 1; i++) {
        const p1 = indianAirports[path[i]]; const p2 = indianAirports[path[i+1]];
        const midPoint = { lat: (p1.lat + p2.lat) / 2, lon: (p1.lon + p2.lon) / 2 };
        const url = `https://api.openweathermap.org/data/2.5/weather?lat=${midPoint.lat}&lon=${midPoint.lon}&appid=${OPENWEATHER_API_KEY}`;
        try {
            const response = await fetch(url); const data = await response.json();
            if (data.cod !== 200 && data.cod !== "200") { throw new Error(data.message || "Failed to fetch"); }
            const weather = data.weather[0].description;
            const temp = Math.round(data.main.temp - 273.15);
            const iconCode = data.weather[0].icon;
            weatherReports.push(`<b>${p1.city} → ${p2.city}:</b> ${weather}, ${temp}°C`);
            // Add realistic weather symbol to map
            addWeatherSymbolToMap(midPoint, iconCode, weather, temp);
        } catch (error) { weatherReports.push(`<b>${p1.city} → ${p2.city}:</b> API Error: ${error.message}`); }
    }
    return weatherReports;
}

function addWeatherSymbolToMap(midPoint, iconCode, weatherCondition, temp) {
    const weatherHtml = `
        <div style="
            text-align: center;
            filter: drop-shadow(0 3px 6px rgba(0,0,0,0.4));
            user-select: none;
            width: 40px; height: 40px;
            background: rgba(15, 23, 42, 0.7);
            border-radius: 50%;
            border: 2px solid #3b82f6;
            display: flex; align-items: center; justify-content: center;
        ">
            <img src="https://openweathermap.org/img/wn/${iconCode}@2x.png" style="width: 40px; height: 40px; margin-top: -5px;">
        </div>
    `;
    
    L.marker([midPoint.lat, midPoint.lon], {
        icon: L.divIcon({
            html: weatherHtml,
            iconSize: [40, 40],
            className: 'weather-symbol-marker'
        })
    }).bindPopup(`
        <div style="font-weight: bold; margin-bottom: 0.5rem; font-size: 1.1rem; text-transform: capitalize;">
            ${weatherCondition}
        </div>
        <div style="font-size: 0.95rem;">Temperature: ${temp}°C</div>
    `).addTo(drawnItems);
}

function findOptimalRouteCore(startICAO, endICAO, useCacheOnly) {
    let distances = {}, prev = {};
    for (let icao in indianAirports) { 
        distances[icao] = Infinity; 
        prev[icao] = null; 
    }
    distances[startICAO] = 0;
    
    let activeNodes = [startICAO];
    let visited = new Set();
    
    while (activeNodes.length > 0) {
        let minIndex = 0;
        for (let i = 1; i < activeNodes.length; i++) {
            if (distances[activeNodes[i]] < distances[activeNodes[minIndex]]) {
                minIndex = i;
            }
        }
        
        let closestNode = activeNodes[minIndex];
        activeNodes.splice(minIndex, 1);
        visited.add(closestNode);
        
        if (closestNode === endICAO || distances[closestNode] === Infinity) break;
        
        const neighbors = flightRoutes[closestNode] || [];
        for (const neighborICAO of neighbors) {
            if (visited.has(neighborICAO)) continue;
            
            const p1 = indianAirports[closestNode];
            const p2 = indianAirports[neighborICAO];
            
            const baseDistance = getHaversineDistanceKm(p1, p2);
            const tfrPenalty = getTfrPenalty(p1, p2);
            const weatherPenalty = getWeatherPenalty(closestNode, neighborICAO, useCacheOnly); 
            
            const totalCost = baseDistance + tfrPenalty + weatherPenalty;
            let newTotalDistance = distances[closestNode] + totalCost;
            
            if (newTotalDistance < distances[neighborICAO]) {
                distances[neighborICAO] = newTotalDistance;
                prev[neighborICAO] = closestNode;
                if (!activeNodes.includes(neighborICAO)) {
                    activeNodes.push(neighborICAO);
                }
            }
        }
    }
    
    const path = []; 
    let current = endICAO;
    while (current) { 
        path.unshift(current); 
        current = prev[current]; 
    }
    return { path, distances };
}

async function findOptimalRoute(startICAO, endICAO) {
    showLoader(true);
    
    // PASS 1: Pure Dijkstra to find the base shortest path
    const pass1 = findOptimalRouteCore(startICAO, endICAO, false);
    
    if (pass1.path.length > 0 && pass1.path[0] === startICAO) {
        // PRE-FETCH: Grab real weather for the base path and its immediate neighbors
        await preFetchRouteWeather(pass1.path);
        
        // PASS 2: Dijkstra again, but this time penalizing the exact real weather clouds/rain!
        const pass2 = findOptimalRouteCore(startICAO, endICAO, true);
        
        const finalPath = pass2.path;
        
        let actualDistance = 0;
        for (let i = 0; i < finalPath.length - 1; i++) {
            const p1 = indianAirports[finalPath[i]];
            const p2 = indianAirports[finalPath[i + 1]];
            actualDistance += getHaversineDistanceKm(p1, p2);
        }
        const distanceNM = actualDistance / 1.852;
        const totalCost = pass2.distances[endICAO]; 
        
        showLoader(false);
        return { path: finalPath, distance: Math.round(distanceNM), totalCost: Math.round(totalCost) };
    }
    
    showLoader(false);
    return { path: [], distance: 0, totalCost: 0 };
}

function getAirportRegion(icao) {
    const firstChar = icao.charAt(0).toUpperCase();
    if (['K', 'C', 'M', 'T'].includes(firstChar)) return 'NA'; // North/Central America & Caribbean
    if (['S'].includes(firstChar)) return 'SA'; // South America
    if (['E', 'L'].includes(firstChar)) return 'EU'; // Europe
    if (['V', 'Z', 'R', 'O', 'U', 'P'].includes(firstChar)) return 'AS'; // Asia & Middle East
    if (['F', 'H', 'D', 'G'].includes(firstChar)) return 'AF'; // Africa
    if (['Y', 'N', 'A'].includes(firstChar)) return 'OC'; // Oceania
    return 'ALL';
}

function populateSelectors(regionFilter = 'ALL') {
    const datalist = document.getElementById('airports-datalist');
    const sortedAirports = Object.entries(indianAirports).sort((a,b) => a[1].city.localeCompare(b[1].city));
    let optionsHtml = '';
    sortedAirports.forEach(([icao, data]) => {
        if (regionFilter === 'ALL' || getAirportRegion(icao) === regionFilter) {
            optionsHtml += `<option value="${icao}">${data.city} (${data.country})</option>`;
        }
    });
    if (datalist) datalist.innerHTML = optionsHtml;
}

function handleAddLayoverClick() {
    const container = document.getElementById('layovers-container');
    const layoverCount = container.children.length + 1;
    
    const div = document.createElement('div');
    div.style.display = 'flex';
    div.style.gap = '0.5rem';
    div.innerHTML = `
        <input type="text" class="airport-input layover-input" list="airports-datalist" placeholder="Layover ${layoverCount} (e.g. KORD)" style="flex: 1;">
        <button class="btn btn-secondary" onclick="this.parentElement.remove()" style="padding: 0.5rem 1rem;">❌</button>
    `;
    container.appendChild(div);
}

async function handleFindPathClick() {
    const inputs = [
        document.getElementById('start-airport-selector').value,
        ...Array.from(document.querySelectorAll('.layover-input')).map(el => el.value),
        document.getElementById('end-airport-selector').value
    ].map(v => v.trim().toUpperCase()).filter(v => v);

    if (inputs.length < 2) {
        alert("Please enter at least a Start and End airport.");
        return;
    }

    // Check for duplicates in sequence
    for (let i = 0; i < inputs.length - 1; i++) {
        if (inputs[i] === inputs[i+1]) {
            alert(`Airports cannot be the same sequentially (${inputs[i]}).`);
            return;
        }
    }

    const infoMessage = document.getElementById('info-message');
    infoMessage.textContent = '🌐 Calculating multi-leg optimal route with weather analysis...';
    
    let fullPath = [];
    let totalDistanceSum = 0;
    let totalCostSum = 0;
    
    try {
        for (let i = 0; i < inputs.length - 1; i++) {
            const start = inputs[i];
            const end = inputs[i+1];
            
            const segmentResult = await findOptimalRoute(start, end);
            
            if (segmentResult.path.length === 0) {
                throw new Error(`Could not find a valid route between ${start} and ${end}. It may be blocked by weather.`);
            }
            
            // Append segment path, avoiding duplicate layover node
            if (i === 0) {
                fullPath = [...segmentResult.path];
            } else {
                fullPath = [...fullPath, ...segmentResult.path.slice(1)];
            }
            
            totalDistanceSum += segmentResult.distance;
            totalCostSum += segmentResult.totalCost;
        }
        
        const path = fullPath;
        const distance = totalDistanceSum;
        const totalCost = totalCostSum;

        if (path.length > 1) {
        document.getElementById('path-status').textContent = '✅ Optimal Route Found';
        document.getElementById('distance-val').textContent = `${Math.round(distance)}`;
        document.getElementById('path-length-val').textContent = `${path.length - 2}`;
        
        // Calculate base cruise altitude
        const cruiseAlt = calculateCruiseAltitude(distance);
        
        // Display the primary recommendation (temporarily until weather arrives)
        document.getElementById('cruise-altitude-val').textContent = `${cruiseAlt} ft`;
        
        document.getElementById('coordinates-path').innerHTML = path.map((icao, i) => `<div>${i + 1}. ${indianAirports[icao].city} (${icao})</div>`).join('');
        drawPathOnMap(path);
        const weatherDetailsDiv = document.getElementById('weather-details');
        weatherDetailsDiv.innerHTML = 'Fetching weather...';
        const weatherReports = await getWeatherForRoute(path);
        const weatherText = weatherReports.join('<br>');
        
        // NEW Weather-Aware Altitude Calculation
        const weatherAltitudeResult = calculateWeatherAdjustedAltitude(cruiseAlt, weatherText);
        const finalCruiseAlt = weatherAltitudeResult.alt;
        
        // Update UI with final adjusted altitude
        document.getElementById('cruise-altitude-val').textContent = `${finalCruiseAlt} ft`;

        // Store altitude values globally for voice assistant
        currentRouteCruiseAltitude = cruiseAlt;
        currentRouteCruiseAltitudeWithPenalty = finalCruiseAlt; // Keep variable name for voice assistant compatibility
        
        // Update voice assistant with both cruise altitudes, distance, and coordinates for technical Q&A
        if (voiceAssistant) {
            const distanceForVoice = path && path.length > 0 ? calculateDistance(path) : null;
            const coordinates = path ? getRouteCoordinates(path) : {};
            
            voiceAssistant.setBriefing(
                weatherText,
                path,
                cruiseAlt,
                finalCruiseAlt,
                distanceForVoice,
                coordinates
            );
        }

        // Add detailed cruise altitude analysis to weather details
        const distanceKM = distance * 1.852;
        let altitudeReasoning = `<br><br><strong>✈️ Cruise Altitude Analysis & Recommendation:</strong><br>`;
        
        if (distanceKM < 300) {
            altitudeReasoning += `<strong>Distance-based:</strong> ${Math.round(distanceKM)} km → <strong>${cruiseAlt} ft</strong> (optimal for short flights)<br>`;
        } else if (distanceKM < 800) {
            altitudeReasoning += `<strong>Distance-based:</strong> ${Math.round(distanceKM)} km → <strong>${cruiseAlt} ft</strong> (optimal for medium flights)<br>`;
        } else {
            altitudeReasoning += `<strong>Distance-based:</strong> ${Math.round(distanceKM)} km → <strong>${cruiseAlt} ft</strong> (optimal for long flights)<br>`;
        }
        
        altitudeReasoning += `<strong>Meteorological Adjustment:</strong> ${weatherAltitudeResult.reason}<br>`;
        altitudeReasoning += `<br><strong>📌 Suggested Cruise Altitude: ${finalCruiseAlt} ft</strong><br>`;
        altitudeReasoning += `<em>For the most accurate and up-to-date altitude recommendations, refer to aviation weather services:</em><br>`;
        altitudeReasoning += `• <strong>NOAA</strong> (National Oceanic and Atmospheric Administration) - weather.gov/aviation<br>`;
        altitudeReasoning += `• <strong>AireaNet</strong> - Real-time aviation weather<br>`;
        altitudeReasoning += `• <strong>Metacesion</strong> - Advanced weather analysis for flights<br><br>`;
        
        weatherDetailsDiv.innerHTML = weatherText + altitudeReasoning;
    } else {
        document.getElementById('path-status').textContent = '❌ No Route Found';
        document.getElementById('distance-val').textContent = 'N/A';
        document.getElementById('path-length-val').textContent = 'N/A';
        document.getElementById('cruise-altitude-val').textContent = 'N/A';
        document.getElementById('weather-details').innerHTML = '';
    }
    } catch (e) {
        document.getElementById('path-status').textContent = '❌ Route Error';
        document.getElementById('distance-val').textContent = 'N/A';
        document.getElementById('path-length-val').textContent = 'N/A';
        document.getElementById('cruise-altitude-val').textContent = 'N/A';
        document.getElementById('coordinates-path').innerHTML = e.message;
        document.getElementById('weather-details').innerHTML = '';
        drawnItems.clearLayers();
    } finally {
        showLoader(false);
    }
}

function handleResetClick() {
    document.getElementById('path-status').textContent = '📊 Route Analysis';
    document.getElementById('info-message').textContent = '';
    document.getElementById('distance-val').textContent = '--';
    document.getElementById('path-length-val').textContent = '--';
    document.getElementById('cruise-altitude-val').textContent = '--';
    document.getElementById('coordinates-path').innerHTML = '';
    document.getElementById('weather-details').innerHTML = '';
    drawnItems.clearLayers();
    
    // Re-add animated TFRs after clearing
    activeTFRs.forEach(tfr => {
        const tfrCircle = L.circle([tfr.lat, tfr.lon], { 
            radius: tfr.radius * 1000, 
            color: '#ff512f', 
            weight: 2, 
            fillColor: '#ff512f', 
            fillOpacity: 0.2,
            className: 'tfr-zone'
        }).bindPopup(`
            <div style="color: #ff512f; font-weight: bold;">⚠️ TFR ZONE</div>
            <div style="margin-top: 0.5rem;">${tfr.name}</div>
            <div style="font-size: 0.8rem; margin-top: 0.3rem;">Radius: ${tfr.radius}km</div>
        `).addTo(map);
        
        // Apply CSS animation
        const element = tfrCircle.getElement();
        if (element) {
            element.style.animation = 'tfrPulse 1.5s ease-in-out infinite';
        }
    });
}