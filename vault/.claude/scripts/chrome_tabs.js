// Chrome tabs for "tidy my tabs and email" (Mac only; JavaScript for Automation, run with osascript -l JavaScript).
//   osascript -l JavaScript chrome_tabs.js list         -> JSON of every open tab (not incognito)
//   osascript -l JavaScript chrome_tabs.js close-dupes  -> closes exact-URL duplicates, keeping the first; JSON of what closed
// Closing duplicates is plain code on purpose: no judgment, and every closed URL is still open in another tab.
function run(argv) {
  const chrome = Application("Google Chrome");
  if (!chrome.running()) return JSON.stringify({ running: false, tabs: [] });
  const wins = chrome.windows().filter(w => w.mode() !== "incognito");
  if (argv[0] === "close-dupes") {
    const seen = new Set(), closed = [];
    // first pass: remember the first copy of each URL, window by window, left to right
    const plan = wins.map(w => w.tabs().map(t => t.url()));
    const keep = plan.map(urls => urls.map(u => { if (seen.has(u)) return false; seen.add(u); return true; }));
    // second pass: close from the right so tab positions don't shift under us
    wins.forEach((w, wi) => {
      const tabs = w.tabs();
      for (let i = tabs.length - 1; i >= 0; i--) {
        if (!keep[wi][i] && tabs.length > 1) { closed.push({ title: tabs[i].title(), url: tabs[i].url() }); tabs[i].close(); }
      }
    });
    return JSON.stringify({ running: true, closed });
  }
  const out = [];
  wins.forEach((w, wi) => w.tabs().forEach((t, ti) => out.push({ window: wi + 1, tab: ti + 1, title: t.title(), url: t.url() })));
  return JSON.stringify({ running: true, tabs: out });
}
