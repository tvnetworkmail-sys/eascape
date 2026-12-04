'use strict';
// LostLite main process. Mirrors RuneLite's ClientUI: a frameless window with our own
// title bar, the game on the left, and on the right a tab strip that opens 242px-wide
// plugin panels. Two views share the window:
//   chromeView - fills the window and draws the title bar, tab strip and panels
//   gameView   - sits on top of chromeView in the game area and runs Lost City's client
const { app, BaseWindow, WebContentsView, session, ipcMain, shell, dialog, screen, Notification, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { ConfigManager } = require('./config');
const { Logger } = require('./logger');
const { PluginManager } = require('./plugins');
const clientLoader = require('./clientLoader');
const worlds = require('./worlds');
const updater = require('./updater');
const { Secrets } = require('./secrets');

const TITLE_H = 28;
const TAB_W = 36; // the sidebar icon strip (wider than RuneLite's so the icons are easy to hit)
const PANEL_W = 242; // RuneLite: PluginPanel.PANEL_WIDTH (225) + SCROLLBAR_WIDTH (17)
const GAME_W = 765;
const GAME_H = 503;

let win;
let chromeView;
let gameView;
let config;
let log;
let plugins;
let secrets;
let closing = false;

const state = {
  world: null,
  playerCounts: {},
  pings: {},
  client: null,
  hooked: false,
  loggedIn: false,
  stats: null,
  player: null,
  items: null,
  bank: null, // ours: { key, at, items } your bank when you last opened it (the Market panel)
  entities: null,
  activePanel: null,
  update: null,
};

// ------------------------------------------------------------------ helpers

function emit(type, data) {
  if (chromeView && !chromeView.webContents.isDestroyed()) chromeView.webContents.send('event', { type, data });
}

// The game runs in an iframe inside Lost City's page, so messages go to every frame.
function sendGame(channel, data) {
  if (!gameView || gameView.webContents.isDestroyed()) return;
  for (const frame of gameView.webContents.mainFrame.framesInSubtree) {
    try {
      frame.send(channel, data);
    } catch { /* frame navigating away */ }
  }
}

function core(key) {
  return plugins.value('lostlite', key);
}

function sideWidth() {
  return TAB_W + (state.activePanel ? PANEL_W : 0);
}

function layout() {
  if (!win) return;
  const { width, height } = win.getContentBounds();
  chromeView.setBounds({ x: 0, y: 0, width, height });
  gameView.setBounds({ x: 0, y: TITLE_H, width: Math.max(1, width - sideWidth()), height: Math.max(1, height - TITLE_H) });
}

function minContent() {
  return { width: GAME_W + sideWidth(), height: GAME_H + TITLE_H };
}

function updateMinSize() {
  const m = minContent();
  const b = win.getBounds();
  const c = win.getContentBounds();
  win.setMinimumSize(m.width + (b.width - c.width), m.height + (b.height - c.height));
}

function setTitle() {
  const t = `2006RS${state.world ? ` - World ${state.world}` : ''}`;
  win.setTitle(t);
  emit('patch', { title: t });
}

/** Matches an input event against a hotkey string like "Ctrl+Shift+F11". */
function matchesHotkey(input, hotkey) {
  if (!hotkey || input.type !== 'keyDown') return false;
  const parts = hotkey.split('+');
  const key = parts.pop();
  const mods = new Set(parts);
  return input.key.toLowerCase() === key.toLowerCase()
    && input.control === mods.has('Ctrl')
    && input.shift === mods.has('Shift')
    && input.alt === mods.has('Alt')
    && input.meta === mods.has('Meta');
}

// ------------------------------------------------------------------ sidebar

function setActivePanel(id) {
  const was = !!state.activePanel;
  state.activePanel = id || null;
  config.set('lostlite', 'activePanel', state.activePanel || '');
  const now = !!state.activePanel;
  if (was !== now && !win.isMaximized() && !win.isFullScreen()) {
    const b = win.getBounds();
    const delta = now ? PANEL_W : -PANEL_W;
    // Grow to the right if there is room, otherwise to the left (like RuneLite).
    const area = screen.getDisplayMatching(b).workArea;
    let x = b.x;
    if (now && b.x + b.width + delta > area.x + area.width) x = Math.max(area.x, b.x - delta);
    updateMinSize();
    win.setBounds({ x, y: b.y, width: b.width + delta, height: b.height });
  }
  updateMinSize();
  layout();
  emit('patch', { activePanel: state.activePanel });
}

function toggleSidebar() {
  if (state.activePanel) {
    state.lastPanel = state.activePanel;
    setActivePanel(null);
  } else {
    setActivePanel(state.lastPanel || 'config');
  }
}

// ------------------------------------------------------------------ worlds

function loadWorld(id) {
  const w = worlds.WORLDS.find((x) => x.id === id) || worlds.WORLDS[0];
  state.world = w.id;
  state.hooked = false;
  state.loggedIn = false;
  state.client = null;
  state.stats = null;
  state.player = null;
  state.items = null;
  state.entities = null;
  config.set('lostlite', 'world', w.id);
  log.info(`Opening world ${w.id} (${w.region})`);
  setTitle();
  emit('patch', { world: w.id, hooked: false, loggedIn: false, client: null, stats: null, player: null, items: null });
  // LOSTLITE_GAME_URL lets developers point the game view at a test page.
  gameView.webContents.loadURL(process.env.LOSTLITE_GAME_URL || worlds.playUrl(w.id, 'high'));
}

async function refreshWorldInfo() {
  const gameSession = gameView.webContents.session;
  const counts = await worlds.fetchPlayerCounts((u) => gameSession.fetch(u));
  state.playerCounts = counts;
  const pings = {};
  await Promise.all(worlds.WORLDS.map(async (w) => { pings[w.id] = await worlds.ping(w.id); }));
  state.pings = pings;
  emit('patch', { playerCounts: counts, pings });
}

async function confirmLeaveGame(message) {
  if (!state.loggedIn) return true;
  const r = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Yes', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: '2006RS',
    message,
    detail: 'You are logged in. Log out in game first to avoid leaving your character standing in the world.',
  });
  return r.response === 0;
}

