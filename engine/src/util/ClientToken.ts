import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// EASCape: client integrity at login. Every release of the official client (the web client, which
// the app also runs) carries a token, built in from client-token.json next to this file
// (webclient/bundle.ts), and sends it in the login packet beside the RSA block. The server only
// lets in a login whose token is the current release's or the one before it, so players still
// on the last release aren't locked out while they update. Other clients, Lost City's included
// (same protocol), don't send one and are told the game has been updated.
//
// The token is in the client's code, so a determined botter can copy it: this stops bots that run
// on an unchanged Lost City client, and every release (webclient: npm run deploy, which runs
// rotate-token.ts first) makes them copy it again.
//
// client-token.json: { current, previous }, 1 to 2^31-1; previous 0 = none.

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'client-token.json');

let cached: { mtimeMs: number; tokens: number[] } | null = null;

function tokens(): number[] {
    try {
        const stat = fs.statSync(FILE);
        if (!cached || cached.mtimeMs !== stat.mtimeMs) {
            const json = JSON.parse(fs.readFileSync(FILE, 'utf8'));
            cached = { mtimeMs: stat.mtimeMs, tokens: [json.current, json.previous].filter(t => Number.isInteger(t) && t > 0) };
        }
        return cached.tokens;
    } catch {
        // no file: the check can't run, so it doesn't refuse anyone
        return [];
    }
}

export function isValidClientToken(token: number): boolean {
    const valid = tokens();
    return valid.length === 0 || valid.includes(token);
}

// the client's own random id (webclient DeviceId.ts): a UUID, or nothing
export function cleanDeviceId(id: string): string {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? id : '';
}
