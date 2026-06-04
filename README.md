<div align="center">
  <img src="https://openweathermap.org/img/wn/11d@2x.png" alt="SkySense AI Logo" width="100"/>
  <h1>SkySense AI</h1>
  <p><strong>An Autonomous, AI-Powered Flight Dispatcher & Routing Engine</strong></p>
</div>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#architecture">Architecture</a> •
  <a href="#installation">Installation</a> •
  <a href="#technology-stack">Technology Stack</a>
</p>

SkySense AI is a professional-grade aviation weather briefing and dynamic flight routing application. Built for pilots, drone operators, and aviation enthusiasts, it bridges the gap between complex meteorological data and actionable flight decisions.

By combining real-time aviation APIs, autonomous graph routing algorithms (Dijkstra), and Hugging Face Large Language Models (LLMs), SkySense AI democratizes access to professional flight planning tools normally locked behind expensive subscriptions like ForeFlight.

---

## ✨ Key Features

### 🌍 Global "Weather-Dodging" Routing Engine
Unlike traditional planners that require manual weather avoidance, SkySense uses an autonomous **Two-Pass Dijkstra Algorithm**. 
* **Global Graph Processing:** Parses a database of over 7,900 international commercial airports.
* **Live Weather Integration:** Before finalizing a route, the engine fetches live OpenWeatherMap API data for the flight corridor.
* **Autonomous Detours:** Automatically applies massive mathematical penalties to edges containing heavy clouds, rain, or thunderstorms, forcing the algorithm to visually reroute the aircraft around the weather.
* **Multi-Leg Layovers:** Plan complex, multi-stop flights across the globe. The engine dynamically calculates and stitches independent Dijkstra path segments together for a continuous journey.

### 🤖 LLM-Powered Plain English Briefings
Aviation data (METARs, TAFs, NOTAMs) is famously difficult to read, written in 1970s teletype shorthand (e.g., `BOS RWY 04R/22L CLSD`).
* **Hugging Face Translation:** A serverless backend securely queries a Hugging Face LLM (Mistral/Llama) to translate raw, encrypted aviation codes into a plain-English briefing.
* **AI Confidence Scoring:** To combat "Automation Bias", the AI is strictly prompted to output an internal Confidence Score (e.g., 95%) based on the completeness of the data, visually warning the pilot if data is conflicting or missing.

### 🎙️ Interactive Cockpit Voice Assistant
Cockpits are busy environments. SkySense AI features a built-in Web Speech API Voice Assistant. Pilots can literally ask the application, *"What are the wind conditions at JFK?"* and the AI will audibly read back the targeted briefing data, allowing for hands-free operation.

### 📡 Live Interactive Map Radar
Integrates `Leaflet.js` with live OpenWeatherMap precipitation tile layers, displaying real-time global storm data directly beneath the generated flight path.

---

## 🏗️ System Architecture & Design

This project demonstrates several advanced **System Design** principles:

1. **Client-Server Security Decoupling:** The frontend (`script.js`) handles the intensive graph routing and UI rendering natively in the browser. However, to prevent the theft of sensitive AI API keys, a decoupled **Node.js Serverless Backend** (`netlify/functions/`) acts as a secure proxy for all Hugging Face inference calls.
2. **Client-Side Compute Optimization:** Running Dijkstra's algorithm on an 8,000-node graph would traditionally freeze the browser's JavaScript event loop. The routing engine optimizes this by using bounding-box heuristics to generate sparse edges, and replaces slow `Set` operations with a highly optimized Array-based Priority Queue, allowing routes to calculate in ~50ms without backend compute.
3. **Caching & API Orchestration:** To avoid hitting rate-limits when querying weather for an 8,000-node graph, the routing engine uses a localized `globalWeatherCache` combined with `Promise.all()` to concurrently fetch data *only* for the primary flight corridor.

---

## 🛠️ Technology Stack

* **Frontend:** Vanilla JavaScript (ES6+), HTML5, CSS3
* **Map Engine:** Leaflet.js, Stadia Maps, OpenWeatherMap Tiles
* **Backend:** Node.js, Netlify Serverless Functions
* **AI Integration:** Hugging Face Inference API (Mistral/Llama models)
* **Data Sources:** AviationWeather.gov API (METAR/TAF/SIGMET), OpenWeatherMap API

---

## 🚀 Quick Start

### 1. Clone Repository
```bash
git clone https://github.com/PRAKYATH77/SKYSENSE-AI.git
cd SKYSENSE-AI
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Create a `.env` file in the root directory:
```bash
cp .env.example .env
```
Add your API keys:
```env
HUGGINGFACE_TOKEN=your_huggingface_token
OPENWEATHER_API_KEY=your_openweather_api_key
```

### 4. Start Development Server
```bash
npm start
```
The application will be available at `http://localhost:8080`.

---

## 👨‍💻 About The Developer

This project was engineered to solve complex algorithmic and UX challenges in the aviation technology space, demonstrating end-to-end full-stack capabilities, system design optimization, and modern AI integration.

**Author:** Prakyath S Kumar / Vaibhav Bansal  
**Repository:** [PRAKYATH77/SKYSENSE-AI](https://github.com/PRAKYATH77/SKYSENSE-AI)
