// File: /netlify/functions/answer-weather-question.js
// Answers questions about a weather briefing using AI

const { HfInference } = require("@huggingface/inference");
const hf = new HfInference(process.env.HUGGINGFACE_TOKEN);

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: JSON.stringify({ error: "Method Not Allowed" }) };
  }

  try {
    // Handle both string body and parsed body
    let body = event.body;
    if (typeof body === 'string') {
      body = JSON.parse(body);
    }

    const { question, intent, briefingSummary, route, cruiseAltitude, cruiseAltitudeWithPenalty, routeDistance, routeCoordinates } = body;

    if (!briefingSummary) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "No briefing summary provided" }),
      };
    }

    if (!question) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "No question provided" }),
      };
    }

    const userPrompt = `
You are an expert aviation weather briefing assistant helping pilots understand their flight conditions. Answer questions about weather, hazards, safety, altitude, and flight recommendations based on the provided briefing. Include technical aviation terms and parameters.

ROUTE AND NAVIGATION DATA:
${route && route.length > 0 ? `Flight Route: ${route.join(" -> ")}` : "Unknown"}
${routeDistance ? `Total Distance: ${routeDistance} nautical miles (NM)` : "Distance not available"}
${routeCoordinates && Object.keys(routeCoordinates).length > 0 ? `Airport Coordinates (Latitude/Longitude):
${route && route.map(code => {
  const coords = routeCoordinates[code];
  if (coords) {
    const latDir = coords.lat >= 0 ? 'N' : 'S';
    const lonDir = coords.lon >= 0 ? 'E' : 'W';
    return `- ${code}: ${Math.abs(coords.lat).toFixed(4)}°${latDir}, ${Math.abs(coords.lon).toFixed(4)}°${lonDir}`;
  }
  return `- ${code}: Coordinates not available`;
}).join('\n')}` : ""}

IMPORTANT ALTITUDE INFORMATION - Always mention BOTH values when discussing altitude:
- Real Cruise Altitude (based on distance): ${cruiseAltitude ? cruiseAltitude + ' feet (Flight Level ' + Math.round(cruiseAltitude/100) + ', ' + (cruiseAltitude * 0.3048).toFixed(0) + ' meters)' : 'Not provided'}
- Penalty-Adjusted Cruise Altitude (weather/TFR): ${cruiseAltitudeWithPenalty ? cruiseAltitudeWithPenalty + ' feet (Flight Level ' + Math.round(cruiseAltitudeWithPenalty/100) + ', ' + (cruiseAltitudeWithPenalty * 0.3048).toFixed(0) + ' meters)' : 'Not provided'}

Weather Briefing Summary:
${briefingSummary}

User's Question: ${question}

Intent/Category: ${intent || "general"}

INSTRUCTIONS:
1. Answer ACCURATELY based on the weather briefing and flight data provided above
2. Include TECHNICAL TERMS: Use proper aviation terminology (METAR, TAF, Flight Levels, WGS84, Haversine, bearing, heading, true course, etc.)
3. For altitude questions: ALWAYS mention both cruise altitude values with Flight Level and metric equivalents
4. For coordinate/route questions: Reference specific latitude/longitude values provided above
5. For distance questions: Include nautical miles, kilometers, and statute mile conversions
6. For weather questions: Extract specific conditions (wind vectors, temperatures, visibility in statute miles, turbulence layers)
7. For safety questions: Assess based on hazards mentioned; reference SIGMETs, AIRMETs, and NOTAMs
8. For wind analysis: Discuss wind vectors (direction/speed), headwind/tailwind components, wind shear, crosswind components
9. For turbulence/icing/visibility: Reference specific flight levels and altitudes where conditions occur
10. Keep responses conversational but precise (2-4 sentences max)
11. If specific data isn't available, direct pilots to the exact section where it can be found

FORMAT GUIDANCE:
- Altitudes: "XXXX feet (Flight Level XXX, XXXX meters)"
- Distances: "XXX nautical miles (XXX kilometers / XXX statute miles)"
- Coordinates: "XX.XXXX°N/S, XX.XXXX°E/W"
- Wind: "from direction at speed knots" (e.g., "180/15KT means from south at 15 knots")
- Temperatures: "XX°C (XX°F)"

Be specific with technical data - don't generalize when exact values are available.
    `;

    const response = await hf.chatCompletion({
      model: 'mistralai/Mistral-7B-Instruct-v0.2',
      messages: [
        {
          role: "system",
          content: `You are an expert flight dispatcher assistant helping pilots understand their weather briefing. 
Keep responses concise and practical. If a pilot asks about safety, be clear and direct.
Respond in plain conversational English suitable for text-to-speech synthesis (avoid markdown).`,
        },
        {
          role: "user",
          content: userPrompt,
        },
      ],
      max_tokens: 150,
    });

    const answer = response.choices[0].message.content.trim();

    return {
      statusCode: 200,
      body: JSON.stringify({ answer: answer }),
    };

  } catch (error) {
    console.error("Error in answer-weather-question:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Failed to generate answer",
        details: error.message,
      }),
    };
  }
};
