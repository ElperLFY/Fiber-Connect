# Modello dati del progetto (schema versione 1)

## Progetto

Un progetto contiene metadati, impostazioni cartografiche, elementi geografici e topologia di rete.

- `settings.coordinateReferenceSystem`: sistema di riferimento delle geometrie. Lo schema 1 memorizza le coordinate GeoJSON in WGS84 longitudine/latitudine (`EPSG:4326`).
- `settings.map`: ultimo centro, zoom e basemap.
- `features[]`: elementi geografici autorevoli.
- `relationships[]`: relazioni esplicite tra elementi geografici.
- `fiberEntities[]`: singole fibre fisiche contenute nei cavi.
- `fiberTerminations[]`: terminazioni A/B delle fibre, utilizzabili come nodi di collegamento.
- `opticalPorts[]`: porte funzionali di OLT, splitter e PTE.
- `fiberLinks[]`: collegamenti espliciti tra terminazioni di fibra e porte apparato.

I quattro array ottici sono additivi e vengono inizializzati automaticamente quando si apre un vecchio progetto versione 1. Il campo `schemaVersion` resta 1 per mantenere la compatibilità con i file esistenti.

## Elemento geografico

Un elemento contiene `id`, `type`, `geometry`, `properties`, `createdAt` e, quando applicabile, `updatedAt`.

Esempio:

```json
{
  "id": "cable_<unique-id>",
  "type": "cable",
  "geometry": {
    "type": "LineString",
    "coordinates": [[12.4, 41.9], [12.401, 41.901]]
  },
  "properties": {
    "label": "Cavo distribuzione 001",
    "status": "planned",
    "notes": "",
    "attributes": {
      "fiberCount": 48,
      "cableCategory": "distribution"
    }
  },
  "createdAt": "ISO-8601 timestamp",
  "updatedAt": "ISO-8601 timestamp"
}
```

Tipi supportati: `chamber`, `cabinet`, `building`, `building_footprint`, `road`, `pole`, `duct`, `cable`, `splice_closure`, `splitter`, `pte`, `pcn`, `olt`.

- Gli elementi puntuali usano GeoJSON `Point`.
- `road`, `duct` e `cable` usano `LineString`.
- `building_footprint` usa `Polygon` con anello esterno chiuso.
- Le coordinate sono WGS84 `[longitude, latitude]`.

## Relazioni tra elementi geografici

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

Tipi: `contains`, `routes_through`, `connected`, `spliced_to`, `terminates_at`, `feeds`, `serves`.

- `contains` è direzionale: `from` è l'oggetto contenuto e `to` è il contenitore, ad esempio cavo → cavidotto o cameretta.
- `feeds` è direzionale dall'elemento a monte a quello a valle.
- `serves` è direzionale dal nodo che eroga il servizio all'elemento servito.
- `spliced_to` è bidirezionale e collega un cavo a un giunto ottico; due cavi collegati allo stesso giunto hanno continuità nel grafo a livello di elemento.

Le geometrie non generano relazioni per prossimità o intersezione.

## Inventario di fibre e porte

Una fibra viene generata per ogni indice dichiarato da `fiberCount` sul cavo:

```json
{
  "id": "fiber_<unique-id>",
  "cableId": "cable_<id>",
  "fiberNumber": 1,
  "label": "Fibra 1",
  "status": "planned",
  "endAId": "fiber-end_<id>",
  "endBId": "fiber-end_<id>"
}
```

Ogni fibra ha due terminazioni distinte:

```json
{
  "id": "fiber-end_<unique-id>",
  "fiberId": "fiber_<id>",
  "cableId": "cable_<id>",
  "end": "A",
  "label": "Fibra 1 · A",
  "status": "planned"
}
```

Il sistema genera porte apparato in base agli attributi del proprietario:
- OLT: porte PON dal valore `ponPorts`.
- Splitter: un ingresso e un'uscita per ogni ramo del rapporto, ad esempio 1:8.
- PTE: porte utente dal valore `portCount`.

Ogni porta ha `id`, `assetId`, `portNumber`, `direction`, `label` e `status`. Le porte o fibre che superano il valore attualmente dichiarato vengono conservate come `retired` / `out-of-service`, non cancellate silenziosamente: eventuali collegamenti storici possono essere verificati o rimossi.

## Collegamenti fibra-per-fibra

```json
{
  "id": "fiber-link_<unique-id>",
  "fromId": "fiber-end-or-port-id",
  "fromType": "fiber_termination",
  "toId": "fiber-end-or-port-id",
  "toType": "port",
  "kind": "splice",
  "createdAt": "ISO-8601 timestamp"
}
```

Tipi supportati:
- `splice`: fusione tra due terminazioni/porte, bidirezionale.
- `connector`: collegamento tramite connettore, bidirezionale.
- `patch`: permutazione o patch, bidirezionale.
- `feeds`: collegamento direzionale.

Nel percorso ottico a livello di porta, una singola fibra collega internamente l'estremità A all'estremità B in entrambe le direzioni. Uno splitter inoltra il segnale downstream dal proprio ingresso verso ciascuna uscita. Per modellare una tratta completa, si collegano la porta PON OLT, le estremità delle fibre, le porte dello splitter e la porta utente PTE.

La topologia fibra-per-fibra è distinta dal grafo asset-level. Budget e guasti usano il percorso delle fibre quando è disponibile; altrimenti il sistema può usare il grafo degli apparati e segnala che l'inventario ottico non è completo.

## Profilo di budget ottico

`profiles/generic-ftth.json` è un profilo didattico caricato all'avvio. Contiene attenuazione per km, perdita per giunzione, perdita per connettore, perdita per rapporto splitter e soglia complessiva. I valori sono indicativi e non sono una specifica di operatore, produttore o classe PON. Prima di applicarli a un progetto reale, devono essere sostituiti dai dati dei componenti effettivi e dai limiti contrattuali/progettuali.

## Computo e simulazione dei guasti

Il computo materiali somma le lunghezze geodetiche delle geometrie `road`, `duct` e `cable`, aggregando i cavi per categoria/numero fibre e i cavidotti per materiale/diametro. Le quantità non includono scorte, sfridi o maggiorazioni di posa.

La simulazione di taglio esclude il cavo selezionato dal grafo di apparati e, quando i collegamenti porta-fibra sono stati completati, dal grafo fibra-per-fibra. Gli edifici vengono dichiarati coinvolti soltanto se esiste una relazione esplicita di servizio PTE → edificio. Il risultato è una simulazione del modello inserito, non una misura o previsione certificata della rete reale.
