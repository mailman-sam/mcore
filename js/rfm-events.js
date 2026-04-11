// rfm-events.js — Route Forward Manager event log
//
// Phase A of the sync work (Items 9 + 10 reordered).
//
// Every change to a forward — create, edit, inactivate, reactivate, delete —
// is appended to a single event log in localStorage. The current state of
// rfmData is *derived* from the log by replaying every event in order.
//
// Why this exists:
//   1. History view per forward — every change is auditable
//   2. Recent activity — what just changed across the route
//   3. Foundation for Phase B sync — merging two event logs is mathematically
//      simpler and safer than merging two snapshots
//
// Storage layout:
//   mcore-rfm-events    — the event log (this module)
//   mcore-rfm-forwards  — a derived cache, rebuilt from events on every load
//   mcore-device-id     — random UUID generated once per device, attributed
//                         as the author of each event for Phase B sync

const EVENTS_KEY = 'mcore-rfm-events';
const CACHE_KEY = 'mcore-rfm-forwards';
const DEVICE_ID_KEY = 'mcore-device-id';

// Fields tracked in update events. Anything outside this list is ignored
// when computing diffs (e.g., id, internal flags).
const TRACKED_FIELDS = [
    'resident_name',
    'forward_type',
    'original_address',
    'forwarding_address',
    'ext_codes',
    'only_id',
    'start_date',
    'expiration_date',
    'cbu_stop',
    'notes'
];

// ---------------------------------------------------------------------------
// Device identity
// ---------------------------------------------------------------------------

/**
 * Get this device's stable ID. Generates one on first call and stores it
 * in localStorage so it persists across sessions but is unique per device.
 * Used as the `device_id` field on every event so Phase B sync can attribute
 * authorship across paired devices.
 */
export function getDeviceId() {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
        // Format: d-XXXXXXXX (8 hex chars). Short, readable, unique enough
        // for personal-scale use (collision probability is negligible for
        // a single carrier syncing 2-3 devices).
        const bytes = new Uint8Array(4);
        if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
            crypto.getRandomValues(bytes);
        } else {
            for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        id = 'd-' + Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
}

// ---------------------------------------------------------------------------
// Event ID generation
// ---------------------------------------------------------------------------

/**
 * Unique event ID — millisecond timestamp + 4 random hex chars. Sortable by
 * time, collision-resistant within a single device. Two devices generating
 * events at the exact same millisecond will have different random suffixes.
 */
function generateEventId() {
    const ts = Date.now().toString(36);
    const bytes = new Uint8Array(2);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < 2; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    const rand = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
    return `${ts}-${rand}`;
}

// ---------------------------------------------------------------------------
// Storage I/O
// ---------------------------------------------------------------------------

