import fs from 'fs';
import path from 'path';

import Environment from '#/util/Environment.js';

// EASCape: settings staff change in game, kept per world in
// data/players/<profile>/world_settings_<NODE_ID>.json so they survive restarts (ported from
// 2007scape's WorldSettings2007). Worlds sharing a profile (live worlds 1-3 all use main) each keep
// their own: ::christmas only changes the world it's typed on. A world with no file of its own yet
// reads the old shared world_settings.json once and copies it to its own.
// christmas: Christmas mode (staff ::christmas on|off, ClientCheatHandler), a non-authentic seasonal
// extra, off by default. Every client is told through the varp christmas_mode and draws falling snow
// and snowy ground (webclient Christmas.ts); scripts read it with map_christmas / ~christmas_active
// (the decorated trees, content/scripts/christmas).
interface Settings {
    christmas: boolean;
}

export default class WorldSettings {
    private static settings: Settings | null = null;

    private static get dir(): string {
        return path.join('data', 'players', Environment.NODE_PROFILE);
    }

    private static get file(): string {
        return path.join(this.dir, `world_settings_${Environment.NODE_ID}.json`);
    }

    // the shared file from before settings were per world
    private static get oldFile(): string {
        return path.join(this.dir, 'world_settings.json');
    }

    private static get(): Settings {
        if (!this.settings) {
            this.settings = { christmas: false };
            const file = fs.existsSync(this.file) ? this.file : this.oldFile;
            try {
                if (fs.existsSync(file)) {
                    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Settings>;
                    this.settings.christmas = raw.christmas === true;
                    // copied to this world's own file, so the old one is only read this once
                    if (file === this.oldFile) this.save();
                }
            } catch (err) {
                console.error(`${path.basename(file)}:`, err);
            }
        }
        return this.settings;
    }

    private static save(): void {
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            fs.writeFileSync(this.file, JSON.stringify(this.get(), null, 2));
        } catch (err) {
            console.error(`${path.basename(this.file)}:`, err);
        }
    }

    static get christmas(): boolean {
        return this.get().christmas;
    }

    static set christmas(on: boolean) {
        this.get().christmas = on;
        this.save();
    }
}
