# Application architecture

Fiber-Connect is a static, browser-based engineering workspace. GitHub Pages can serve it without a server-side component. Project state is stored in IndexedDB and can be exported as a versioned JSON document.

## Major boundaries

- `core/schema.js`: canonical project schema, asset definitions, ID creation, constructors and import normalization.
- `core/store.js`: IndexedDB persistence. It knows nothing about maps or engineering calculations.
- `map/`: OpenLayers presentation and interaction adapter. Geographic drawing creates GeoJSON geometry, but the map never owns the authoritative network records.
- `network/`: domain logic. The graph and validation modules operate on project data only and can be tested without a browser.
- `io/`: project interchange and reports.

## Two separate graphs

The project model has a geographic feature collection and a relationship collection. Geometry answers *where an object is*. Relationships answer *how objects relate*. A line crossing a point does not imply a connection. A cable sharing a chamber coordinate with a closure does not imply a splice.

The application does not infer connections from geometry: a line crossing a point or sharing its coordinates does not automatically create a link. Connectivity must be added explicitly through the relationship model.

The current optical asset graph supports directed service progression through `feeds` and bidirectional cable continuity through `spliced_to`: a splice closure is a transparent graph node between separate cable features. The graph remains asset-level; fibre-by-fibre mapping, splice trays, individual ports, pigtails and splitter port assignments require a later domain-model iteration. A dedicated civil graph for route continuity, chambers, ducts, subducts and occupancy is also future work.

## Browser and deployment constraints

The application uses native ES modules and pinned OpenLayers CDN modules. No bundler is required. GitHub Pages deployment is static; IndexedDB data remains local to the browser profile and is not synchronized to other devices. Users must export a project to transfer or back it up.

## Engineering safeguards

- Unknown schema versions are rejected rather than silently coerced.
- Imported projects are normalized before becoming the active project.
- Structural validation is explicitly not an optical acceptance test or construction approval.
- Engineering thresholds must be loaded from controlled profiles or verified manufacturer/project documentation, not guessed defaults.