export function loadEvents() {
    try {
        const raw = localStorage.getItem(EVENTS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        console.error('Failed to load RFM event log:', e);
        return [];
    }
}

export function saveEvents(events) {
    try {
        localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
        return true;
    } catch (e) {
        console.error('Failed to save RFM event log:', e);
        return false;
    }
}

/**
 * Append a single event and persist immediately. Returns the appended event
 * (with id, timestamp, device_id filled in if not already set).
 */
export function appendEvent(event) {
    const events = loadEvents();
    const filled = {
        id: event.id || generateEventId(),
        timestamp: event.timestamp || new Date().toISOString(),
        device_id: event.device_id || getDeviceId(),
        ...event
    };
    events.push(filled);
    saveEvents(events);
    return filled;
}

// ---------------------------------------------------------------------------
// Event factories — typed constructors so call sites stay short and the
// shape of each event is consistent.
// ---------------------------------------------------------------------------

export function eventCreate(forward) {
    // Strip cache-only fields; we want the canonical create payload.
    const fields = {};
    for (const f of TRACKED_FIELDS) {
        if (forward[f] !== undefined) fields[f] = forward[f];
    }
    // Preserve initial active state too
    fields.is_active = forward.is_active !== false;
    return {
        forward_id: forward.id,
        action: 'create',
        fields
    };
}

export function eventUpdate(forwardId, fieldDiff) {
    return {
        forward_id: forwardId,
        action: 'update',
        fields: fieldDiff
    };
}

export function eventInactivate(forwardId, reason, inactivatedDate) {
    return {
        forward_id: forwardId,
        action: 'inactivate',
        fields: {
            reason: reason || 'manual',
            inactivated_date: inactivatedDate || new Date().toISOString().slice(0, 10)
        }
    };
}

export function eventReactivate(forwardId) {
    return {
        forward_id: forwardId,
        action: 'reactivate',
        fields: {}
    };
}

export function eventDelete(forwardId) {
    return {
        forward_id: forwardId,
        action: 'delete',
        fields: {}
    };
}

// ---------------------------------------------------------------------------
// Field diff computation
// ---------------------------------------------------------------------------

/**
 * Compare two forward records and return an object describing only the
 * tracked fields that changed: { fieldName: { from: oldVal, to: newVal } }.
 * Returns an empty object if nothing in TRACKED_FIELDS changed.
 *
 * Used by saveForward in forward-manager.js to decide whether to write an
 * 'update' event (skip if nothing changed).
 */
export function computeFieldDiff(oldForward, newForward) {
    const diff = {};
    for (const field of TRACKED_FIELDS) {
        const oldVal = oldForward ? oldForward[field] : undefined;
        const newVal = newForward[field];
        // Use JSON.stringify for deep equality on arrays (ext_codes) and primitives
        if (JSON.stringify(oldVal ?? null) !== JSON.stringify(newVal ?? null)) {
            diff[field] = {
                from: oldVal ?? null,
                to: newVal ?? null
            };
        }
    }
    return diff;
}

// ---------------------------------------------------------------------------
// State replay — derive rfmData from the event log
// ---------------------------------------------------------------------------

/**
 * Replay every event in chronological order to produce the current state.
 * The result is an array of forward objects ready to assign to rfmData.
 *
 * Replay rules:
 *   create     → add a new forward to the state
 *   update     → apply field diffs to an existing forward
 *   inactivate → set is_active=false, stamp reason + date
 *   reactivate → set is_active=true, clear reason + date
 *   delete     → remove the forward entirely
 *
 * Events for unknown forwards (e.g., update before create due to a sync
 * race) are skipped silently — they'll resolve when the missing create
 * event arrives via Phase B sync.
 */
export function buildStateFromEvents(events) {
    const state = new Map();

    for (const event of events) {
        const fid = event.forward_id;
        switch (event.action) {
            case 'create': {
                state.set(fid, {
                    id: fid,
                    is_active: true,
                    ...event.fields
                });
                break;
            }
            case 'update': {
                const f = state.get(fid);
                if (!f) break;
                for (const [field, change] of Object.entries(event.fields)) {
                    f[field] = change.to;
                }
                break;
            }
            case 'inactivate': {
                const f = state.get(fid);
                if (!f) break;
                f.is_active = false;
                f.inactive_reason = event.fields.reason || 'manual';
                f.inactivated_date = event.fields.inactivated_date || event.timestamp.slice(0, 10);
                break;
            }
            case 'reactivate': {
                const f = state.get(fid);
                if (!f) break;
                f.is_active = true;
                f.inactive_reason = null;
                f.inactivated_date = null;
                break;
            }
            case 'delete': {
                state.delete(fid);
                break;
            }
        }
    }

    return Array.from(state.values());
}

// ---------------------------------------------------------------------------
// Cache helpers — keep mcore-rfm-forwards in sync with the event log so the
// existing readers (badge provider, privacy audit, etc.) keep working.
// ---------------------------------------------------------------------------

export function rebuildCache() {
    const events = loadEvents();
    const state = buildStateFromEvents(events);
    try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    } catch (e) {
        console.error('Failed to save RFM cache:', e);
    }
    return state;
}

// ---------------------------------------------------------------------------
// One-shot migration from pre-event-log snapshot
// ---------------------------------------------------------------------------

/**
 * If an event log already exists, do nothing. Otherwise, read the existing
 * snapshot at mcore-rfm-forwards and convert each forward into a single
 * 'create' event. Idempotent — safe to call on every page load.
 *
 * Returns the number of events created (0 if no migration was needed).
 */
