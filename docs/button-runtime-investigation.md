# Button and mobile interaction investigation

**Branch:** `Major-Fix`  
**Scope:** startup execution, DOM event registration, mobile hit-testing, responsive breakpoints, and map dependency failure.

## Executive finding

The strongest plausible explanation for the earlier “all buttons are dead” symptom is not that every button had an independent click bug. The application had a single startup dependency capable of preventing *all* button handlers from being registered:

1. `src/app.js` statically imported `MapController` before any application code could execute.
2. `src/map/MapController.js` statically imported OpenLayers modules from jsDelivr.
3. A failure to fetch, parse, or link any module in that dependency graph can stop evaluation of the importing entry module. If that happens, the code that attaches the listeners is never reached.

This is a **plausible failure mechanism supported by the code structure and JavaScript module semantics**, not a confirmed diagnosis of the particular Android session. No browser console or failed-network trace from that device was available, so the exact original trigger cannot be proved from repository inspection alone.

## Confirmed weaknesses in the previous implementation

### 1. A map import was a hard application-startup dependency

The main entry module contained a top-level static import of `MapController`. That module contained 13 external OpenLayers import declarations pointing to jsDelivr. The rest of the app—including the mobile navigation and export/project buttons—was in the same entry module and registered after module dependencies had been loaded.

MDN documents that module loading and linking errors prevent an importing module from being evaluated. A failed dependency can therefore prevent *all* side effects in the entry module, including event listener registration. This matches the breadth of the reported symptom much better than five unrelated button defects.

The OpenLayers project recommends installing the `ol` package for application use. Its “hosted build” is described as intended for development and “not recommended for production”. OpenLayers itself supports modern mobile browsers and pointer/touch interaction; that makes a blanket claim that OpenLayers simply cannot handle mobile input unjustified.

### 2. A missing element could abort the rest of event registration

The previous code repeatedly used patterns such as:

```js
document.querySelector('#some-button').addEventListener('click', handler);
```

If a selector returns `null`—for example after an HTML/JavaScript rename mismatch—calling `addEventListener` throws synchronously. In a long top-level registration sequence, that one exception prevents every later registration statement from running.

This repository has already had selector-collection mistakes involving `querySelector` versus `querySelectorAll`. The current branch introduces `src/ui/events.js`, a dependency-free event-binding utility. Its guarded `bind()` helper logs a missing control and continues registering the remaining handlers; it also reports synchronous and asynchronous handler failures through the console and the toast area. Its `delegate()` helper routes repeated controls through one root listener.

### 3. The responsive breakpoints disagreed

The desktop CSS switched to its compact layout at 900px, while the mobile navigation and mobile-panel rules only activated at 780px. In the 781–900px interval, the right inspector could be hidden while the bottom navigation remained hidden too. That is a real layout gap for landscape phones and compact tablets, although it does not by itself explain a visible button that accepts no tap.

The branch aligns the mobile layout and JavaScript media checks at 900px.

## What changed on `Major-Fix`

- Removed the static `MapController` import from the app entry module.
- The local project and DOM controls are initialized first. The map controller is then loaded with a dynamic import inside a `try/catch`.
- If OpenLayers fails to load, project navigation, project creation/import/export, validation, and other non-map UI remain available. Map-specific operations report that cartography is unavailable rather than taking down the entire app.
- Added a guarded `bind(selector, eventName, handler)` helper for static controls. A missing selector is logged and skipped without aborting later bindings.
- Added error reporting for synchronous exceptions and rejected promises from bound and delegated controls.
- Moved browser event binding into `src/ui/events.js` and added Node tests that dispatch mocked click/change events through the helper, including clicks on nested tab icons.
- Guarded `localStorage` reads/writes so privacy restrictions cannot stop initial rendering or project switching.
- Kept the mobile navigation delegated from the document using `closest('.mobile-nav-button')`. Event bubbling makes this a standard event-delegation pattern and it also handles taps on the icon/text inside the button.
- Aligned responsive CSS and JavaScript checks at 900px.
- Changed the app/CSS query strings so a stale cached entry file is less likely to keep the previous startup code.
- Added regression checks for all static binding IDs, the absence of static map imports, the dynamic map-load boundary, the mobile tabs, and the responsive breakpoint.

## Why this is more likely than a CSS-only explanation

The mobile navigation is not inside the map overlay. The map overlay uses `pointer-events: none` for decorative/non-interactive regions, while the navigation explicitly uses `pointer-events: auto` and sits above the map in the mobile layout. MDN explains that `pointer-events: none` removes the element itself from pointer hit-testing and lets events target what is underneath; it is therefore important on overlays, but it does not establish that the bottom navigation was being intercepted.

The navigation also uses event delegation on `document`. MDN describes event bubbling as the mechanism that makes a parent listener receive clicks on nested children. The handler uses `event.target.closest(...)`, so tapping the icon or label should still find its containing button.

The CSS `touch-action` property controls how the browser handles touchscreen gestures. MDN notes that the browser can take over scrolling/pinching and send `pointercancel` to pointer-based interactions; it does not generally explain why ordinary clicks on a separate bottom navigation bar would all fail. OpenLayers documents support for touch interactions on mobile browsers.

Taken together, the source points more strongly to an app-startup/module-graph failure or a missing-element exception than to all five controls independently needing touch-event rewrites.

## Test coverage and remaining proof

The existing CI previously ran Node tests and syntax checks, but did not instantiate the browser app, load the remote OpenLayers module graph, or exercise physical touchscreen hit-testing. The new tests combine source-level regression checks with runtime tests of the isolated event-binding module using fake DOM targets. They verify real handler invocation, missing-control behavior, synchronous/async error reporting, and delegated click targeting. CI passing is useful evidence, but it is not the same thing as a real Android browser test.

To confirm the original live-device cause conclusively, a browser trace would still be needed: the first console error and any failed requests for `src/app.js`, `src/map/MapController.js`, and the jsDelivr OpenLayers modules.

A further production-hardening step would be to bundle the `ol` npm package into a local static asset and deploy that build artifact, removing the runtime CDN module graph altogether. The current branch deliberately implements safe degradation first, so that a map dependency outage can no longer disable unrelated application controls.

## Research references

- [MDN — Understanding the module graph](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules/Module_graph): module loading/linking failures and entry-module evaluation.
- [OpenLayers — Get the Code](https://openlayers.org/download/): recommends the `ol` npm package and identifies its hosted full build as a development aid, not a production recommendation.
- [OpenLayers — Background](https://openlayers.org/doc/tutorials/background.html): browser support and explicit pointer/touch support.
- [MDN — Event bubbling and event delegation](https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Event_bubbling): parent listeners, bubbling, and delegated click handling.
- [MDN — `pointer-events`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/pointer-events): hit-testing behavior for `none` and `auto`.
- [MDN — `touch-action`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action): browser gesture handling and pointer cancellation.
- [MDN — Dynamic `import()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/import): asynchronous module loading and failure behavior.
