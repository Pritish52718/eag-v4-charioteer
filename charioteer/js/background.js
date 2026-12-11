// Opens the Charioteer window by itself whenever a new tab opens.
// It only checks whether a tab is Chrome's new tab page; it never stores or sends any address.
"use strict";

const NEW_TAB_PAGES = ["chrome://newtab/", "chrome://new-tab-page/"];

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status !== "complete" || !tab.active) return;
  if (!NEW_TAB_PAGES.includes(tab.url)) return;
  try {
    await chrome.action.openPopup({ windowId: tab.windowId });
  } catch {
    // Chrome refuses when that window isn't the one in front (for example while you're in another app).
  }
});
