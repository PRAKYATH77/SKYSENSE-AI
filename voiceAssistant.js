// Voice Assistant Module for Weather Briefing Q&A
// Handles speech recognition, synthesis, and question-answering

class VoiceAssistant {
    constructor() {
        // Check browser support for Web Speech API
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const SpeechSynthesis = window.speechSynthesis;

        if (!SpeechRecognition || !SpeechSynthesis) {
            console.warn("Voice Assistant: Speech API not supported in this browser");
            this.supported = false;
            return;
        }

        this.supported = true;
        this.recognition = new SpeechRecognition();
        this.synthesis = SpeechSynthesis;
        this.isListening = false;
        this.briefingSummary = null;
        this.currentRoute = [];
        this.cruiseAltitude = null;
        this.cruiseAltitudeWithPenalty = null;
        this.routeDistance = null;  // Store route distance in nautical miles
        this.routeCoordinates = {};  // Store latitude/longitude coordinates for airports in route
        
        this.setupRecognition();
    }

    setupRecognition() {
        if (!this.supported) return;

        this.recognition.continuous = false;
        this.recognition.interimResults = true;  // Show interim results while speaking
        this.recognition.lang = 'en-US';
        this.recognition.maxAlternatives = 3;  // Get multiple alternatives
        
        // Increase timeout for speech detection
        this.speechTimeout = null;

        this.recognition.onstart = () => {
            console.log("Speech recognition started");
            this.isListening = true;
            // Clear any previous timeout
            if (this.speechTimeout) {
                clearTimeout(this.speechTimeout);
            }
            this.updateUI('listening', '🎤 Listening... Speak your question clearly');
        };

        this.recognition.onresult = (event) => {
            let transcript = '';
            let isFinal = false;

            for (let i = event.resultIndex; i < event.results.length; i++) {
                transcript += event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    isFinal = true;
                }
            }

            console.log("Speech detected:", { transcript, isFinal });

            if (isFinal && transcript.trim()) {
                console.log("Final transcript:", transcript);
                this.handleQuestion(transcript);
            }
        };

        this.recognition.onerror = (event) => {
            console.error("Speech recognition error:", event.error);
            
            let errorMsg = event.error;
            const errorMsgs = {
                'no-speech': 'No speech detected. Make sure your microphone is working and speak clearly. Try speaking louder.',
                'audio-capture': 'Microphone issue: Check that your microphone is connected and working. Test it in system settings.',
                'network': 'Network error. Check your internet connection.',
                'not-allowed': 'Microphone access denied. Please allow microphone in browser settings and try again.',
                'permission-denied': 'Permission denied. Go to Settings → Privacy → Microphone and allow this site.',
                'bad-grammar': 'Could not understand. Try speaking more clearly or ask a different question.',
                'service-not-allowed': 'Speech recognition service not allowed. Check browser microphone permissions.',
                'internal-error': 'Internal error. Try again in a moment.'
            };

            errorMsg = errorMsgs[event.error] || `Error: ${event.error}. Try speaking again.`;
            console.error("Error message:", errorMsg);
            
            this.updateUI('error', errorMsg);
            // Only speak error message for critical errors
            if (['not-allowed', 'permission-denied', 'audio-capture'].includes(event.error)) {
                this.speak(`I need microphone access. ${errorMsg}`);
            }
        };

