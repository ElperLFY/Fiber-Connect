# Architettura applicativa

Fiber-Connect è un ambiente di progettazione statico e locale. GitHub Pages può distribuire l'applicazione senza backend. IndexedDB conserva i progetti nel profilo browser corrente; il JSON esportato consente backup e trasferimento.

## Confini dei moduli

- `core/schema.js`: schema canonico del progetto, tipi di elementi, costruttori, ID e normalizzazione dell'importazione.
- `core/store.js`: persistenza IndexedDB, elenco, caricamento, salvataggio e cancellazione dei progetti.
- `map/MapController.js`: adattatore OpenLayers per disegno, selezione, modifica geometrica, snap, livelli, undo e redo. Le geometrie authoritative restano nel progetto e vengono serializzate in GeoJSON WGS84.
- `map/styles.js`: stili delle feature cartografiche.
- `network/graph.js`: grafo degli elementi geografici, relazioni direzionali, percorsi e esclusione di elementi durante una simulazione di guasto.
- `network/validation.js`: validazione geometrica, strutturale, semantica e dell'inventario ottico.
- `network/optics.js`: generazione di fibre, terminazioni A/B, porte apparato, connessioni e tracciamento di percorsi tra porte.
- `network/opticalBudget.js`: caricamento del profilo e calcolo delle perdite lungo i percorsi tra OLT e PTE.
- `network/faultSimulation.js`: simulazione di taglio cavo sul grafo asset-level e, se presente, sul percorso fibra-per-fibra.
- `network/engineering.js`: misurazione geodetica e computo preliminare delle quantità.
- `network/challenge.js`: regole dell'esercitazione e metriche didattiche.
- `scenarios/palermoCentro.js`: query Overpass, timeout per endpoint, failover e conversione delle geometrie OSM del riquadro visibile.
- `io/projectIO.js`: importazione/esportazione JSON e CSV con neutralizzazione delle celle che possono essere interpretate come formule.
- `ui/events.js`: binding degli eventi e gestione degli errori degli handler.
- `app.js`: coordinamento dell'interfaccia, dello stato attivo e dei moduli di dominio. È ancora il principale punto da suddividere ulteriormente.

## Modello geografico e topologia

Il progetto separa la geometria dalla connettività:
- `features[]` descrive la posizione e gli attributi degli elementi (cavi, cavidotti, OLT, splitter, PTE, edifici e così via).
- `relationships[]` descrive le relazioni tra elementi. La prossimità cartografica non crea connessioni.

Il grafo asset-level mantiene la direzionalità di `feeds` e `serves`; `spliced_to` crea continuità bidirezionale attraverso un giunto ottico. L'esclusione di un elemento permette di calcolare quali percorsi restano raggiungibili dopo il guasto.

## Modello ottico a livello di fibra

L'inventario ottico mantiene tre tipi di entità:
1. una `fiberEntity` per ogni singola fibra di un cavo;
2. due `fiberTerminations` (A e B) per ogni fibra;
3. `opticalPorts` per porte PON OLT, ingresso/uscite splitter e porte utente PTE.

`fiberLinks[]` collega terminazioni e porte. Una fibra collega internamente A e B; un link `splice`, `connector` o `patch` è bidirezionale; `feeds` è direzionale. Lo splitter crea archi downstream dal proprio ingresso verso ciascuna uscita. Il tracciamento da una porta PON a una porta PTE è quindi possibile solo quando l'utente ha definito le connessioni effettive.

Il grafo asset-level e il grafo fibre/porte non sono fusi in un'unica struttura: il calcolo del budget e la simulazione espongono se stanno usando una tratta fibra-per-fibra oppure una stima a livello di apparati. In assenza di collegamenti espliciti, il sistema non presume la continuità ottica.

## Profili e risultati ingegneristici

`profiles/generic-ftth.json` viene caricato all'avvio. Fornisce parametri dimostrativi per attenuazione della fibra, giunzioni, connettori, splitter e soglia totale. È volutamente marcato come profilo didattico: non deve essere trattato come specifica di operatore, classe PON o certificazione.

Il computo materiali ricava le lunghezze dalle geometrie GeoJSON e raggruppa le tratte per categoria e materiale. Non aggiunge automaticamente scorte, sfridi, riserve, sovrappassi o maggiorazioni di posa.

## Modifica cartografica

OpenLayers `Modify` agisce sulla feature selezionata. Prima e dopo la modifica viene serializzata la geometria GeoJSON, consentendo undo/redo e persistenza nel progetto. Lo snap usa una sorgente di riferimento aggiornata con cavi, cavidotti e camerette visibili. I livelli nascosti restituiscono stile `null` e vengono esclusi dalla selezione.

## Importazione OpenStreetMap

La richiesta Overpass prende l'estensione geografica corrente della mappa, non un riquadro fisso. Ogni endpoint ha un controller e un timeout separati; un timeout del primo endpoint non impedisce il tentativo sul secondo. L'area è limitata a 0,06° per asse per contenere le richieste.

## Browser e distribuzione

L'applicazione usa moduli ES nativi e la build OpenLayers 10.11.0 caricata prima dell'entrypoint. Non è necessario un bundler. Le dipendenze di sviluppo sono usate soltanto per test, lint, formattazione e test browser. GitHub Pages pubblica i file statici; IndexedDB non sincronizza i dati tra dispositivi.

## Salvaguardie

- Le versioni schema sconosciute vengono rifiutate.
- Un progetto importato con ID già presente non sostituisce i dati senza una scelta esplicita; l'importazione come copia assegna un nuovo ID.
- I livelli nascosti non sono selezionabili.
- I valori CSV potenzialmente interpretabili come formule vengono prefissati con apostrofo.
- La validazione strutturale non è un collaudo ottico, né un'autorizzazione alla costruzione.
- I profili e le soglie devono provenire da documentazione verificata di progetto/produttore/operatore.
