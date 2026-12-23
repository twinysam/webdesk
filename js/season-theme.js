// ==========================================================================
// MODULE: SeasonTheme
// Season, hemisphere and season palettes. Loaded in <head> before Day.js, so
// that auto-season can apply the right colors before first paint.
// Keep it dependency-free.
// ==========================================================================
(function (scope) {
  const PRESETS = {
    winter: { bg: "#016293", pattern: "#014669", link: "#83d3fa", linkHover: "#c4eafd", highlight: "#93007c" },
    spring: { bg: "#2d6a4f", pattern: "#1b4332", link: "#95d5b2", linkHover: "#b7e4c7", highlight: "#c9184a" },
    summer: { bg: "#be123c", pattern: "#881337", link: "#fda4af", linkHover: "#fecdd3", highlight: "#7209b7" },
    autumn: { bg: "#ca6702", pattern: "#9d0208", link: "#ffc300", linkHover: "#ffd60a", highlight: "#014f86" },
  };

  function detectHemisphere() {
    try {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!timeZone) return "southern"; // Default safety

        // Heuristic for Southern Hemisphere
        const isSouthern =
            timeZone.includes("Australia") ||
            timeZone.includes("Antarctica") ||
            timeZone.includes("Argentina") ||
            timeZone.includes("Buenos_Aires") ||
            timeZone.includes("Brazil") ||
            timeZone.includes("Sao_Paulo") ||
            timeZone.includes("Chile") ||
            timeZone.includes("Santiago") ||
            timeZone.includes("Uruguay") ||
            timeZone.includes("Montevideo") ||
            timeZone.includes("Paraguay") ||
            timeZone.includes("Asuncion") ||
            timeZone.includes("New_Zealand") ||
            timeZone.includes("Auckland") ||
            timeZone.includes("Wellington") ||
            timeZone.includes("America/Lima") ||
            timeZone.includes("America/La_Paz") ||
            timeZone.includes("America/Manaus") ||
            timeZone.includes("Pacific/Fiji") ||
            timeZone.includes("Africa/Johannesburg") ||
            timeZone.includes("Africa/Cape_Town") ||
            timeZone.includes("Africa/Maputo");
          
        return isSouthern ? "southern" : "northern";
    } catch (e) {
        return "southern";
    }
  }

  function getHemisphere() {
    try {
      const profile = JSON.parse(localStorage.getItem("userProfile") || "null");
      if (profile && profile.hemisphere) return profile.hemisphere;
    } catch (_) {}
    return detectHemisphere();
  }

  // month is 0-indexed. Boundaries: Mar 21, Jun 21, Sep 21, Dec 21.
  function getSeason(month, day) {
    const monthDay = (month + 1) * 100 + day;
    const southern =
      monthDay >= 1221 || monthDay < 321 ? "summer" :
      monthDay < 621 ? "fall" :
      monthDay < 921 ? "winter" : "spring";
    const isFirstDay = [321, 621, 921, 1221].includes(monthDay);
    const opposite = { spring: "fall", summer: "winter", fall: "spring", winter: "summer" };
    return {
      season: getHemisphere() === "northern" ? opposite[southern] : southern,
      isFirstDay,
    };
  }

  // Auto-season: brings the stored palette and its render cache up to date.
  function sync() {
    try {
      const prefs = JSON.parse(localStorage.getItem("userPreferences") || "{}");
      if (!prefs.autoSeason) return;

      const now = new Date();
      const { season } = getSeason(now.getMonth(), now.getDate());
      const preset = PRESETS[season === "fall" ? "autumn" : season];
      if (
        prefs.bgColorLight === preset.bg &&
        prefs.linkColor === preset.link &&
        prefs.highlightColor === preset.highlight
      ) return;

      const oldPatternColor = prefs.patternColorLight || "#014669";
      Object.assign(prefs, {
        bgColorLight: preset.bg,
        patternColorLight: preset.pattern,
        linkColor: preset.link,
        linkHoverColor: preset.linkHover,
        highlightColor: preset.highlight,
      });
      localStorage.setItem("userPreferences", JSON.stringify(prefs));
      localStorage.setItem("cachedBgColorLight", preset.bg);
      localStorage.setItem("cachedLinkColor", preset.link);
      localStorage.setItem("cachedLinkHoverColor", preset.linkHover);
      localStorage.setItem("cachedHighlightColor", preset.highlight);

      const cachedImage = localStorage.getItem("cachedBgImageLight");
      if (cachedImage && cachedImage !== "none") {
        localStorage.setItem(
          "cachedBgImageLight",
          cachedImage.replace(encodeURIComponent(oldPatternColor), encodeURIComponent(preset.pattern)),
        );
      }
    } catch (e) {
      console.error("Season sync failed:", e);
    }
  }

  scope.SeasonTheme = { PRESETS, detectHemisphere, getHemisphere, getSeason, sync };
})(window);