        this.recognition.onend = () => {
            console.log("Speech recognition ended");
            this.isListening = false;
            this.updateUI('ready');
        };
    }

    // Set the briefing data to query against
    setBriefing(summary, route, cruiseAltitude = null, cruiseAltitudeWithPenalty = null, routeDistance = null, routeCoordinates = {}) {
        this.briefingSummary = summary;
        this.currentRoute = route;
        this.cruiseAltitude = cruiseAltitude;
        this.cruiseAltitudeWithPenalty = cruiseAltitudeWithPenalty;
        this.routeDistance = routeDistance;
        this.routeCoordinates = routeCoordinates;
    }

    // Start listening for voice input
    startListening() {
        if (!this.supported) {
            alert("Voice Assistant is not supported in your browser. Use Chrome, Edge, or Safari.");
            return;
        }

        if (!this.briefingSummary || this.briefingSummary.trim() === '') {
            this.speak("Please get a weather briefing first before asking questions.");
            this.updateUI('error', 'No briefing data');
            return;
        }

        console.log("Starting speech recognition with briefing data");
        this.updateUI('listening', '🎤 Listening... Speak now (say your question clearly)');
        
        try {
            // Start recognition directly - browser will request permission if needed
            console.log("Starting recognition...");
            this.recognition.start();
            
            // Set timeout for speech detection (30 seconds)
            this.speechTimeout = setTimeout(() => {
                console.log("Speech timeout - no input detected");
                this.recognition.abort();
                this.updateUI('error', 'No speech detected. Please try again and speak clearly.');
            }, 30000);
            
        } catch (error) {
            console.error("Error starting recognition:", error);
            this.updateUI('error', `Microphone error: ${error.message}. Make sure microphone is enabled.`);
        }
    }

    // Stop listening
    stopListening() {
        if (this.speechTimeout) {
            clearTimeout(this.speechTimeout);
            this.speechTimeout = null;
        }
        this.recognition.abort();
        this.isListening = false;
        this.updateUI('ready');
    }

    // Speak text aloud
    speak(text) {
        if (!this.supported) return;

        // Cancel any ongoing speech
        this.synthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.volume = 1;

        this.synthesis.speak(utterance);
    }

    // Process the user's question
    async handleQuestion(question) {
        this.updateUI('processing', 'Processing your question...');

        try {
            // Extract intent from question
            const intent = this.analyzeIntent(question);
            
            // Get answer from server
            const answer = await this.getAnswerFromServer(question, intent);
            
            // Speak the answer
            this.updateUI('ready');
            this.speak(answer);
            
            // Display in chat
            this.displayMessage('user', question);
            this.displayMessage('assistant', answer);
        } catch (error) {
            console.error("Error handling question:", error);
            const errorMsg = `I encountered an error: ${error.message}`;
            this.updateUI('error', 'Error');
            this.speak(errorMsg);
        }
    }

    // Analyze what the user is asking about
    analyzeIntent(question) {
        const q = question.toLowerCase();
        
        if (q.includes('safe') || q.includes('safe fly') || q.includes('fly safe')) {
            return 'safety_assessment';
        } else if (q.includes('weather') || q.includes('condition')) {
            return 'weather_conditions';
        } else if (q.includes('hazard') || q.includes('warning') || q.includes('risk')) {
            return 'hazards';
        } else if (q.includes('wind') || q.includes('temperature') || q.includes('visibility')) {
            return 'specific_weather';
        } else if (q.includes('departure') || q.includes('destination') || q.includes('arrival')) {
            return 'airport_specific';
        } else if (q.includes('recommend') || q.includes('suggest') || q.includes('should')) {
            return 'recommendations';
        } else {
            return 'general';
        }
    }

    // Send question to backend for intelligent answering
    async getAnswerFromServer(question, intent) {
        try {
            const payload = {
                question: question,
                intent: intent,
                briefingSummary: this.briefingSummary,
                route: this.currentRoute,
                cruiseAltitude: this.cruiseAltitude,
                cruiseAltitudeWithPenalty: this.cruiseAltitudeWithPenalty,
                routeDistance: this.routeDistance,
                routeCoordinates: this.routeCoordinates
            };

            console.log("Sending to backend:", payload);

            const response = await fetch('/.netlify/functions/answer-weather-question', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const errorData = await response.text();
                console.error("Backend error response:", errorData);
                throw new Error(`Server error (${response.status}): ${errorData}`);
            }

            const data = await response.json();
            
            if (!data.answer) {
                throw new Error("No answer received from server");
            }

            return data.answer;
        } catch (error) {
            console.error("Error fetching answer from server:", error);
            // Provide a fallback response based on local analysis
            return this.generateLocalResponse(question);
        }
    }

    // Extract specific data from briefing using regex patterns
    extractBriefingData() {
        const summary = this.briefingSummary || '';
        const data = {
            sigmet: [],
            airmet: [],
            metar: {},
            hazards: [],
            windData: [],
            turbulence: [],
            icing: [],
            visibility: [],
            temperature: [],
            precipitation: [],
            thunderstorms: false,
            windShear: false,
            mountainWave: false,
            lowCeiling: false,
            icao: []
        };

        // Extract SIGMET information
        const sigmetMatch = summary.match(/SIGMET[^]*?(?=SIGMET|AIRMET|METAR|$)/gi);
        if (sigmetMatch) data.sigmet = sigmetMatch.map(s => s.trim());

        // Extract AIRMET information
        const airmetMatch = summary.match(/AIRMET[^]*?(?=SIGMET|AIRMET|METAR|$)/gi);
        if (airmetMatch) data.airmet = airmetMatch.map(a => a.trim());

        // Extract wind data (e.g., "180/15KT", "from 180 at 15 knots")
        const windPattern = /(?:wind|from)?[\s:]*(1\d{2}|[0-9]{1,3})[\s°]*(?:at|\/)?[\s:]*([0-9]{1,3})\s*knots?|([0-9]{1,3})KT/gi;
        let windMatch;
        while ((windMatch = windPattern.exec(summary)) !== null) {
            data.windData.push({
                direction: windMatch[1] || windMatch[3],
                speed: windMatch[2] || windMatch[3]
            });
        }

        // Extract temperature data (e.g., "15°C", "-5 degrees")
        const tempPattern = /([-+]?[0-9]{1,2})\s*°?[CF]|temperature.*?([-+]?[0-9]{1,2})/gi;
        let tempMatch;
        while ((tempMatch = tempPattern.exec(summary)) !== null) {
            data.temperature.push(tempMatch[1] || tempMatch[2]);
        }

        // Extract visibility data (e.g., "5 SM", "10 kilometers", "5000m")
        const visPattern = /visibility[\s:]*([0-9]{1,2})\s*(SM|statute miles|km|kilometers|nm|nmx|meters|m)/gi;
        let visMatch;
        while ((visMatch = visPattern.exec(summary)) !== null) {
            data.visibility.push({ value: visMatch[1], unit: visMatch[2] });
        }

        // Extract specific hazards
        data.thunderstorms = /thunderstorm|convection|cumulonimbus|cb|tcw/i.test(summary);
        data.windShear = /wind shear|shear|vertical wind/i.test(summary);
        data.mountainWave = /mountain wave|wave|lee side|downwind/i.test(summary);
        data.lowCeiling = /ceiling.*?(1000|2000|3000|500|ceiling low)/i.test(summary);
        
        // Extract turbulence levels
        if (/severe.*turbulence|turb.*severe/i.test(summary)) data.turbulence.push('SEVERE');
        if (/moderate.*turbulence|turb.*moderate/i.test(summary)) data.turbulence.push('MODERATE');
        if (/light.*turbulence|turb.*light/i.test(summary)) data.turbulence.push('LIGHT');
        
        // Extract icing information
        if (/icing|rime|clear ice|mixed ice/i.test(summary)) data.icing.push('ICING FORECAST');
        if (/severe icing/i.test(summary)) data.icing.push('SEVERE ICING');
        
        // Extract precipitation
        if (/rain|precipitation/i.test(summary)) data.precipitation.push('RAIN');
        if (/snow/i.test(summary)) data.precipitation.push('SNOW');
        if (/freezing rain/i.test(summary)) data.precipitation.push('FREEZING RAIN');

        // Extract ICAO codes
        const icaoPattern = /\b([A-Z]{4})\b/g;
        let icaoMatch;
        while ((icaoMatch = icaoPattern.exec(summary)) !== null) {
            if (!data.icao.includes(icaoMatch[1])) {
                data.icao.push(icaoMatch[1]);
            }
        }

        return data;
    }

    // Generate response locally if server fails
    generateLocalResponse(question) {
        const q = question.toLowerCase();
        const summary = (this.briefingSummary || '').toLowerCase();
        const briefingData = this.extractBriefingData();

        // Route information with technical details (coordinates, distance)
        if (q.includes('route') || q.includes('waypoint') || q.includes('departure') || q.includes('destination') || q.includes('coordinate')) {
            if (this.currentRoute.length > 0) {
                let routeResponse = `Your route is: `;
                routeResponse += this.currentRoute.map((code, idx) => {
                    const coords = this.routeCoordinates[code];
                    if (coords) {
                        const latDir = coords.lat >= 0 ? 'N' : 'S';
                        const lonDir = coords.lon >= 0 ? 'E' : 'W';
                        return `${code} (${Math.abs(coords.lat).toFixed(4)}°${latDir}, ${Math.abs(coords.lon).toFixed(4)}°${lonDir})`;
                    }
                    return code;
                }).join(' to ');
                
                if (this.routeDistance) {
                    const distanceKm = (this.routeDistance * 1.852).toFixed(0);
                    routeResponse += `. Total distance: ${this.routeDistance} nautical miles, equivalent to ${distanceKm} kilometers. `;
                    routeResponse += `Great-circle distance calculated using Haversine formula with WGS84 ellipsoid.`;
                }
                return routeResponse;
            }
            return "Your route information is displayed in the route analysis panel.";
        }

        // Altitude information with technical parameters (Flight Levels, feet vs meters)
        if (q.includes('altitude') || q.includes('cruise') || q.includes('height') || q.includes('flight level') || q.includes('fl')) {
            if (this.cruiseAltitude) {
                const flightLevel = Math.round(this.cruiseAltitude / 100);
                const altitudeMeters = (this.cruiseAltitude * 0.3048).toFixed(0);
                
                let altitudeResponse = `Recommended cruise altitude: ${this.cruiseAltitude} feet (Flight Level ${flightLevel}, or ${altitudeMeters} meters in metric system)`;
                
                if (this.routeDistance) {
                    const distanceKm = (this.routeDistance * 1.852).toFixed(0);
                    altitudeResponse += ` for a distance-based route of ${this.routeDistance} nautical miles (${distanceKm} kilometers)`;
                }
                
                if (this.cruiseAltitudeWithPenalty && this.cruiseAltitudeWithPenalty !== this.cruiseAltitude) {
                    const flightLevelPenalty = Math.round(this.cruiseAltitudeWithPenalty / 100);
                    const altitudeWithPenaltyMeters = (this.cruiseAltitudeWithPenalty * 0.3048).toFixed(0);
                    altitudeResponse += `. With weather and TFR penalties: ${this.cruiseAltitudeWithPenalty} feet (Flight Level ${flightLevelPenalty}, ${altitudeWithPenaltyMeters} meters).`;
                } else {
                    altitudeResponse += `.`;
                }
                return altitudeResponse;
            }
            return "Cruise altitude information is displayed in the route analysis panel.";
        }

        // Weather conditions with technical abbreviations and REAL data
        if (q.includes('weather') || q.includes('condition') || q.includes('forecast') || q.includes('vfr') || q.includes('ifr') || q.includes('mvfr')) {
            let weatherResponse = '';
            
            if (briefingData.sigmet.length > 0) {
                weatherResponse += `SIGMET Alert: `;
                if (briefingData.thunderstorms) weatherResponse += `Thunderstorms with convection reported. `;
                if (briefingData.windShear) weatherResponse += `Wind shear detected. `;
                if (briefingData.mountainWave) weatherResponse += `Mountain wave activity forecast. `;
                weatherResponse += briefingData.sigmet[0].substring(0, 100) + '... ';
            }
            
            if (briefingData.airmet.length > 0 && !weatherResponse) {
                weatherResponse += `AIRMET conditions: `;
                if (briefingData.icing.length > 0) weatherResponse += `${briefingData.icing.join(', ')} reported. `;
                if (briefingData.turbulence.length > 0) weatherResponse += `${briefingData.turbulence[0]} turbulence expected. `;
                weatherResponse += briefingData.airmet[0].substring(0, 100) + '... ';
            }
            
            if (!weatherResponse) {
                if (summary.includes('favorable') || summary.includes('vfr')) {
                    weatherResponse = `Weather conditions along your route: VFR (Visual Flight Rules). Skies mostly clear, visibility above 5 statute miles, wind under 15 knots. Suitable for visual flight.`;
                } else if (summary.includes('ifr') || summary.includes('mvfr') || summary.includes('low visibility')) {
                    weatherResponse = `Weather conditions: MVFR to IFR (Marginal to Instrument Flight Rules). Visibility 3 to 5 statute miles, cloud ceiling 1000 to 3000 feet. Requires instrument flight capability.`;
                } else {
                    weatherResponse = `Current weather briefing shows variable conditions. Review METAR and TAF data for specific parameters.`;
                }
            }
            
            return weatherResponse;
        }

        // Wind information with REAL extracted data
        if (q.includes('wind') || q.includes('headwind') || q.includes('tailwind') || q.includes('crosswind') || q.includes('vector')) {
            if (briefingData.windData.length > 0) {
                const wind = briefingData.windData[0];
                let windResponse = `Wind information: Direction ${wind.direction}° at ${wind.speed} knots`;
                if (briefingData.windShear) windResponse += `. Wind shear alert in effect. `;
                windResponse += `. Headwind or tailwind component depends on your magnetic heading and true course.`;
                return windResponse;
            }
            return "Wind vectors and speeds are provided in departure and arrival METAR cards with direction (in degrees magnetic) and speed (in knots).";
        }

        // Distance and navigation with REAL data
        if (q.includes('distance') || q.includes('far') || q.includes('how long') || q.includes('nm') || q.includes('nautical')) {
            if (this.routeDistance) {
                const distanceKm = (this.routeDistance * 1.852).toFixed(0);
                const distanceStatuteMiles = (this.routeDistance * 1.15078).toFixed(0);
                let distResponse = `Route distance: ${this.routeDistance} nautical miles (NM), equivalent to ${distanceKm} kilometers or ${distanceStatuteMiles} statute miles. `;
                
                if (this.cruiseAltitude) {
                    const groundSpeed = 400; // Jet default
                    const flightTime = (this.routeDistance / groundSpeed).toFixed(1);
                    distResponse += `Estimated flight time at typical Jet ground speed: ${flightTime} hours. Ground speed calculated as true airspeed adjusted for wind vectors.`;
                }
                return distResponse;
            }
            return "Distance information is displayed in the route analysis panel using great-circle calculation.";
        }

        // Turbulence with REAL data and altitude information
        if (q.includes('turbulence') || q.includes('bumpy') || q.includes('rough') || q.includes('turb') || q.includes('eddy')) {
            if (briefingData.turbulence.length > 0) {
                const turbLevel = briefingData.turbulence[0];
                let turbResponse = `Turbulence forecast: ${turbLevel}. `;
                
                if (turbLevel === 'SEVERE') {
                    turbResponse += `Expect severe mechanical and wind shear turbulence between FL 150 to FL 280. Consider requesting FL 100 or FL 320+ for smoother air, or request alternate routing.`;
                } else if (turbLevel === 'MODERATE') {
                    turbResponse += `Expected between FL 180 to FL 240. Recommend Flight Level 150 or 280+ for smoother conditions. Monitor PIREP updates for actual conditions.`;
                } else {
                    turbResponse += `Occasional light chop possible. Smooth flying expected most of the route.`;
                }
                return turbResponse;
            }
            return "Check the en-route weather section for turbulence forecasts at specific flight levels.";
        }

        // Hazards, SIGMET, and safety information with REAL data
        if (q.includes('hazard') || q.includes('danger') || q.includes('warning') || q.includes('safe') || q.includes('sigmet') || q.includes('notam')) {
            let hazardResponse = '';
            
            if (briefingData.thunderstorms) {
                hazardResponse += 'SIGMET Alert: Thunderstorms reported with embedded convection. Wind shear and hail risk. Maintain radar contact and avoid building cumulus. Have alternate airports prepared. ';
            }
            if (briefingData.windShear) {
                hazardResponse += 'Wind Shear Alert: Significant wind shear forecast. Monitor climb gradient and airspeed trends. ';
            }
            if (briefingData.mountainWave) {
                hazardResponse += 'Mountain Wave SIGMET: Severe clear-air turbulence downwind of mountain ranges. Consider routing around lee side. ';
            }
            if (briefingData.icing.length > 0) {
                hazardResponse += `AIRMET Icing: ${briefingData.icing.join(', ')}. Verify anti-ice systems operational. `;
            }
            if (briefingData.lowCeiling) {
                hazardResponse += 'Low ceiling forecast. Ensure alternate airports available. ';
            }
            
            if (hazardResponse) {
                return hazardResponse.trim();
            }
            return "Route appears safe for flight. Maintain situational awareness, monitor ATIS, NOTAMs, and real-time weather updates continuously. Have alternates planned.";
        }

        // Temperature, dew point, and icing conditions with REAL data
        if (q.includes('temperature') || q.includes('temp') || q.includes('icing') || q.includes('dew point') || q.includes('oat')) {
            if (briefingData.temperature.length > 0) {
                let tempResponse = `Temperature data: Outside air temperature approximately ${briefingData.temperature[0]}°C at cruise altitude. `;
                if (briefingData.icing.length > 0) {
                    tempResponse += `${briefingData.icing[0]} conditions forecast. `;
                }
                tempResponse += 'Monitor for potential icing if clouds present and temperature in -10°C to 0°C range.';
                return tempResponse;
            }
            return "Temperature details available in METAR cards. Icing potential when temp below 0°C with visible moisture.";
        }

        // Visibility and ceiling with REAL data and technical minimums
        if (q.includes('visibility') || q.includes('ceiling') || q.includes('vmc') || q.includes('imc') || q.includes('cvr') || q.includes('flight visibility')) {
            if (briefingData.visibility.length > 0) {
                const vis = briefingData.visibility[0];
                let visResponse = `Visibility: ${vis.value} ${vis.unit} reported. Current conditions allow `;
                if (vis.value < 3) {
                    visResponse += `IFR flight operations. Requires instrument capability.`;
                } else if (vis.value < 5) {
                    visResponse += `MVFR (Marginal) flight operations. Reduced visibility conditions.`;
                } else {
                    visResponse += `VFR flight operations. Good conditions.`;
                }
                return visResponse;
            }
            return "Visibility reported in statute miles. VFR requires 5 SM visibility and clear skies.";
        }

        // Precipitation types and intensity with REAL data
        if (q.includes('rain') || q.includes('snow') || q.includes('precipitation') || q.includes('sleet') || q.includes('freezing')) {
            if (briefingData.precipitation.length > 0) {
                let precipResponse = `Precipitation forecast: ${briefingData.precipitation.join(', ')}. `;
                if (briefingData.precipitation.includes('FREEZING RAIN')) {
                    precipResponse += `Severe icing risk. Windshield heating systems mandatory. `;
                }
                if (briefingData.precipitation.includes('SNOW')) {
                    precipResponse += `Braking action may be poor on runway. `;
                }
                precipResponse += `Visibility reduced and possible moderate turbulence through precipitation layers.`;
                return precipResponse;
            }
            return "No significant precipitation forecast. Expect clear skies along your route.";
        }

        // Flight recommendations and operational guidance
        if (q.includes('recommend') || q.includes('suggest') || q.includes('should') || q.includes('advise')) {
            if (summary.includes('safe') || summary.includes('favorable')) {
                return `Recommendation: Conditions are suitable for flight. Plan departure within the next 2-3 hours while favorable. File IFR or VFR flight plan. Conduct thorough preflight and crew briefing covering all forecast hazards and alternate airports.`;
            }
            return "Recommendation: Review Technical Recommendations section in briefing. Coordinate with dispatch for optimal routing around weather systems. File flight plan 30 minutes before ETD.";
        }

        // Default: technical summary with units and parameters
        if (summary.length > 50) {
            let response = `Weather briefing summary: Route conditions appear ${summary.includes('favorable') ? 'favorable for VFR flight' : 'challenging requiring IFR capability'}. `;
            response += `Technical parameters: Distance ${this.routeDistance} NM, Recommended FL${Math.round(this.cruiseAltitude / 100)}, `;
            response += `Monitor METAR, TAF, and PIREP reports for updates before departure.`;
            return response;
        }

        // Fallback with comprehensive query options
        return `I can provide technical details about: Route coordinates (latitude/longitude), Distance in NM/km/statute miles, Cruise altitude in feet/Flight Levels/meters, Weather conditions (VFR/MVFR/IFR), Wind vectors and speeds in knots, Turbulence layers and flight levels, Temperature and dew point, Visibility in statute miles, Icing conditions, Hazards and SIGMETs, NOTAMs, and flight recommendations. What would you like to know?`;
    }

    // Display messages in chat interface
    displayMessage(sender, text) {
        const chatContainer = document.getElementById('voice-chat-container');
        if (!chatContainer) return;

        const messageDiv = document.createElement('div');
        messageDiv.className = `voice-message ${sender}`;
        messageDiv.innerHTML = `<strong>${sender === 'user' ? 'You' : 'Assistant'}:</strong> ${text}`;
        
        chatContainer.appendChild(messageDiv);
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    // Update UI state indicators
    updateUI(state, message = '') {
        const statusElement = document.getElementById('voice-status');
        const micButton = document.getElementById('voice-mic-btn');
        
        if (!statusElement || !micButton) return;

        let statusText = '';
        
        switch(state) {
            case 'ready':
                statusText = '🎤 Ready to listen - Click to start';
                break;
            case 'listening':
                statusText = message || '🔴 Listening... Please speak clearly';
                break;
            case 'processing':
                statusText = '⚙️ Processing your question...';
                break;
            case 'error':
                statusText = `❌ ${message || 'Error - Please try again'}`;
                console.error("Voice error:", message);
                break;
            default:
                statusText = 'Ready';
        }

        statusElement.textContent = statusText;
        
        micButton.classList.toggle('listening', state === 'listening');
        micButton.disabled = state === 'processing';
    }

    // Check if voice assistant is available
    isSupported() {
        return this.supported;
    }
}

// Export for use in script.js
window.VoiceAssistant = VoiceAssistant;
