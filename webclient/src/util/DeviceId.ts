// EASCape: a random id for this device, sent at login so staff can link and ban devices
// (engine util/DeviceId.ts; banned devices: device_ban). The app keeps it in a file and hands it to the page
// (app/src/preload/game.js, window.__eascapeDeviceId); a browser keeps it in localStorage. It
// carries nothing about the player or the computer.

const STORAGE_KEY = 'eascape_device_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let cached: string | null = null;

function randomId(): string {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
    } catch {
        // fall through
    }
    // older browsers: version-4 UUID from Math.random
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
}

export function getDeviceId(): string {
    if (cached !== null) {
        return cached;
    }

    const fromApp = (globalThis as { __eascapeDeviceId?: unknown }).__eascapeDeviceId;
    if (typeof fromApp === 'string' && UUID.test(fromApp)) {
        cached = fromApp;
        return cached;
    }

    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored && UUID.test(stored)) {
            cached = stored;
            return cached;
        }
        const id = randomId();
        localStorage.setItem(STORAGE_KEY, id);
        cached = id;
    } catch {
        // storage blocked (private window): an id for this page only
        cached = randomId();
    }
    return cached;
}
