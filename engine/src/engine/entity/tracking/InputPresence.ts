// EASCape: input presence and input quality for bot detection, for every player (not only the
// ones whose input is being recorded in full). Every 10 minutes, and at logout, one row goes to
// the logger (bot_input_sample) with:
// - how much input the client sent: mouse-move packets (and the points and pixels in them),
//   clicks, camera and focus packets, against the in-game actions in the same 10 minutes; a
//   client that acts without any mouse or near none (a headless or packet bot) is marked
//   input_level 'none' or 'low'
// - how good that input looks: clicks on one exact pixel, clicks with no mouse travel before them
//   or far from where the mouse was, the spread of the client's click timing, and how long the
//   player has been active without a 5-minute break
// Only numbers are bumped on the game tick; the scoring is left to the website.

const SAMPLE_TICKS = 1000; // 10 minutes
const BREAK_TICKS = 500; // 5 minutes without an action is a break (as BotWatch)
const JUMP_PIXELS = 20; // a click this far from the mouse's last tracked spot: the cursor never went there
const PAUSE_STEPS = 2047; // the client's time since the last click, in 50ms steps: this or more is a pause
const MAX_PIXELS = 512; // distinct click pixels kept per sample (more is plainly human)

// ours: thresholds for the input level of a stretch with actions in it
const MIN_ACTIONS = 20; // fewer actions than this in 10 minutes: too few to judge
const LOW_RATIO = 10; // more than 10 actions per click (and per mouse-move packet): near-no input

export type InputLevel = 'idle' | 'few' | 'normal' | 'low' | 'none';

export type InputSample = {
    session_uuid: string;
    timestamp: number;
    coord: number;
    ticks: number;
    actions: number;
    input_level: InputLevel;
    mouse_moves: number;
    mouse_points: number;
    mouse_travel: number;
    clicks: number;
    camera: number;
    focus: number;
    clicks_still: number;
    clicks_jump: number;
    top_pixel_clicks: number;
    distinct_pixels: number;
    click_gap_count: number;
    click_gap_sum: number;
    click_gap_sq_sum: number;
    active_ticks: number;
    breaks: number;
};

// what a click looked like, for BotWatch's rolling checks
export type ClickTravel = { still: boolean; jump: boolean };

export default class InputPresence {
    private startTick = -1;

    private lastActionTick = -1;
    private activeSince = -1;
    private actions = 0;
    private breaks = 0;

    private mouseMoves = 0;
    private mousePoints = 0;
    private mouseTravel = 0;
    private clicks = 0;
    private camera = 0;
    private focus = 0;

    private clicksStill = 0;
    private clicksJump = 0;
    private pixels: Map<number, number> = new Map();
    private gapCount = 0;
    private gapSum = 0;
    private gapSqSum = 0;

    // where the client last put the mouse (-1: not known yet), and travel since the last click
    private mouseX = -1;
    private mouseY = -1;
    private travelSinceClick = 0;
    private clickedBefore = false;

    // several packets in one tick (a click sends both the move and the op) count as one action
    action(tick: number): void {
        if (tick === this.lastActionTick) {
            return;
        }
        if (this.lastActionTick === -1 || tick - this.lastActionTick > BREAK_TICKS) {
            if (this.lastActionTick !== -1) {
                this.breaks++;
            }
            this.activeSince = tick;
        }
        this.lastActionTick = tick;
        this.actions++;
    }

    // EVENT_MOUSE_MOVE: the client's tracked points (webclient Client.ts gameLoop): 2 bytes for a
    // small move from the last point, 3 or 4 bytes for an absolute screen position
    mouseMove(data: Uint8Array): void {
        this.mouseMoves++;
        let pos = 0;
        while (pos < data.length) {
            const b = data[pos];
            let x: number;
            let y: number;
            if ((b & 0x80) === 0) {
                if (pos + 2 > data.length) break;
                const v = (data[pos] << 8) | data[pos + 1];
                pos += 2;
                const dx = ((v >> 6) & 0x3f) - 32;
                const dy = (v & 0x3f) - 32;
                if (this.mouseX === -1) {
                    continue; // a move from a spot we never saw
                }
                x = this.mouseX + dx;
                y = this.mouseY + dy;
            } else {
                let p: number;
                if ((b & 0xc0) === 0x80) {
                    if (pos + 3 > data.length) break;
                    p = ((data[pos] << 16) | (data[pos + 1] << 8) | data[pos + 2]) & 0x7ffff;
                    pos += 3;
                } else {
                    if (pos + 4 > data.length) break;
                    p = ((data[pos + 1] << 16) | (data[pos + 2] << 8) | data[pos + 3]) & 0x7ffff;
                    pos += 4;
                }
                if (p === 0x7ffff) {
                    // the mouse left the game window
                    this.mouseX = -1;
                    this.mouseY = -1;
                    this.mousePoints++;
                    continue;
                }
                x = p % 765;
                y = Math.floor(p / 765);
            }
            if (this.mouseX !== -1) {
                const d = Math.abs(x - this.mouseX) + Math.abs(y - this.mouseY);
                this.mouseTravel += d;
                this.travelSinceClick += d;
            }
            this.mouseX = x;
            this.mouseY = y;
            this.mousePoints++;
        }
    }

