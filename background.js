const PAGE = chrome.runtime.getURL('index.html');

// The review page, if it's already open in a tab. runtime.getContexts lists the extension's own
// pages without the "tabs" permission (tabs.query ignores its url filter without that permission).
async function openPage() {
  const tabs = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  return tabs.find(c => c.tabId >= 0 && (!c.documentUrl || c.documentUrl.startsWith(PAGE))) || null;
}

// Clicking the toolbar icon opens the review page in a tab (or focuses it if already open).
async function showPage() {
  const ctx = await openPage();
  if (ctx) {
    await chrome.tabs.update(ctx.tabId, { active: true });
    await chrome.windows.update(ctx.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: PAGE });
  }
}
chrome.action.onClicked.addListener(() => { showPage(); });

// The "Review" button on chess.com sends the finished game here: open it in a new tab next to it.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'review') return;
  const url = PAGE + '#cc=' + encodeURIComponent(JSON.stringify(msg.payload));
  const opts = { url };
  if (sender.tab) { opts.index = sender.tab.index + 1; opts.openerTabId = sender.tab.id; }
  chrome.tabs.create(opts);
});
