# Project data model (schema version 1)

## Project

A project contains metadata, settings, `features[]`, and `relationships[]`.

- `settings.coordinateReferenceSystem` describes the stored geometry CRS. Version 1 stores GeoJSON coordinates in WGS84 longitude/latitude (`EPSG:4326`).
- `settings.map` stores the last map center and zoom for convenience only.
- `features[]` stores the authoritative asset records.
- `relationships[]` stores explicit asset-to-asset links.

## Feature

```json
{
  "id": "cable_<unique-id>",
  "type": "cable",
  "geometry": { "type": "LineString", "coordinates": [[12.4, 41.9], [12.401, 41.901]] },
  "properties": {
    "label": "Distribution cable 001",
    "status": "planned",
    "notes": "",
    "attributes": { "fiberCount": 48, "cableCategory": "distribution" }
  },
  "createdAt": "ISO-8601 timestamp",
  "updatedAt": "ISO-8601 timestamp"
}
```

Supported first-stage types: `chamber`, `cabinet`, `building`, `pole`, `duct`, `cable`, `splice_closure`, `splitter`, `pte`, `olt`.

A point asset must use GeoJSON `Point`; a route asset (`duct` or `cable`) must use GeoJSON `LineString`. Coordinates are WGS84 `[longitude, latitude]`.

## Relationship

```json
{
  "id": "rel_<unique-id>",
  "from": "asset-id",
  "to": "asset-id",
  "kind": "contains",
  "properties": {},
  "createdAt": "ISO-8601 timestamp"
}
```

Relationship kinds in schema version 1: `contains`, `routes_through`, `connected`, `spliced_to`, `terminates_at`, `feeds`, `serves`.

`contains` is directed: the source is the contained object and the target is its host (for example, cable → duct). `feeds` is directed from the upstream asset to the downstream asset. `spliced_to` is bidirectional and, in the optical graph, is valid between a `cable` and a `splice_closure`. Connecting two distinct cable features to the same splice closure creates a transparent pass-through path between those cable sections; it does not merge their geometry or asset records.

The current prototype models continuity at asset level only. It does not yet assign individual fibres, splice trays, pigtails, splitter ports or connector ports as first-class entities; those remain outside the current domain model.