export function migrateFromSnapshotIfNeeded() {
    // Already migrated?
    if (localStorage.getItem(EVENTS_KEY) !== null) return 0;

    // Anything to migrate?
    const snapshotRaw = localStorage.getItem(CACHE_KEY);
    if (!snapshotRaw) {
        // No prior data — initialize with an empty event log
        saveEvents([]);
        return 0;
    }

    let forwards;
    try {
        forwards = JSON.parse(snapshotRaw);
    } catch (e) {
        console.error('RFM snapshot is malformed; cannot migrate:', e);
        saveEvents([]);
        return 0;
    }

    if (!Array.isArray(forwards) || forwards.length === 0) {
        saveEvents([]);
        return 0;
    }

    const deviceId = getDeviceId();
    const migrationTs = new Date().toISOString();
    const events = [];

    // Convert a YYYY-MM-DD date string to a noon-UTC ISO timestamp.
    // Used to give grandfathered events a best-effort historical date
    // instead of stamping every pre-history record with "now".
    const dateToTimestamp = (dateStr) => {
        if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
        return new Date(dateStr + 'T12:00:00Z').toISOString();
    };

    for (const f of forwards) {
        // First, the create event with the basic fields
        const createFields = {};
        for (const field of TRACKED_FIELDS) {
            if (f[field] !== undefined) createFields[field] = f[field];
        }
        createFields.is_active = true; // assume active at create time

        // Best-effort timestamp: prefer start_date so the chronological
        // ordering of grandfathered records roughly matches reality.
        // Fall back to "now" only if no date is available.
        const createTs = dateToTimestamp(f.start_date) || migrationTs;

        events.push({
            id: generateEventId(),
            forward_id: f.id,
            action: 'create',
            fields: createFields,
            device_id: deviceId,
            timestamp: createTs,
            grandfathered: true,  // honest tag — pre-history record
            migrated: true        // legacy tag, kept for backward compatibility
        });

        // If the forward is currently inactive, follow up with an
        // inactivate event so the replayed state matches the snapshot.
        if (f.is_active === false) {
            const inactiveTs = dateToTimestamp(f.inactivated_date) || migrationTs;
            events.push({
                id: generateEventId(),
                forward_id: f.id,
                action: 'inactivate',
                fields: {
                    reason: f.inactive_reason || 'unknown',
                    inactivated_date: f.inactivated_date || migrationTs.slice(0, 10)
                },
                device_id: deviceId,
                timestamp: inactiveTs,
                grandfathered: true,
                migrated: true
            });
        }
    }

    saveEvents(events);
    return events.length;
}

// ---------------------------------------------------------------------------
// History queries
// ---------------------------------------------------------------------------

/**
 * Return all events for a specific forward, sorted oldest-first. Used by
 * the History panel inside the edit form.
 */
export function getEventsForForward(forwardId) {
    const events = loadEvents();
    return events
        .filter(e => e.forward_id === forwardId)
        .sort((a, b) => (a.timestamp < b.timestamp ? -1 : 1));
}

// ---------------------------------------------------------------------------
// Display helpers — used by forward-manager.js to render history rows
// ---------------------------------------------------------------------------

/**
 * Convert a tracked field name (snake_case) into a human label.
 */
export function fieldLabel(field) {
    const labels = {
        resident_name: 'Name',
        forward_type: 'Type',
        original_address: 'Original address',
        forwarding_address: 'Forwarding address',
        ext_codes: 'Ext codes',
        only_id: 'Only ID',
        start_date: 'Start date',
        expiration_date: 'Expiration date',
        cbu_stop: 'CBU stop',
        notes: 'Notes'
    };
    return labels[field] || field.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
}

/**
 * Format a value for display in a history diff. Arrays become space-joined
 * strings, null/undefined become "(empty)", everything else is stringified.
 */
export function formatFieldValue(value) {
    if (value === null || value === undefined || value === '') return '(empty)';
    if (Array.isArray(value)) return value.length === 0 ? '(empty)' : value.join(' ');
    return String(value);
}

/**
 * Format an event timestamp as a friendly relative string ("2h ago",
 * "3d ago") for recent events, falling back to a date for older ones.
 */
export function formatRelative(timestamp) {
    const then = new Date(timestamp);
    if (isNaN(then.getTime())) return '';
    const now = new Date();
    const diffMs = now - then;
    if (diffMs < 0) return 'just now';
    const minutes = Math.floor(diffMs / 60000);
    const hours = Math.floor(diffMs / 3600000);
    const days = Math.floor(diffMs / 86400000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 14) return `${days}d ago`;
    return then.toISOString().slice(0, 10);
}