// ------------------------------------------------------------------ window

function createWindow() {
  const gameSession = session.fromPartition('persist:eascape-game');
  // EASCape: the server gives the app's extras only to a connection that says it's the app
  gameSession.setUserAgent(`${gameSession.getUserAgent()} EASCapeApp/${app.getVersion()}`);
  clientLoader.install(gameSession, (status) => {
    state.client = status;
    if (status.type === 'client-patched') {
      const f = status.features || {};
      log.info(`Client from ${status.host} hooked at ${status.readMethod}(); fields: ${Object.keys(status.fields).join(', ') || 'none'}; zoom: ${f.zoom ? 'yes' : 'no'}; draw distance: ${f.drawDistance || 'original'}; mouse camera: ${f.rotate ? 'yes' : 'no'}; menu: ${f.menu ? 'yes' : 'no'}`);
      for (const w of status.warnings || []) log.warn(w);
    } else {
      log.error(`Client from ${status.host} NOT hooked: ${status.error}`);
    }
    emit('patch', { client: status });
  }, () => ({
    drawDistance: plugins.isEnabled('camera') ? plugins.value('camera', 'drawDistance') : 25,
  }));

  // always opens on Info, so players see when an update is ready
  state.activePanel = 'info';
  let saved = core('rememberWindow') ? config.get('lostlite', 'windowBounds', null) : null;
  // Ignore a saved position that is no longer on any screen (monitor unplugged etc.).
  if (saved) {
    const area = screen.getDisplayMatching(saved).workArea;
    const visible = saved.x < area.x + area.width - 50 && saved.x + saved.width > area.x + 50
      && saved.y >= area.y - 10 && saved.y < area.y + area.height - 50;
    if (!visible) saved = { ...saved, x: undefined, y: undefined };
    saved.width = Math.min(saved.width, area.width);
    saved.height = Math.min(saved.height, area.height);
  }
  const min = minContent();

  win = new BaseWindow({
    width: saved ? saved.width : min.width,
    height: saved ? saved.height : min.height,
    x: saved ? saved.x : undefined,
    y: saved ? saved.y : undefined,
    useContentSize: !saved,
    frame: false,
    show: false,
    backgroundColor: '#1e1e1e',
    title: '2006RS',
    icon: path.join(__dirname, '..', 'ui', 'assets', 'icons', 'logo_256.png'),
  });
  if (saved && saved.maximized) win.maximize();
  win.setAlwaysOnTop(!!core('alwaysOnTop'));

  chromeView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'chrome.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  gameView = new WebContentsView({
    webPreferences: {
      session: gameSession,
      preload: path.join(__dirname, '..', 'preload', 'game.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // the preload loads plugin modules from the app
      nodeIntegrationInSubFrames: true, // run the preload in the game's iframe too
      backgroundThrottling: false,
    },
  });
  gameView.setBackgroundColor('#000000');
  win.contentView.addChildView(chromeView);
  win.contentView.addChildView(gameView);
  updateMinSize();
  layout();

  win.on('resize', () => {
    layout();
    rememberBounds();
  });
  win.on('move', rememberBounds);
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
    win.on(ev, () => {
      layout();
      rememberBounds();
      emit('patch', { maximized: win.isMaximized() });
    });
  }
  win.on('focus', () => {
    win.flashFrame(false);
    emit('patch', { focused: true });
  });
  win.on('blur', () => emit('patch', { focused: false }));
  win.on('close', async (e) => {
    if (closing || !core('confirmClose') || !state.loggedIn) return;
    e.preventDefault();
    if (await confirmLeaveGame('Are you sure you want to close 2006RS?')) {
      closing = true;
      win.close();
    }
  });
  win.on('closed', () => app.quit());

  // Sidebar hotkey works whichever view has focus.
  for (const wc of [chromeView.webContents, gameView.webContents]) {
    wc.on('before-input-event', (e, input) => {
      if (matchesHotkey(input, core('sidebarToggleKey'))) {
        e.preventDefault();
        toggleSidebar();
      }
    });
  }

  // Links that try to open new windows (hiscores, forums) go to the system browser.
  const external = ({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  };
  gameView.webContents.setWindowOpenHandler(external);
  chromeView.webContents.setWindowOpenHandler(external);
  chromeView.webContents.on('will-navigate', (e) => e.preventDefault());

  const gwc = gameView.webContents;
  // EASCape: the game has the keyboard from the start, so you can type without clicking it
  gwc.on('did-finish-load', () => gwc.focus());
  gwc.on('did-navigate', (_e, url) => log.info(`Game page: ${url}`));
  gwc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    log.error(`Failed to load ${url}: ${desc} (${code})`);
    // EASCape: the server may still be starting (start.bat opens the app straight away), so
    // show a waiting page and try again every few seconds
    if (!isMain || code === -3) return;
    const html = '<body style="margin:0;background:#000;color:#ff981f;font:16px Arial;display:flex;align-items:center;justify-content:center;height:100vh">'
      + 'Connecting to 2006RS ...</body>';
    gwc.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).catch(() => {});
    setTimeout(() => { if (gameView) loadWorld(state.world || 1); }, 3000);
  });
  gwc.on('render-process-gone', (_e, d) => log.error(`Game page crashed: ${d.reason}`));
  gwc.on('console-message', (...args) => {
    const ev = args[0];
    const level = typeof args[1] === 'number' ? args[1] : ev.level;
    const message = typeof args[2] === 'string' ? args[2] : ev.message;
    if (level === 3 || level === 'error') log.warn(`Game console: ${message}`);
  });

  chromeView.webContents.loadFile(path.join(__dirname, '..', 'ui', 'index.html'));
  chromeView.webContents.once('did-finish-load', () => win.show());
  loadWorld(1);
  setTitle();

  refreshWorldInfo();
  setInterval(refreshWorldInfo, 60 * 1000);
}

