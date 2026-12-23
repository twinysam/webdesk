/**
 * BackupManager — Shared import/export logic for WebDesk.
 * Used by both settings.html and onboarding.js.
 */
const BackupManager = {
  VERSION: 6,

  // Canonical localStorage key names
  KEYS: {
    STATS: "clickStats",
    CONFIG: "appConfig",
    PROFILE: "userProfile",
    MYAPPS: "myApps",
    LINKS: "userLinks",
    EVENTS: "customEvents",
    BIRTHDAYS: "userBirthdays",
    ANNUAL_EVENTS: "annualEvents",
    PREFERENCES: "userPreferences",
  },

  /**
   * Build a full backup object from current localStorage state.
   * Returns a plain object ready for JSON.stringify.
   */
  exportData: () => {
    const K = BackupManager.KEYS;
    const read = (key, fallback) => {
      try { return JSON.parse(localStorage.getItem(key)) || fallback; }
      catch { return fallback; }
    };

    return {
      stats: read(K.STATS, {}),
      config: read(K.CONFIG, { filters: { hideNeverClicked: false, minClicks: 0 } }),
      customEvents: read(K.EVENTS, []),
      profile: read(K.PROFILE, { name: "", birthday: "", lang: "en" }),
      myApps: read(K.MYAPPS, []),
      userLinks: read(K.LINKS, []),
      userBirthdays: read(K.BIRTHDAYS, []),
      annualEvents: read(K.ANNUAL_EVENTS, []),
      preferences: read(K.PREFERENCES, {}),
      version: BackupManager.VERSION,
      date: new Date().toISOString(),
    };
  },

  /**
   * Restore a backup into localStorage.
   * Handles all primary data keys, derived cache keys, and first-time-user flags.
   *
   * @param {Object} data  — The parsed backup JSON object.
   */
  importData: (data) => {
    const K = BackupManager.KEYS;
    const write = (key, value) =>
      localStorage.setItem(key, JSON.stringify(value));
    const isObject = (value) =>
      !!value && typeof value === "object" && !Array.isArray(value);
    const isStatEntry = (entry) =>
      typeof entry === "number" || (isObject(entry) && typeof entry.count === "number");

    // Very old backups are a bare stats object. Reject anything else that has
    // none of the backup sections, before writing a single key.
    const sections = ["stats", "config", "customEvents", "profile", "myApps",
      "userLinks", "userBirthdays", "annualEvents", "preferences"];
    const isLegacyStats = isObject(data) && !sections.some((key) => key in data);
    if (
      !isObject(data) ||
      (isLegacyStats &&
        !(Object.keys(data).length && Object.values(data).every(isStatEntry)))
    ) {
      throw new Error(
        globalThis.I18nManager
          ? globalThis.I18nManager.getString("error_not_a_backup")
          : "This is not a WebDesk backup file.",
      );
    }

    // 1. Restore primary data keys
    if (isObject(data.stats)) {
      write(K.STATS, Object.fromEntries(
        Object.entries(data.stats).filter(([, entry]) => isStatEntry(entry)),
      ));
    }
    if (data.config) write(K.CONFIG, data.config);
    if (data.customEvents) write(K.EVENTS, data.customEvents);
    if (data.profile) write(K.PROFILE, data.profile);
    if (data.myApps) write(K.MYAPPS, data.myApps);
    if (data.userLinks) write(K.LINKS, data.userLinks);
    if (data.userBirthdays) write(K.BIRTHDAYS, data.userBirthdays);
    if (data.annualEvents) write(K.ANNUAL_EVENTS, data.annualEvents);
    if (data.preferences) {
      let preferences = data.preferences;
      if (preferences && typeof preferences === "object" && !Array.isArray(preferences)) {
        const fonts = globalThis.FontManager
          ? globalThis.FontManager.normalize(preferences.fonts)
          : { headings: "exo", date: "inconsolata", body: "nunito" };
        preferences = { ...preferences, fonts };
        // Colors end up in CSS: keep only hex values (what the pickers save).
        ["bgColorLight", "bgColorDark", "patternColorLight", "patternColorDark",
          "linkColor", "linkHoverColor", "highlightColor"].forEach((key) => {
          if (key in preferences && !/^#[0-9a-f]{3,8}$/i.test(preferences[key])) {
            delete preferences[key];
          }
        });
        data = { ...data, preferences };
      }
      write(K.PREFERENCES, preferences);
    }

    // 2. Legacy format: bare stats object (very old backups)
    if (isLegacyStats) {
      write(K.STATS, data);
    }

    // 3. Sync derived keys
    if (data.profile && data.profile.lang) {
      localStorage.setItem("userLang", data.profile.lang);
    }

    // 4. Regenerate rendering cache from preferences
    BackupManager._regenerateCache(data.preferences);

    // 5. Mark first-time-user UX flags as seen.
    //    Imported users are returning users — they should not see the intro tooltip
    //    ("Today is your day number X") or the settings gear tooltip.
    localStorage.setItem("introDateShown", "true");
    localStorage.setItem("settingsTooltipSeen", "true");

    // 6. Notify active components of state changes
    if (data.date) {
      localStorage.setItem("lastBackupTime", data.date);
    } else {
      localStorage.setItem("lastBackupTime", new Date().toISOString());
    }
    localStorage.setItem("changesSinceBackup", "0");
    localStorage.removeItem("lastBackupReminderTime");

    window.dispatchEvent(new CustomEvent("webdesk:eventsUpdated"));
    window.dispatchEvent(new CustomEvent("webdesk:linksUpdated"));
    window.dispatchEvent(new CustomEvent("webdesk:appsUpdated"));
  },

  /**
   * Record a modification to data or preferences.
   */
  recordChange: () => {
    const current = parseInt(localStorage.getItem("changesSinceBackup") || "0", 10);
    localStorage.setItem("changesSinceBackup", (current + 1).toString());
  },

  /**
   * Record that a backup export occurred and reset changes counter.
   */
  recordBackup: () => {
    localStorage.setItem("lastBackupTime", new Date().toISOString());
    localStorage.setItem("changesSinceBackup", "0");
    localStorage.removeItem("lastBackupReminderTime");
  },

  /**
   * Check if a backup has ever been recorded.
   */
  hasRecordedBackup: () => {
    return !!localStorage.getItem("lastBackupTime");
  },

  /**
   * Check if the backup reminder tooltip should be displayed on index.html.
   * Condition: >2 changes, >=15 days since last backup (or setup), and >=7 days since last reminder.
   */
  shouldShowBackupReminder: () => {
    const changesCount = parseInt(localStorage.getItem("changesSinceBackup") || "0", 10);
    if (changesCount <= 2) return false;

    const now = typeof dayjs === "function" ? dayjs() : null;
    if (!now) return false;

    const lastBackup = localStorage.getItem("lastBackupTime");
    const setupTime = localStorage.getItem("setupTime");

    if (lastBackup) {
      const daysSinceBackup = now.diff(dayjs(lastBackup), "day");
      if (daysSinceBackup < 15) return false;
    } else {
      if (setupTime) {
        const daysSinceSetup = now.diff(dayjs(setupTime), "day");
        if (daysSinceSetup < 15) return false;
      } else {
        if (!localStorage.getItem("userProfile")) return false;
      }
    }

    const lastReminder = localStorage.getItem("lastBackupReminderTime");
    if (lastReminder) {
      const daysSinceReminder = now.diff(dayjs(lastReminder), "day");
      if (daysSinceReminder < 7) return false;
    }

    return true;
  },

  /**
   * Mark that a reminder tooltip was displayed.
   */
  markReminderShown: () => {
    localStorage.setItem("lastBackupReminderTime", new Date().toISOString());
  },

  /**
   * Rebuild the rendering cache keys that index.html and webdesk.js read on startup
   * for instant background color/theme rendering.
   *
   * Pattern SVG data URIs (cachedBgImageLight/Dark) cannot be regenerated here because
   * bg-patterns.js is lazy-loaded. We clear stale values so webdesk.js will regenerate
   * them on next load via its fallback path.
   */
  _regenerateCache: (prefs) => {
    if (!prefs) return;

    // Color cache — used by index.html inline script for instant rendering
    if (prefs.bgColorLight)
      localStorage.setItem("cachedBgColorLight", prefs.bgColorLight);
    if (prefs.bgColorDark)
      localStorage.setItem("cachedBgColorDark", prefs.bgColorDark);
    if (prefs.linkColor)
      localStorage.setItem("cachedLinkColor", prefs.linkColor);
    if (prefs.linkHoverColor)
      localStorage.setItem("cachedLinkHoverColor", prefs.linkHoverColor);
    if (prefs.highlightColor)
      localStorage.setItem("cachedHighlightColor", prefs.highlightColor);

    // Pattern SVG cache — clear stale URIs so webdesk.js regenerates them.
    // We cannot generate them here (bg-patterns.js is not loaded).
    if (prefs.bgPattern && prefs.bgPattern !== "none") {
      // Remove stale cache — webdesk.js will lazy-load bg-patterns.js and rebuild
      localStorage.removeItem("cachedBgImageLight");
      localStorage.removeItem("cachedBgImageDark");
      localStorage.removeItem("cachedBgSize");
      localStorage.removeItem("cachedBgSizeY");
    } else if (prefs.bgPattern === "none") {
      localStorage.setItem("cachedBgImageLight", "none");
      localStorage.setItem("cachedBgImageDark", "none");
      localStorage.removeItem("cachedBgSize");
      localStorage.removeItem("cachedBgSizeY");
    }
  },
};

window.BackupManager = BackupManager;

