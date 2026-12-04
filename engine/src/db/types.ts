import type { ColumnType } from 'kysely';
export type Generated<T> = T extends ColumnType<infer S, infer I, infer U>
  ? ColumnType<S, I | undefined, U>
  : ColumnType<T, T | undefined, T>;
export type Timestamp = ColumnType<Date, Date | string, Date | string>;

export type account = {
    id: Generated<number>;
    username: string;
    password: string;
    registration_ip: string | null;
    registration_date: Generated<string>;
    muted_until: string | null;
    banned_until: string | null;
    staffmodlevel: Generated<number>;
    members: Generated<number>;
};
export type account_login = {
    account_id: number;
    profile: string;
    logged_in: Generated<number>;
    login_time: string | null;
    logged_out: Generated<number>;
    logout_time: string | null;
};
export type bot_activity_sample = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    coord: number;
    actions: number;
    gap_count: number;
    gap_sum: number;
    gap_sq_sum: number;
    pauses: number;
    hist: string;
    targets: string;
    xp: string;
};
export type bot_detect_state = {
    id: number;
    last_run: string | null;
    duration_ms: Generated<number>;
    accounts: Generated<number>;
    accounts_with_data: Generated<number>;
    samples: Generated<number>;
    baseline: string | null;
};
export type bot_input_sample = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    coord: number;
    ticks: number;
    actions: number;
    input_level: string;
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
export type bot_suspect = {
    account_id: number;
    score: number;
    level: string;
    signals: string;
    signal_keys: string;
    status: Generated<string>;
    status_note: string | null;
    status_by: number | null;
    status_at: string | null;
    cleared_score: number | null;
    cleared_keys: string | null;
    reflagged: Generated<number>;
    first_flagged: string;
    updated: string;
};
export type friendlist = {
    account_id: number;
    friend_account_id: number;
    profile: Generated<string>;
    created: Generated<string>;
};
export type hiscore = {
    account_id: number;
    profile: Generated<string>;
    type: number;
    level: number;
    value: number;
    date: Generated<string>;
};
export type hiscore_large = {
    account_id: number;
    profile: Generated<string>;
    type: number;
    level: number;
    value: number;
    date: Generated<string>;
};
export type ignorelist = {
    account_id: number;
    value: string;
    profile: Generated<string>;
    created: Generated<string>;
};
export type input_report = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    data: Buffer;
};
export type ipban = {
    ip: string;
};
export type device_ban = {
    device_id: string;
    reason: string | null;
    staff_id: number | null;
    created: Generated<string>;
};
export type private_chat = {
    id: Generated<number>;
    account_id: number;
    profile: string;
    timestamp: string;
    coord: number;
    to_account_id: number;
    message: string;
};
export type player_activity = {
    id: Generated<number>;
    account_id: number;
    event: string;
    created: Generated<string>;
};
export type public_chat = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    coord: number;
    message: string;
};
export type report = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    coord: number;
    offender: string;
    reason: number;
};
export type session = {
    uuid: string;
    account_id: number;
    profile: string;
    world: number;
    timestamp: string;
    uid: number;
    ip: string | null;
    device_id: string | null;
};
export type session_log = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    coord: number;
    event: string;
    event_type: Generated<number>;
};
export type session_wealth = {
    id: Generated<number>;
    session_uuid: string;
    timestamp: string;
    coord: number;
    event_type: Generated<number>;
    account_items: string;
    account_value: number;
    recipient_session: string | null;
    recipient_items: string | null;
    recipient_value: number | null;
};
export type DB = {
    account: account;
    account_login: account_login;
    bot_activity_sample: bot_activity_sample;
    bot_detect_state: bot_detect_state;
    bot_input_sample: bot_input_sample;
    bot_suspect: bot_suspect;
    device_ban: device_ban;
    friendlist: friendlist;
    hiscore: hiscore;
    hiscore_large: hiscore_large;
    ignorelist: ignorelist;
    input_report: input_report;
    ipban: ipban;
    player_activity: player_activity;
    private_chat: private_chat;
    public_chat: public_chat;
    report: report;
    session: session;
    session_log: session_log;
    session_wealth: session_wealth;
};