function rememberBounds() {
  if (!core('rememberWindow') || !win) return;
  const maximized = win.isMaximized();
  const b = maximized ? (config.get('lostlite', 'windowBounds', null) || win.getNormalBounds()) : win.getBounds();
  config.set('lostlite', 'windowBounds', { x: b.x, y: b.y, width: b.width, height: b.height, maximized });
}

// ------------------------------------------------------------------ IPC: game page

ipcMain.on('game-event', (e, ev) => {
  if (!gameView || e.sender !== gameView.webContents) return;
  switch (ev.type) {
    case 'hooked':
      state.hooked = true;
      log.info('Live client captured - EASCape is connected to the game');
      emit('patch', { hooked: true });
      break;
    case 'login-state':
      state.loggedIn = !!ev.data;
      log.info(state.loggedIn ? 'Logged in' : 'Logged out');
      if (!state.loggedIn) {
        state.stats = null;
        state.player = null;
        state.items = null;
        state.entities = null;
      }
      emit('patch', { loggedIn: state.loggedIn, stats: state.stats, player: state.player, items: state.items, entities: state.entities });
      break;
    case 'stats':
      state.stats = ev.data;
      emit('patch', { stats: state.stats });
      break;
    case 'player':
      state.player = ev.data;
      emit('patch', { player: state.player });
      bankFor(state.player && state.player.name);
      break;
    case 'bank-items':
      // ours: what's in your bank when you last had it open, for the Market panel's "Your items"
      bankSet(ev.data);
      break;
    case 'items':
      state.items = ev.data;
      emit('patch', { items: state.items });
      break;
    case 'entities':
      state.entities = ev.data;
      emit('patch', { entities: state.entities });
      break;
    case 'runtime-ready':
      for (const w of (ev.data && ev.data.warnings) || []) log.warn(w);
      // ours: the client reports what it has here (it's built in, so the loader's own status has no
      // features); the Info panel reads them from state.client
      if (ev.data && ev.data.features && state.client) {
        state.client = { ...state.client, features: ev.data.features, fields: ev.data.fields || state.client.fields };
        emit('patch', { client: state.client });
      }
      break;
    case 'runtime-error':
      log.warn(`Runtime error: ${ev.data}`);
      break;
    case 'chat':
      state.chat = [...(state.chat || []), ev.data].slice(-30);
      emit('patch', { chat: state.chat });
      break;
    case 'plugin-state':
      if (ev.data && typeof ev.data.id === 'string' && plugins.get(ev.data.id)) {
        state.pluginState = { ...(state.pluginState || {}), [ev.data.id]: ev.data.state };
        emit('patch', { pluginState: state.pluginState });
      }
      break;
    case 'open-panel':
      // a plugin opening its own panel (the HiScore plugin's Lookup)
      if (typeof ev.data === 'string' && plugins.get(ev.data) && plugins.isEnabled(ev.data) && state.activePanel !== ev.data) setActivePanel(ev.data);
      break;
    case 'log':
      log.info(String(ev.data));
      break;
    default:
  }
});

