// rfm-stops.js — Per-user display names for CBU stops
//
// The numeric `cbu_stop` field on each forward is the stable route position
// (sort key). This module layers an optional display NAME on top of it so a
// carrier can call stop 23 "Allen Apts" without losing its place in the
// route timeline. The number stays unchanged; only the display label moves.
//
// Storage: a single localStorage key mapping stop number → display name.
// Stop names are user preferences, not forward data — they live outside
// the event log and will be sync'd by Phase B as part of the settings
// payload, not the events payload.

const STOP_NAMES_KEY = 'mcore-rfm-stop-names';

function loadMap() {
    try {
        const raw = localStorage.getItem(STOP_NAMES_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) {
        console.error('Failed to load stop names:', e);
        return {};
    }
}

function saveMap(map) {
    try {
        localStorage.setItem(STOP_NAMES_KEY, JSON.stringify(map));
        return true;
    } catch (e) {
        console.error('Failed to save stop names:', e);
        return false;
    }
}

/**
 * Return the custom display name for a stop, or null if none has been set.
 * Stop 0 ("Unassigned") never has a custom name — that's a system bucket.
 */
export function getStopName(num) {
    if (num == null || num === 0) return null;
    const map = loadMap();
    const name = map[String(num)];
    return (name && typeof name === 'string') ? name : null;
}

/**
 * Set the display name for a stop. Trims whitespace; an empty result
 * clears the name (reverting to the default "Stop N" label).
 */
export function setStopName(num, name) {
    if (num == null || num === 0) return;
    const trimmed = (name || '').trim();
    const map = loadMap();
    if (trimmed === '') {
        delete map[String(num)];
    } else {
        map[String(num)] = trimmed;
    }
    saveMap(map);
}

/**
 * Remove the custom name for a stop, reverting to the default "Stop N" label.
 */
export function clearStopName(num) {
    if (num == null || num === 0) return;
    const map = loadMap();
    delete map[String(num)];
    saveMap(map);
}

/**
 * Get the display name for a stop, falling back to the default label
 * ("Stop N" for normal stops, "Unassigned" for stop 0).
 */
export function getStopDisplayName(num) {
    if (num == null || num === 0) return 'Unassigned';
    return getStopName(num) || `Stop ${num}`;
}

/**
 * True if the stop has a user-set custom name (vs. just the default).
 */
export function hasCustomStopName(num) {
    return getStopName(num) !== null;
}

/**
 * Return the entire stop-name map. Used by Phase B sync (eventually).
 */
export function getAllStopNames() {
    return loadMap();
}
