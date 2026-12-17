# ASPM Bridge Privacy Policy

Last updated: December 17, 2026

This policy covers **ASPM Bridge**, a Chrome extension published by JundFauz. The extension lets the
ASPM (Apps Script Project Manager) Windows app run Apps Script functions in your Chrome editor tabs.

## Summary

The extension exchanges data only with the ASPM app on your own computer (`127.0.0.1`). It has no analytics,
telemetry or advertising, and it sends nothing to the developer.

## Data the extension handles

On `https://script.google.com/*` pages only, the extension reads:

- the script IDs in the addresses of open Apps Script tabs, so ASPM knows which projects are open;
- when you run a function from ASPM: file names, function names, the execution log, and the text of
  dialogs that appear during the run, such as an authorization request.

It also sends ASPM the time a Chrome window was last focused, so ASPM can pick the Chrome profile you used last.

The extension does not read your passwords, your other tabs' addresses or your general browsing history.
It stores none of this data in Chrome. ASPM shows progress and results in its log; see the
[ASPM Privacy Policy](https://github.com/jund-fauz/main-aspm/blob/main/PRIVACY.md).

## Use and sharing

The data is used only to run the functions you request and to refresh editor tabs after a push. It is not
sold, shared with third parties, used for advertising or used to determine creditworthiness.

The use of information received from Google APIs will adhere to the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements.

## Changes and contact

Changes are published on this page with a new date. For questions, open an issue at
<https://github.com/jund-fauz/chrome-aspm-module/issues>. Issues are public, so do not include personal information.
