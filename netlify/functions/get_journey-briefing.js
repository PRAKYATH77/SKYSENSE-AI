// File: /netlify/functions/get_journey-briefing.js
// Generates AI weather briefing for flight planning using Hugging Face API

const { HfInference } = require("@huggingface/inference");
const hf = new HfInference(process.env.HUGGINGFACE_TOKEN);

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { 
      statusCode: 405, 
      body: JSON.stringify({ error: "Method Not Allowed" })
    };
  }

  try {
    // Parse body - handle both string and object
    let body = event.body;
    if (typeof body === 'string') {
      body = JSON.parse(body);
    }

    const { metarData, tafData, sigmetData, notamData, route } = body;

    if (!route || route.length === 0) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "No route provided" }),
      };
    }

    // Validate we have at least some data
    if (!metarData && !tafData && !sigmetData) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "No weather data provided" }),
      };
    }

    const userPrompt = `
Generate a flight briefing for the route: ${route.join(" -> ")}.

1. SIGMETs (Active Aviation Warnings):
${JSON.stringify(sigmetData || [], null, 2)}

2. METARs (Current Airport Conditions):
${JSON.stringify(metarData || [], null, 2)}

3. TAFs (Airport Forecasts):
${JSON.stringify(tafData || [], null, 2)}

4. NOTAMs (Notices to Air Missions):
${notamData || "None reported"}

Provide a concise but comprehensive weather and NOTAM briefing suitable for flight planning.
`;

    const response = await hf.chatCompletion({
      model: 'mistralai/Mistral-7B-Instruct-v0.2',
      messages: [
        {
          role: "system",
          content: `You are an expert flight dispatcher. You MUST respond entirely in English. Do not use any other languages or characters.
Do not hallucinate or guess airport names; refer to them only by the ICAO codes provided in the data.
Your response MUST have two parts, separated by the exact text "[---RECOMMENDATIONS---]".

Part 1: AI Weather Assessment
- Use this exact Markdown structure:
**AI Confidence Score:** [Generate a realistic percentage (e.g. 95%) based on the clarity and completeness of the data. Lower the score if data is missing or conflicting. Highlight in green if >90%, yellow if >75%, red if lower, using HTML span tags.]
**Overall Assessment:** [Your one-line assessment]
**Key Hazards:** [1-2 lines on hazards. Use <span data-tooltip-id="..."> for tooltips.]
**Departure/Arrival Weather:**
*[ICAO]:* [One-line summary]
**En Route Conditions:** [1-2 lines on en-route weather]
**Critical NOTAMs:** [1-2 line summary of the provided NOTAMs, translating them into simple English. State "None" if none are reported.]

[---RECOMMENDATIONS---]

Part 2: Technical Recommendations Content
- Write 2-3 sentences of technical advice.
- DO NOT include a title or heading in this part.`,
        },
        {
          role: "user",
          content: userPrompt,
        },
      ],
      max_tokens: 500,
    });
    
    const summaryText = response.choices[0].message.content;

    return {
      statusCode: 200,
      body: JSON.stringify({ summary: summaryText }),
    };

  } catch (error) {
    console.error("Error in get_journey-briefing:", error);
    
    // Return detailed error info
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Failed to get AI briefing",
        details: error.message,
        token: process.env.HUGGINGFACE_TOKEN ? "Token set" : "Token missing"
      }),
    };
  }
};