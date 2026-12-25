# Fiber-Connect

**An offline-first FTTH outside-plant planning workspace.**

Fiber-Connect is an operator-neutral prototype for modelling civil infrastructure and passive optical access networks. It is designed around a strict distinction between geographic geometry and explicit network connectivity.

## Current foundation (0.1.0)

- Interactive 2D map powered by OpenLayers and OpenStreetMap.
- Drawing tools for chambers, cabinets, buildings, poles, duct routes, optical cables, splice closures, splitters, PTE/ROE and OLT/POP locations.
- Four independently switchable map layers: civil infrastructure, optical plant, buildings and functional nodes.
- Asset inspector with editable status, notes and type-specific attributes.
- Explicit relationship records (containment, route passage, connection, splice, termination, feeds and serves).
- IndexedDB local persistence, JSON project import/export and CSV asset register export.
- Initial structural validation and a graph-path utility for future optical connectivity tools.
- Node.js tests for core validation logic.

## Run locally

Because the app uses JavaScript modules, serve the repository over HTTP rather than opening `index.html` directly.

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

## Enable GitHub Pages

In the repository settings, open **Pages**, select **Deploy from a branch**, choose `main` and `/ (root)`, then save. The site will be served from the repository root. The app is static and needs no backend.

## Run tests

Requires Node.js 20 or later:

```bash
npm test
```

## Data and privacy

Project data is saved in IndexedDB in the current browser profile. It is not uploaded to GitHub and does not synchronize between computers. Use **Export project** for backup or transfer. Imported project files are checked against the supported schema version before loading.

## Engineering scope and limitations

This is a planning prototype, not an operator-certified design system. The first release handles geographic assets and basic relationships; it does not yet calculate optical power budgets, duct-fill ratios, fibre-level splicing, splitter port assignments, route permissions or construction quantities. Those require an explicit engineering data model and controlled equipment/rule catalogues. Do not treat structural validation as field acceptance or construction authorization.

The default map style uses OpenStreetMap tiles. OpenStreetMap data is © OpenStreetMap contributors. OpenLayers is distributed under the BSD 2-Clause License.

## Project documentation

- [Application architecture](docs/architecture.md)
- [Project data model](docs/data-model.md)

## License

MIT. See [LICENSE](LICENSE).
