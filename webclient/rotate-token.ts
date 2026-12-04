// EASCape: a new client release token (engine/src/util/ClientToken.ts). Run by `npm run deploy`
// before the build: the current token becomes the previous one, which the server still accepts so
// players on the last release aren't locked out, and a new random one becomes current.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const file = path.join(import.meta.dir, '..', 'engine', 'src', 'util', 'client-token.json');
const old = JSON.parse(fs.readFileSync(file, 'utf8'));

let next = 0;
while (next === 0 || next === old.current) {
    next = crypto.randomInt(1, 0x7fffffff);
}

fs.writeFileSync(file, JSON.stringify({ current: next, previous: old.current }, null, 4) + '\n');
console.log(`client token rotated (the previous release's still works until the next release)`);
