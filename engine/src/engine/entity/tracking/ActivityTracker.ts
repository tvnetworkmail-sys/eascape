// EASCape: a few counters per player for the staff panel's bot detection: how evenly they send
// in-game actions and which things they act on, and the XP they gain. Only numbers are bumped on
// the game tick; a sample goes to the logger once per player per 5 minutes (a few hundred bytes),
// and the analysis itself runs off the game thread on the hub (see src/botdetect.ts).

export type ActivitySample = {
    session_uuid: string;
    timestamp: number;
    coord: number;
    actions: number;
    gap_count: number;
    gap_sum: number;
    gap_sq_sum: number;
    pauses: number;
    hist: number[];
    targets: Record<string, number>;
    xp: Record<number, number>;
};

const SAMPLE_TICKS = 500; // 5 minutes
const HIST_SIZE = 16; // gaps of 1 to 15 ticks, then 16+
const MAX_GAP_TICKS = 100; // a minute without an action is a pause, not part of the rhythm
const MAX_TARGETS = 12;
const LARGE_XP = 30000; // 3,000 xp at once (quest, lamp): not part of a training rate

export default class ActivityTracker {
    private startTick: number = -1;
    private lastActionTick: number = -1;
    private actions: number = 0;
    private gapCount: number = 0;
    private gapSum: number = 0;
    private gapSqSum: number = 0;
    private pauses: number = 0;
    private hist: number[] = new Array(HIST_SIZE).fill(0);
    private targets: Map<string, number> = new Map();
    private gained: Map<number, number> = new Map();

    // several packets in one tick (a click sends both the move and the op) count as one action
    action(tick: number): void {
        if (tick === this.lastActionTick) {
            return;
        }

        if (this.lastActionTick !== -1) {
            const gap = tick - this.lastActionTick;
            if (gap > MAX_GAP_TICKS) {
                this.pauses++;
            } else {
                this.gapCount++;
                this.gapSum += gap;
                this.gapSqSum += gap * gap;
                this.hist[Math.min(gap, HIST_SIZE) - 1]++;
            }
        }

        this.lastActionTick = tick;
        this.actions++;
    }

    target(name: string | null): void {
        const key = name ?? 'unnamed';
        const count = this.targets.get(key);
        if (count !== undefined) {
            this.targets.set(key, count + 1);
        } else if (this.targets.size < MAX_TARGETS) {
            this.targets.set(key, 1);
        }
    }

    xp(stat: number, amount: number): void {
        if (amount < LARGE_XP) {
            this.gained.set(stat, (this.gained.get(stat) ?? 0) + amount);
        }
    }

    sampleIfDue(tick: number, session: string, timestamp: number, coord: number): ActivitySample | null {
        if (this.startTick === -1) {
            this.startTick = tick;
            return null;
        }
        return tick - this.startTick >= SAMPLE_TICKS ? this.sampleNow(tick, session, timestamp, coord) : null;
    }

    // nothing is sent for a stretch with no actions and no xp
    sampleNow(tick: number, session: string, timestamp: number, coord: number): ActivitySample | null {
        this.startTick = tick;
        if (this.actions === 0 && this.gained.size === 0) {
            return null;
        }

        const sample: ActivitySample = {
            session_uuid: session,
            timestamp,
            coord,
            actions: this.actions,
            gap_count: this.gapCount,
            gap_sum: this.gapSum,
            gap_sq_sum: this.gapSqSum,
            pauses: this.pauses,
            hist: this.hist,
            targets: Object.fromEntries(this.targets),
            xp: Object.fromEntries(this.gained)
        };

        this.actions = 0;
        this.gapCount = 0;
        this.gapSum = 0;
        this.gapSqSum = 0;
        this.pauses = 0;
        this.hist = new Array(HIST_SIZE).fill(0);
        this.targets = new Map();
        this.gained = new Map();
        return sample;
    }
}