// ours: your bank as it was when you last opened it, per account, remembered in a file (the game
// only sends the bank while it's open), for the Market panel's "Your items"
const BANK_FILE = () => path.join(app.getPath('userData'), 'market-banks.json');
let banks = null;
let bankTimer = null;
function banksLoad() {
  if (banks) return banks;
  try { banks = JSON.parse(fs.readFileSync(BANK_FILE(), 'utf8')) || {}; } catch { banks = {}; }
  return banks;
}
function bankFor(name) {
  const key = typeof name === 'string' ? name.toLowerCase() : '';
  if (!key || (state.bank && state.bank.key === key)) return;
  const saved = banksLoad()[key];
  state.bank = { key, at: saved ? saved.at : 0, items: saved ? saved.items : null };
  emit('patch', { bank: state.bank });
}
function bankSet(items) {
  const key = state.player && typeof state.player.name === 'string' ? state.player.name.toLowerCase() : '';
  if (!key || !Array.isArray(items)) return;
  const clean = items.filter((i) => i && Number.isInteger(i.id)).slice(0, 1000).map((i) => ({ id: i.id, quantity: i.quantity | 0, name: String(i.name || '') }));
  state.bank = { key, at: Date.now(), items: clean };
  emit('patch', { bank: state.bank });
  banksLoad()[key] = { at: state.bank.at, items: clean };
  clearTimeout(bankTimer);
  bankTimer = setTimeout(() => {
    try { fs.writeFileSync(BANK_FILE(), JSON.stringify(banks)); } catch { /* next time */ }
  }, 3000);
}

// EASCape: a random id for this install, sent by the client at login so staff can link and ban
// devices; it says nothing about the player or the computer (webclient/src/util/DeviceId.ts)
let deviceIdCache = null;
ipcMain.on('device-id', (e) => {
  if (!deviceIdCache) {
    const file = path.join(app.getPath('userData'), 'device-id');
    try {
      const v = fs.readFileSync(file, 'utf8').trim();
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) deviceIdCache = v;
    } catch (err) { /* none yet */ }
    if (!deviceIdCache) {
      deviceIdCache = require('crypto').randomUUID();
      try { fs.writeFileSync(file, deviceIdCache); } catch (err) { /* this run only */ }
    }
  }
  e.returnValue = deviceIdCache;
});

ipcMain.handle('game-init', () => ({
  plugins: plugins.list().filter((d) => d.game).map((d) => ({ id: d.id, game: d.game, group: d.config.group })),
  descriptors: plugins.snapshot(),
  values: config.all(),
}));

// Remembered password: only the game page's login plugin asks for it, only when
// "Remember password" is ticked.
ipcMain.handle('login-pass-get', (e) => {
  if (!gameView || e.sender !== gameView.webContents) return '';
  if (!plugins.isEnabled('loginscreen') || !plugins.value('loginscreen', 'rememberPassword')) return '';
  return secrets.getPassword();
});

ipcMain.handle('login-pass-set', (e, pass) => {
  if (!gameView || e.sender !== gameView.webContents) return false;
  if (!pass || !plugins.value('loginscreen', 'rememberPassword')) return secrets.clear();
  return secrets.setPassword(pass);
});

// Desktop notifications (3.4), like RuneLite's Notifier: only while the window isn't in
// front unless you ask, with the system sound and a flashing taskbar button.
function notify(title, body, opts) {
  const always = !!(opts && opts.always); // (the Logout Notifier: always ding, whatever the settings)
  if (!core('notifications') && !always) return false;
  const focused = win && win.isFocused() && !win.isMinimized();
  if (always && ((focused && !core('notifyWhenFocused')) || !core('notifications'))) {
    shell.beep(); // the Windows ding, with no desktop notification over the game
    if (!core('notifications')) return true;
  }
  if (focused && !core('notifyWhenFocused')) {
    log.info(`Notification not shown (EASCape is in front; see Notify when focused): ${body || title}`);
    return false;
  }
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title: String(title || '2006RS').slice(0, 80), body: String(body || '').slice(0, 300), silent: !(core('notificationSound') || (opts && opts.sound)) }); // (a few, like the last idle logout warning, always ding)
      n.on('click', () => {
        if (win) {
          if (win.isMinimized()) win.restore();
          win.focus();
        }
      });
      n.show();
    }
    if (core('flashTaskbar') && win && !focused) win.flashFrame(true);
    log.info(`Notification: ${title}${body ? ` - ${body}` : ''}`);
    return true;
  } catch (e) {
    log.warn(`Notification failed: ${e.message}`);
    return false;
  }
}