    // EVENT_MOUSE_CLICK: (time since the last click in 50ms steps << 20) + (button << 19) + pixel
    click(info: number): ClickTravel {
        const delta = info >>> 20;
        const p = info & 0x7ffff;
        const x = p % 765;
        const y = Math.floor(p / 765);
        this.clicks++;

        const still = this.clickedBefore && this.travelSinceClick === 0;
        const jump = this.mouseX !== -1 && Math.max(Math.abs(x - this.mouseX), Math.abs(y - this.mouseY)) > JUMP_PIXELS;
        if (still) this.clicksStill++;
        if (jump) this.clicksJump++;

        const n = this.pixels.get(p);
        if (n !== undefined) {
            this.pixels.set(p, n + 1);
        } else if (this.pixels.size < MAX_PIXELS) {
            this.pixels.set(p, 1);
        }

        if (this.clickedBefore && delta > 0 && delta < PAUSE_STEPS) {
            this.gapCount++;
            this.gapSum += delta;
            this.gapSqSum += delta * delta;
        }

        this.clickedBefore = true;
        this.travelSinceClick = 0;
        return { still, jump };
    }

    cameraMove(): void {
        this.camera++;
    }

    focusChange(): void {
        this.focus++;
    }

    sampleIfDue(tick: number, session: string, timestamp: number, coord: number): InputSample | null {
        if (this.startTick === -1) {
            this.startTick = tick;
            return null;
        }
        return tick - this.startTick >= SAMPLE_TICKS ? this.sampleNow(tick, session, timestamp, coord) : null;
    }

    // nothing is sent for a stretch with no actions and no input at all
    sampleNow(tick: number, session: string, timestamp: number, coord: number): InputSample | null {
        const ticks = this.startTick === -1 ? 0 : tick - this.startTick;
        this.startTick = tick;
        if (this.actions === 0 && this.mouseMoves === 0 && this.clicks === 0 && this.camera === 0 && this.focus === 0) {
            return null;
        }

        let top = 0;
        for (const n of this.pixels.values()) {
            if (n > top) top = n;
        }

        const sample: InputSample = {
            session_uuid: session,
            timestamp,
            coord,
            ticks,
            actions: this.actions,
            input_level: this.level(),
            mouse_moves: this.mouseMoves,
            mouse_points: this.mousePoints,
            mouse_travel: this.mouseTravel,
            clicks: this.clicks,
            camera: this.camera,
            focus: this.focus,
            clicks_still: this.clicksStill,
            clicks_jump: this.clicksJump,
            top_pixel_clicks: top,
            distinct_pixels: this.pixels.size,
            click_gap_count: this.gapCount,
            click_gap_sum: this.gapSum,
            click_gap_sq_sum: this.gapSqSum,
            active_ticks: this.activeSince !== -1 && this.lastActionTick !== -1 && tick - this.lastActionTick <= BREAK_TICKS ? tick - this.activeSince : 0,
            breaks: this.breaks
        };

        this.actions = 0;
        this.breaks = 0;
        this.mouseMoves = 0;
        this.mousePoints = 0;
        this.mouseTravel = 0;
        this.clicks = 0;
        this.camera = 0;
        this.focus = 0;
        this.clicksStill = 0;
        this.clicksJump = 0;
        this.pixels = new Map();
        this.gapCount = 0;
        this.gapSum = 0;
        this.gapSqSum = 0;
        return sample;
    }

    // 'none': actions with no mouse input at all; 'low': near none (ours: more than 10 actions per
    // click and per mouse-move packet); 'few': too few actions to judge; 'idle': no actions
    private level(): InputLevel {
        if (this.actions === 0) return 'idle';
        if (this.actions < MIN_ACTIONS) return 'few';
        if (this.clicks === 0 && this.mouseMoves === 0) return 'none';
        if (this.clicks * LOW_RATIO < this.actions && this.mouseMoves * LOW_RATIO < this.actions) return 'low';
        return 'normal';
    }
}
