// tool-badges.js — Tool badge registry
//
// Lets each in-app tool declare a "needs attention" count + severity level so
// it can be surfaced in two places at once:
//   1. The Resources nav link (aggregate total of all registered tools)
//   2. The featured tool card on the Resources page (per-tool count)
//
// Adding a new tool's badge is one line in app.js:
//   registerToolBadge('#some-tool', getSomeToolBadge);
//
// The provider function returns { count, level } where level is one of
// 'urgent' (red), 'warn' (amber), or 'none' (hidden).

const providers = new Map();

/**
 * Register a badge provider for a tool's hash route.
 * @param {string} hash - The tool's hash route (e.g., '#forward-manager')
 * @param {() => {count: number, level: 'urgent'|'warn'|'none'}} fn
 */
export function registerToolBadge(hash, fn) {
    providers.set(hash, fn);
}

/**
 * Get the badge state for one tool. Safe to call for unregistered tools —
 * returns a zero/none result so the caller doesn't have to null-check.
 */
export function getToolBadge(hash) {
    const fn = providers.get(hash);
    if (!fn) return { count: 0, level: 'none' };
    try {
        const result = fn();
        if (!result || typeof result.count !== 'number') return { count: 0, level: 'none' };
        return { count: result.count, level: result.level || 'none' };
    } catch (e) {
        console.error(`Tool badge provider for ${hash} threw:`, e);
        return { count: 0, level: 'none' };
    }
}

/**
 * Aggregate total + worst severity level across every registered tool.
 * Used for the Resources nav link badge so a single number summarises every
 * tool that needs attention. Severity escalates urgent > warn > none.
 */
export function getTotalBadgeSummary() {
    let count = 0;
    let level = 'none';
    providers.forEach((fn, hash) => {
        const b = getToolBadge(hash);
        count += b.count;
        if (b.level === 'urgent') level = 'urgent';
        else if (b.level === 'warn' && level !== 'urgent') level = 'warn';
    });
    return { count, level };
}

/**
 * Dispatch a global event so any visible badge consumers (nav + featured
 * cards) can refresh themselves. Tools call this after they mutate state
 * that affects their badge — or app.js calls it on routing transitions.
 */
export function notifyBadgesChanged() {
    window.dispatchEvent(new CustomEvent('mcore:badges-changed'));
}
