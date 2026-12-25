"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pickLocaleForCountry = pickLocaleForCountry;
exports.geolocationNear = geolocationNear;
const CountryLanguages_1 = __importDefault(require("../CountryLanguages"));
// how far from the IP's location an emulated position may be, so the sessions of one city don't all
// stand on the same point
const maxOffsetMeters = 3e3;
const earthRadiusMeters = 6371e3;
/**
 * A browser language list (eg, "de-DE,de,en-US,en") for a country, chosen at random by how many people
 * there speak each candidate language. Undefined for an unknown country.
 */
function pickLocaleForCountry(countryCode, random = Math.random) {
    const choices = countryCode ? CountryLanguages_1.default[countryCode.toUpperCase()] : undefined;
    if (!choices?.length)
        return undefined;
    const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
    let point = random() * total;
    for (const [languages, weight] of choices) {
        point -= weight;
        if (point < 0)
            return languages;
    }
    return choices[choices.length - 1][0];
}
/**
 * A position within a few kilometres of the location, with the accuracy a desktop browser reports for
 * a Wi-Fi based fix. Undefined when the location has no coordinates.
 */
function geolocationNear(location, random = Math.random) {
    const { latitude, longitude } = location ?? {};
    if (typeof latitude !== 'number' || typeof longitude !== 'number')
        return undefined;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude))
        return undefined;
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180)
        return undefined;
    // uniform inside a disc
    const distance = maxOffsetMeters * Math.sqrt(random());
    const bearing = random() * 2 * Math.PI;
    const latRadians = (latitude * Math.PI) / 180;
    const dLat = (distance * Math.cos(bearing)) / earthRadiusMeters;
    const dLon = (distance * Math.sin(bearing)) / (earthRadiusMeters * Math.max(Math.cos(latRadians), 0.01));
    const newLatitude = Math.max(-90, Math.min(90, latitude + (dLat * 180) / Math.PI));
    let newLongitude = longitude + (dLon * 180) / Math.PI;
    if (newLongitude > 180)
        newLongitude -= 360;
    if (newLongitude < -180)
        newLongitude += 360;
    return {
        latitude: Number(newLatitude.toFixed(6)),
        longitude: Number(newLongitude.toFixed(6)),
        accuracy: Math.round(20 + random() * 80),
    };
}
//# sourceMappingURL=localeAndGeolocationFromIp.js.map