// Windows only shows a desktop notification from an app it knows: one with a Start menu
// shortcut carrying the app's id (an installed app gets this from its installer; run straight
// from the folder, the app makes its own: its name in the Start menu, which runs start.bat). Without it Windows drops the notifications without a word.
const PKG = require('../../package.json');
// The installer's package.json has no "build" section (electron-builder leaves it out), so the
// installed app fell back to 'eascape.client', the local copy's id: Windows then showed it as the
// local copy's EASCape shortcut, with that shortcut's icon (15 Nov 2026). Installed, the id is the
// one electron-builder gave its shortcuts: com.<name>.client is 2006RS's appId (com.2006rs.client).
const APP_ID = (PKG.build && PKG.build.appId) || (PKG.name && PKG.name !== 'eascape' ? `com.${PKG.name}.client` : 'eascape.client');
const APP_NAME = PKG.productName || 'EASCape';
function windowsNotifications() {
  if (process.platform !== 'win32') return;
  try {
    app.setAppUserModelId(APP_ID);
    const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${APP_NAME}.lnk`);
    if (app.isPackaged) {
      // the installer made the shortcut. But a copy run from a folder under the same name and id
      // (the live app run from a git folder, 13 Nov 2026) replaced it with one that runs start.bat
      // with Electron's icon, and Windows shows that icon on the taskbar: point it back at this app
      let had = null;
      try {
        had = shell.readShortcutLink(link);
      } catch {}
      if (had && path.resolve(had.target || '') !== path.resolve(process.execPath)) {
        const ok = shell.writeShortcutLink(link, 'replace', { target: process.execPath, cwd: path.dirname(process.execPath), appUserModelId: APP_ID, description: APP_NAME, icon: process.execPath, iconIndex: 0 });
        log.info(ok ? `Start menu shortcut pointed back at the app: ${link}` : `Couldn't fix the Start menu shortcut (${link})`);
      }
      return;
    }
    const root = path.resolve(app.getAppPath(), '..');
    const start = path.join(root, 'start.bat');
    // the taskbar button takes this shortcut's icon (it shares the app's id), so it's the logo, not
    // Electron's own icon (electron.exe, which it was until 0.16.14)
    const ico = path.join(__dirname, '..', 'ui', 'assets', 'icons', 'logo.ico');
    const want = { target: fs.existsSync(start) ? start : process.execPath, cwd: root, appUserModelId: APP_ID, description: APP_NAME, icon: fs.existsSync(ico) ? ico : process.execPath, iconIndex: 0 };
    let have = null;
    try {
      have = shell.readShortcutLink(link);
    } catch {}
    if (!have || have.appUserModelId !== APP_ID || path.resolve(have.target || '') !== path.resolve(want.target) || path.resolve(have.icon || '') !== path.resolve(want.icon)) {
      const ok = shell.writeShortcutLink(link, have ? 'replace' : 'create', want);
      log.info(ok ? `Start menu shortcut made for notifications: ${link}` : `Couldn't make the Start menu shortcut (${link}): notifications may not show`);
    }
    log.info(`Notifications ${Notification.isSupported() ? 'supported' : 'not supported'} (app id ${APP_ID})`);
  } catch (e) {
    log.warn(`Notifications setup failed: ${e.message}`);
  }
}

ipcMain.handle('notify', (e, title, body, opts) => {
  if (!gameView || e.sender !== gameView.webContents) return false;
  if (opts && opts.raise) raiseWindow();
  return notify(title, body, { sound: !!(opts && opts.sound), always: !!(opts && opts.always) });
});

// EASCape (the Skilling Notifier, 25 Nov 2026): bring 2006RS back up when it's minimised or behind
// other windows. Windows won't let an app take the focus from another, so it is shown on top for
// a moment (which puts it in front) and its taskbar button flashes until you click it.
function raiseWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (win.isFocused()) return;
  win.show();
  win.setAlwaysOnTop(true);
  win.focus();
  win.moveTop();
  setTimeout(() => { if (win && !win.isDestroyed()) win.setAlwaysOnTop(false); }, 500);
  win.flashFrame(true);
}

