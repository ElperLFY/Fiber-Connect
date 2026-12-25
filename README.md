# Fiber-Connect

**Ambiente locale per la pianificazione e la progettazione di reti FTTH.**

Fiber-Connect è un prototipo indipendente dagli operatori per modellare infrastrutture civili e reti ottiche passive. Il modello distingue la geometria geografica dalla connettività effettiva della rete.

## Funzioni attuali · 0.1.0

- Interfaccia italiana e layout adattivo desktop/smartphone.
- Mappa OpenStreetMap e vista satellitare Esri World Imagery.
- Disegno e modifica di camerette, armadi, pali, cavidotti, cavi, giunti, splitter, PTE/ROE, OLT/POP, strade e sagome di edifici.
- Modifica dei vertici con OpenLayers Modify, snap su cavi/cavidotti/camerette e cronologia geometrica annulla/ripristina.
- Importazione di edifici e strade OpenStreetMap nell'area geografica attualmente visibile.
- Livelli indipendenti; gli elementi nascosti non sono renderizzati né selezionabili.
- Progetti IndexedDB con elenco, apertura, cancellazione e importazione JSON protetta dai conflitti di ID.
- Relazioni esplicite tra elementi e validazione del grafo di rete.
- Inventario di singole fibre, terminazioni A/B, porte PON, porte splitter e porte PTE; collegamenti fibra-per-fibra.
- Computo preliminare di lunghezze e materiali per strade, cavi e cavidotti.
- Calcolo indicativo del budget ottico OLT → PTE dal profilo `generic-ftth.json`.
- Simulazione di taglio cavo a livello di grafo apparati e, quando cablato, a livello fibra/porta.
- Esportazione CSV con neutralizzazione delle celle che potrebbero essere interpretate come formule.
- Test automatici Node.js, test browser Playwright, ESLint e Prettier.

## Avvio in locale

Poiché l'applicazione utilizza moduli JavaScript, avviala tramite un server HTTP invece di aprire direttamente `index.html`.

```bash
python -m http.server 8080
```

Apri quindi `http://localhost:8080`. Per installare le dipendenze di sviluppo usa `npm install` con Node.js 22.13 o successivo.

## Scenario di Palermo

Apri **Progetto → Importa OSM nell’area visibile**. L'applicazione interroga Overpass API usando l'estensione cartografica attualmente visibile e importa le geometrie degli edifici (`building`) e delle strade (`highway`) nell'area inquadrata. Il riquadro è limitato a 0,06° per asse; se è troppo esteso, aumenta lo zoom e riprova. Le sagome vengono importate come poligoni modificabili; le strade come linee modificabili.

Le geometrie derivano da OpenStreetMap e sono marcate come dati rilevati/importati, non come rilievi certificati. La documentazione OSM e l'accuratezza delle geometrie possono variare: verifica quote, confini, accessi e condizioni sul campo prima di usarle per un progetto esecutivo. I dati OpenStreetMap sono © OpenStreetMap contributors, distribuiti con licenza ODbL.

La richiesta dello scenario avviene solo quando l'utente preme il pulsante. Se un'istanza Overpass non è disponibile, l'app prova un secondo endpoint e poi mostra un errore; il progetto locale non viene sostituito.

## Cartografia e licenze

La mappa stradale utilizza i tile standard di OpenStreetMap e mostra la relativa attribuzione. Il servizio pubblico di tile OSM è best-effort, non ha garanzia di disponibilità e vieta il pre-caricamento massivo o il download preventivo di aree. Fiber-Connect non pre-carica né archivia tile.

La vista satellitare utilizza Esri World Imagery tramite tile XYZ e visualizza l'attribuzione del servizio. I termini generali Esri distinguono l'uso non commerciale da quello commerciale: prima di distribuire o utilizzare Fiber-Connect in un contesto commerciale, verifica i termini del servizio e procurati la licenza appropriata. Le immagini non vengono scaricate né incluse nei file di progetto.

## Pubblicazione con GitHub Pages

Nelle impostazioni del repository apri **Settings → Pages**, seleziona **Deploy from a branch**, scegli `main` e `/(root)`, quindi salva. L'applicazione è statica e non richiede un backend.

## Test

È richiesto Node.js 22.13 o successivo:

```bash
npm install
npm test
npm run check
npm run lint
npm run test:browser
```

## Dati e riservatezza

I progetti vengono salvati in IndexedDB nel profilo del browser corrente. Non vengono caricati su GitHub e non sono sincronizzati tra dispositivi. Usa **Esporta** per creare una copia di sicurezza o trasferire un progetto. Le geometrie dello scenario importate vengono salvate nel progetto come dati vettoriali, con riferimenti agli oggetti OSM d'origine.

## Ambito e limiti tecnici

Questo progetto è un prototipo di pianificazione, non un sistema certificato da un operatore. Il budget ottico usa un profilo generico didattico, non dati specifici di apparati né limiti contrattuali; deve essere sostituito con le specifiche reali. Il computo riporta quantità geometriche nette e non include scorte, sfridi o maggiorazioni. La simulazione dei guasti è attendibile soltanto rispetto agli elementi e ai collegamenti esplicitamente modellati; la copertura degli edifici richiede relazioni PTE → edificio. La validazione non equivale a un collaudo sul campo né costituisce un'autorizzazione alla costruzione.

## Documentazione

- [Architettura applicativa](docs/architecture.md)
- [Manuale utente completo: strumenti, infrastrutture, livelli e relazioni](docs/manuale-utente.md)
- [Guida rapida: uso, cartografia e limiti di importazione](docs/quick-start.md)
- [Modello dei dati](docs/data-model.md)
- [Indagine sui pulsanti e sull'avvio dell'app](docs/button-runtime-investigation.md)

## Licenza

MIT. Consulta [LICENSE](LICENSE).
