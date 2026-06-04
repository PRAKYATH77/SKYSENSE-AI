const fs = require('fs');

console.log('Reading airports.json...');
const data = JSON.parse(fs.readFileSync('airports.json', 'utf8'));

const filteredAirports = {};
let count = 0;

for (const icao in data) {
    const airport = data[icao];
    // Keep only airports with valid IATA codes (usually medium/large commercial)
    if (airport.iata && airport.iata.trim() !== '') {
        filteredAirports[icao] = {
            city: airport.city || airport.name, // fallback to name if city is empty
            lat: airport.lat,
            lon: airport.lon,
            country: airport.country
        };
        count++;
    }
}

const fileContent = `const globalAirports = ${JSON.stringify(filteredAirports, null, 2)};`;

fs.writeFileSync('globalAirports.js', fileContent);
console.log(`Successfully filtered down to ${count} commercial airports.`);
console.log('Wrote to globalAirports.js');