// Quest Helper routes, worked out in a worker thread (so the game never waits on them).
let routeWorker = null;
let routeSeq = 0;
const routeWaiting = new Map();
function findRoute(args) {
  if (!routeWorker) {
    const { Worker } = require('worker_threads');
    // (unpacked from the app archive, so the worker can load it and the route data)
    routeWorker = new Worker(path.join(__dirname, 'routeWorker.js').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`));
    routeWorker.on('message', (m) => {
      const done = routeWaiting.get(m.id);
      routeWaiting.delete(m.id);
      if (m.error) log.warn(`Route: ${m.error}`);
      if (done) done(m);
    });
    routeWorker.on('error', (e) => {
      log.error(`Route worker: ${e.message}`);
      for (const done of routeWaiting.values()) done({ tiles: [], pts: [] });
      routeWaiting.clear();
      routeWorker = null;
    });
  }
  const id = ++routeSeq;
  return new Promise((resolve) => {
    routeWaiting.set(id, resolve);
    routeWorker.postMessage({ id, ...args });
  });
}

ipcMain.handle('route-find', (e, args) => {
  if (!gameView || e.sender !== gameView.webContents || !args || !args.from || !args.to) return { tiles: [], pts: [] };
  return findRoute({ from: args.from, to: args.to, near: args.near | 0 });
});

// Plugins running in the game page may only store values in their own config group.
ipcMain.on('game-set-config', (e, group, key, value) => {
  if (!gameView || e.sender !== gameView.webContents) return;
  if (!plugins.list().some((d) => d.game && d.config.group === group)) return;
  config.set(group, key, value);
});

// ------------------------------------------------------------------ IPC: chrome (title bar + sidebar)

function fromChrome(e) {
  return chromeView && e.sender === chromeView.webContents;
}

ipcMain.handle('get-state', (e) => {
  if (!fromChrome(e)) return null;
  return {
    version: app.getVersion(),
    title: win.getTitle(),
    worlds: worlds.WORLDS,
    world: state.world,
    playerCounts: state.playerCounts,
    pings: state.pings,
    client: state.client,
    hooked: state.hooked,
    loggedIn: state.loggedIn,
    stats: state.stats,
    player: state.player,
    items: state.items,
    bank: state.bank,
    entities: state.entities,
    pluginState: state.pluginState || {},
    chat: state.chat || [],
    activePanel: state.activePanel,
    maximized: win.isMaximized(),
    plugins: plugins.snapshot(),
    config: config.all(),
    profiles: config.profiles(),
    log: log.recent,
    update: state.update,
    logsDir: log.dir,
  };
});

let dragTimer = null;
function startDrag() {
  if (win.isMaximized()) return;
  const start = screen.getCursorScreenPoint();
  const b = win.getBounds();
  clearInterval(dragTimer);
  dragTimer = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    win.setPosition(b.x + p.x - start.x, b.y + p.y - start.y);
  }, 10);
}

ipcMain.on('window', (e, action) => {
  if (!fromChrome(e)) return;
  if (action === 'drag-start') startDrag();
  else if (action === 'drag-end') { clearInterval(dragTimer); dragTimer = null; }
  else if (action === 'minimize') win.minimize();
  else if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (action === 'close') win.close();
});

// EASCape: a key pressed while the sidebar has the focus: the game gets the focus and the key
ipcMain.on('type-to-game', (e, key, shift) => {
  if (!gameView) return;
  const wc = gameView.webContents;
  wc.focus();
  const modifiers = shift ? ['shift'] : [];
  wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
  if (key.length === 1 || key === 'Space' || key === 'Enter') {
    wc.sendInputEvent({ type: 'char', keyCode: key === 'Space' ? ' ' : key === 'Enter' ? '\r' : key, modifiers });
  }
  wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
});

ipcMain.on('set-panel', (e, id) => {
  if (fromChrome(e)) setActivePanel(id);
});

ipcMain.handle('hop', async (e, id) => {
  if (!fromChrome(e) || id === state.world) return false;
  if (!(await confirmLeaveGame(`Switch to world ${id}?`))) return false;
  loadWorld(id);
  return true;
});

// ours: the Test Server panel's commands (only on the test server, only its own commands), run by
// the test page's client (window.EASCAPE_TEST.send, webclient Client.ts)
const TEST_COMMAND = /^(setstat [a-z]+ \d{1,2}|testspawn \d{1,5} \d{1,10}|testkit|testclearbank|testquests|spellbookswap (ancient|normal))$/;
ipcMain.handle('test-command', async (e, cmd) => {
  if (!fromChrome(e) || state.world !== worlds.TEST_WORLD || typeof cmd !== 'string' || !TEST_COMMAND.test(cmd)) return false;
  try {
    return await gameView.webContents.executeJavaScript(`!!(window.EASCAPE_TEST && window.EASCAPE_TEST.send && window.EASCAPE_TEST.send(${JSON.stringify(cmd)}))`);
  } catch {
    return false;
  }
});

let testItems = null;
ipcMain.handle('test-items', async (e) => {
  if (!fromChrome(e)) return [];
  if (testItems) return testItems;
  try {
    const res = await gameView.webContents.session.fetch(`${worlds.SITE}/test/items.json`);
    if (res.ok) testItems = await res.json();
  } catch {
    testItems = null;
  }
  return testItems || [];
});

// ours: the Market panel (ui/panels/market.js): the live website's market (2006rs.com/market) in
// the sidebar, the same listings on every world (the local test server has no market). Public
// listings and items come from its JSON API; your own offers, posting, editing, bumping, pausing,
// marking sold and removing use the website's own market pages and forms, logged in here with your
// game account (the website's /login), so no new window. Only the website's session cookie (sid) is
// kept, never your password; with "Keep me logged in" it's saved encrypted (safeStorage) until it
// runs out (the website keeps a session 12 hours). EASCAPE_MARKET_SITE points this at another copy
// of the website, for testing.
const MARKET_SITE = /^https?:\/\/[^/]+$/.test(process.env.EASCAPE_MARKET_SITE || '') ? process.env.EASCAPE_MARKET_SITE : 'https://2006rs.com';
const MARKET = `${MARKET_SITE}/market`;
const market = { sid: '', loaded: false, keep: false, items: null, itemsDirty: false };
const marketFile = (name) => path.join(app.getPath('userData'), name);
function marketSidLoad() {
  if (market.loaded) return;
  market.loaded = true;
  try {
    if (!safeStorage.isEncryptionAvailable()) return;
    const saved = JSON.parse(safeStorage.decryptString(fs.readFileSync(marketFile('market-session.bin'))));
    if (saved && typeof saved.sid === 'string' && saved.expires > Date.now()) {
      market.sid = saved.sid;
      market.keep = true;
    }
  } catch { /* none saved */ }
}
function marketSidSave(sid, maxAge) {
  market.sid = sid || '';
  const file = marketFile('market-session.bin');
  try {
    if (market.sid && market.keep && safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify({ sid: market.sid, expires: Date.now() + maxAge * 1000 })));
    } else fs.unlinkSync(file);
  } catch { /* nothing saved */ }
}
// only the website's market pages, its login and logout
const marketPath = (p) => typeof p === 'string' && /^\/(market(?:[/?][^\r\n]*)?|login|logout)$/.test(p) && !p.startsWith('//');
async function marketFetch(p, form) {
  marketSidLoad();
  const headers = { Accept: 'text/html' };
  if (market.sid) headers.Cookie = `sid=${market.sid}`;
  const opts = { method: form ? 'POST' : 'GET', headers, redirect: 'manual', cache: 'no-store' };
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    opts.body = new URLSearchParams(form).toString();
  }
  const res = await fetch(MARKET_SITE + p, opts);
  // the website sets (or clears) its session cookie at login and logout
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  for (const c of cookies) {
    const m = /^sid=([^;]*)/.exec(c || '');
    if (!m) continue;
    const age = /Max-Age=(\d+)/i.exec(c);
    marketSidSave(age && Number(age[1]) > 0 ? m[1] : '', age ? Number(age[1]) : 0);
  }
  const location = res.headers.get('location') || '';
  const html = location ? '' : await res.text();
  // a market page that sends you to the login page: the session ran out
  if (/^\/login\b/.test(location) && p !== '/login') marketSidSave('', 0);
  return { status: res.status, location, html, loggedIn: !!market.sid };
}
ipcMain.handle('market-page', async (e, p, form) => {
  if (!fromChrome(e) || !marketPath(p)) return null;
  if (form !== undefined && (typeof form !== 'object' || form === null || Object.values(form).some((v) => typeof v !== 'string'))) return null;
  try {
    return await marketFetch(p, form);
  } catch (err) {
    log.warn(`Market: ${p}: ${err && err.message}`);
    return null;
  }
});
ipcMain.handle('market-login', async (e, username, password, keep) => {
  if (!fromChrome(e) || typeof username !== 'string' || typeof password !== 'string') return { error: 'Invalid username or password.' };
  market.keep = !!keep;
  try {
    const r = await marketFetch('/login', { username: username.slice(0, 12), password: password.slice(0, 20), next: '/market/listings' });
    if (r.location && market.sid) return { ok: true };
    const m = /<p class="red">([^<]*)<\/p>/.exec(r.html || '');
    return { error: m ? m[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&') : `The website said ${r.status}.` };
  } catch {
    return { error: "Couldn't reach the website." };
  }
});
ipcMain.handle('market-logout', async (e, csrf) => {
  if (!fromChrome(e)) return false;
  try {
    if (market.sid && typeof csrf === 'string') await marketFetch('/logout', { csrf });
  } catch { /* logged out here anyway */ }
  marketSidSave('', 0);
  return true;
});
ipcMain.handle('market-session', (e) => {
  if (!fromChrome(e)) return null;
  marketSidLoad();
  return { loggedIn: !!market.sid, site: MARKET_SITE };
});
async function marketJson(p) {
  const url = `${MARKET}/api/${p}`;
  const opts = { cache: 'no-store', headers: { Accept: 'application/json' } };
  const res = await (gameView && MARKET_SITE === 'https://2006rs.com' ? gameView.webContents.session.fetch(url, opts) : fetch(url, opts));
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
ipcMain.handle('market-listings', async (e, type) => {
  if (!fromChrome(e)) return null;
  try {
    const list = await marketJson(`listings?type=${type === 'sell' ? 'sell' : 'buy'}`);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
});
ipcMain.handle('market-search', async (e, q) => {
  if (!fromChrome(e) || typeof q !== 'string' || q.trim().length < 2) return [];
  try {
    const list = await marketJson(`items?q=${encodeURIComponent(q.trim().slice(0, 40))}`);
    return Array.isArray(list) ? list : [];
  } catch {
    return null;
  }
});
// The market's items (name, slug, cost) by id, remembered in a file: your bank can hold hundreds,
// and an item the market doesn't have (untradeable) is remembered as null
function marketItemsLoad() {
  if (market.items) return;
  market.items = new Map();
  try {
    const saved = JSON.parse(fs.readFileSync(marketFile('market-items.json'), 'utf8'));
    if (saved && saved.site === MARKET_SITE) for (const [id, v] of saved.items) market.items.set(id, v);
  } catch { /* none yet */ }
}
let marketItemsTimer = null;
function marketItemsSave() {
  clearTimeout(marketItemsTimer);
  marketItemsTimer = setTimeout(() => {
    try {
      fs.writeFileSync(marketFile('market-items.json'), JSON.stringify({ site: MARKET_SITE, items: [...market.items] }));
    } catch { /* next time */ }
  }, 2000);
}
ipcMain.handle('market-items', async (e, ids) => {
  if (!fromChrome(e) || !Array.isArray(ids)) return {};
  marketItemsLoad();
  const want = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 65536))].slice(0, 2000);
  const missing = want.filter((id) => !market.items.has(id));
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < missing.length && !failed) {
      const id = missing[next++];
      try {
        const it = await marketJson(`items/${id}`);
        market.items.set(id, it && typeof it.name === 'string' ? { id: it.id, name: it.name, slug: it.slug, cost: it.cost | 0, members: !!it.members } : null);
      } catch {
        failed = true;
      }
    }
  };
  await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  if (missing.length) marketItemsSave();
  const out = {};
  for (const id of want) if (market.items.has(id)) out[id] = market.items.get(id);
  return out;
});
ipcMain.on('open-market', (e, where) => {
  // the website's market in your own browser
  if (fromChrome(e) && marketPath(where || '/market')) shell.openExternal(MARKET_SITE + (where || '/market'));
});

ipcMain.on('reload-game', (e) => {
  if (fromChrome(e)) loadWorld(state.world);
});

ipcMain.on('open-external', (e, url) => {
  if (fromChrome(e) && /^https?:\/\//.test(url)) shell.openExternal(url);
});

ipcMain.on('ui-log', (e, msg) => {
  if (fromChrome(e)) log.info(`[ui] ${String(msg).slice(0, 300)}`);
});

ipcMain.on('open-logs', (e) => {
  if (fromChrome(e)) shell.openPath(log.dir);
});

ipcMain.on('refresh-worlds', (e) => {
  if (fromChrome(e)) refreshWorldInfo();
});

ipcMain.on('set-config', (e, group, key, value) => {
  if (fromChrome(e)) config.set(group, key, value);
});

ipcMain.on('unset-config', (e, group, key) => {
  if (fromChrome(e)) config.unset(group, key);
});

ipcMain.on('set-plugin-enabled', (e, id, on) => {
  if (fromChrome(e)) plugins.setEnabled(id, on);
});

ipcMain.handle('profile', (e, action, a, b) => {
  if (!fromChrome(e)) return null;
  if (action === 'create') config.createProfile(a || 'New profile', b);
  else if (action === 'rename') config.renameProfile(a, b);
  else if (action === 'delete') config.deleteProfile(a);
  else if (action === 'switch') {
    config.switchProfile(a);
    log.info(`Switched to profile "${config.profiles().list.find((p) => p.id === a).name}"`);
  }
  emit('patch', { profiles: config.profiles(), config: config.all(), plugins: plugins.snapshot() });
  return config.profiles();
});

ipcMain.on('install-update', async (e) => {
  if (!fromChrome(e)) return;
  if (!(await confirmLeaveGame('Close the game and update now?'))) return;
  closing = true; // already asked: don't ask again as the window closes
  updater.install();
});

// ------------------------------------------------------------------ startup

// "Hardware acceleration" off (LostLite settings) leaves a marker file, read here because
// it has to be decided before the app is ready. Fixes a black game screen on some graphics
// drivers.
const NO_GPU = path.join(app.getPath('userData'), 'disable-gpu');
const gpuOff = fs.existsSync(NO_GPU);
if (gpuOff) app.disableHardwareAcceleration();

app.on('child-process-gone', (_e, d) => {
  if (log) log.error(`${d.type} process stopped: ${d.reason}${d.exitCode ? ` (exit ${d.exitCode})` : ''}`);
});

app.whenReady().then(() => {
  const dataDir = app.getPath('userData');
  log = new Logger(dataDir);
  log.info(`EASCape ${app.getVersion()} on ${process.platform} ${process.arch}, Electron ${process.versions.electron}`);
  if (gpuOff) log.info('Hardware acceleration is off');
  windowsNotifications();
  try {
    const st = app.getGPUFeatureStatus();
    log.info(`Graphics: canvas ${st['2d_canvas']}, compositing ${st.gpu_compositing}, webgl ${st.webgl}`);
  } catch {}
  app.getGPUInfo('basic').then((info) => {
    const dev = (info.gpuDevice || []).map((d) => `${d.vendorString || d.vendorId}:${d.deviceString || d.deviceId}${d.active ? ' (active)' : ''}${d.driverVersion ? ' driver ' + d.driverVersion : ''}`);
    if (dev.length) log.info(`GPU: ${dev.join(', ')}`);
  }).catch(() => {});
  config = new ConfigManager(dataDir);
  plugins = new PluginManager(config);
  secrets = new Secrets(dataDir, log);
  log.onLine((line) => emit('log', line));

  config.onChange((c) => {
    emit('config', c);
    sendGame('config-changed', c);
    // Unticking "Remember password" deletes the stored password straight away.
    if (c.group === 'loginscreen' && c.key === 'rememberPassword' && !c.value) secrets.clear();
    if (c.group === 'lostlite') {
      if (c.key === 'alwaysOnTop') win.setAlwaysOnTop(!!core('alwaysOnTop'));
      if (c.key === 'hardwareAcceleration') {
        try {
          if (core('hardwareAcceleration') === false) fs.writeFileSync(NO_GPU, 'Hardware acceleration turned off in EASCape settings\n');
          else fs.rmSync(NO_GPU, { force: true });
          log.info(`Hardware acceleration ${core('hardwareAcceleration') === false ? 'off' : 'on'} from the next start`);
        } catch (e) {
          log.warn(`Couldn't save the hardware acceleration setting: ${e.message}`);
        }
      }
      if (/Plugin$/.test(c.key)) {
        const id = c.key.slice(0, -'Plugin'.length);
        const d = plugins.get(id);
        if (d) {
          log.info(`${plugins.isEnabled(id) ? 'Enabled' : 'Disabled'} plugin ${d.name}`);
          emit('patch', { plugins: plugins.snapshot() });
        }
      }
    }
  });

  createWindow();
  // the installed app updates itself from https://2006rs.com/download/ (latest.yml and the installer)
  updater.init({
    log,
    onStatus: (status) => {
      state.update = status;
      emit('patch', { update: status });
    },
  });
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => config && config.save());
app.on('will-quit', () => config && config.save()); // again, for settings sent while the windows closed
