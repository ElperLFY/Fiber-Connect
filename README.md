# Fiber-Connect

**Ambiente locale per la pianificazione e la progettazione di reti FTTH.**

Fiber-Connect è un prototipo indipendente dagli operatori per modellare infrastrutture civili e reti ottiche passive. Il modello distingue la geometria geografica dalla connettività effettiva della rete.

## Funzioni attuali · 0.1.0

- Interfaccia in italiano con tema aqua chiaro, pannelli minimali e colori funzionali distinti.
- Layout adattivo per desktop e smartphone: su telefono la mappa resta l'area principale, con schede contestuali e navigazione inferiore.
- Cartografia stradale OpenStreetMap e opzione satellitare Esri World Imagery.
- Strumenti di disegno per camerette, armadi, pali, cavidotti, cavi ottici, giunti, splitter, PTE/ROE, OLT/POP, assi stradali e sagome di edifici.
- Scenario didattico reale di Palermo, nell'area di Piazza Giuseppe Verdi / Teatro Massimo. Su richiesta importa le geometrie di edifici e strade OpenStreetMap in un riquadro limitato.
- Quattro livelli cartografici indipendenti: infrastruttura civile, rete ottica, edifici e nodi funzionali.
- Ispettore per modificare proprietà, stato, note e attributi tecnici.
- Relazioni esplicite tra elementi: contenimento, passaggio, connessione, giunzione, terminazione, alimentazione e servizio.
- Salvataggio locale IndexedDB, importazione/esportazione JSON ed esportazione del registro elementi in CSV.
- Validazione strutturale, controllo della geometria di punti, linee e poligoni e utility per individuare percorsi nel grafo ottico.
- Test automatici Node.js, inclusi test di regressione per l'inizializzazione della navigazione mobile.

## Avvio in locale

Poiché l'applicazione utilizza moduli JavaScript, avviala tramite un server HTTP invece di aprire direttamente `index.html`.

```bash
python -m http.server 8080
```

Apri quindi `http://localhost:8080`.

## Scenario di Palermo

Apri **Progetto → Carica scenario di Palermo**. L'applicazione interroga Overpass API per ottenere, nel riquadro intorno a Piazza Giuseppe Verdi, le geometrie degli edifici (`building`) e delle strade (`highway`). Le sagome vengono importate come poligoni modificabili; le strade come linee modificabili.

Le geometrie derivano da OpenStreetMap e sono marcate come dati rilevati/importati, non come rilievi certificati. La documentazione OSM e l'accuratezza delle geometrie possono variare: verifica quote, confini, accessi e condizioni sul campo prima di usarle per un progetto esecutivo. I dati OpenStreetMap sono © OpenStreetMap contributors, distribuiti con licenza ODbL.

La richiesta dello scenario avviene solo quando l'utente preme il pulsante. Se un'istanza Overpass non è disponibile, l'app prova un secondo endpoint e poi mostra un errore; il progetto locale non viene sostituito.

## Cartografia e licenze

La mappa stradale utilizza i tile standard di OpenStreetMap e mostra la relativa attribuzione. Il servizio pubblico di tile OSM è best-effort, non ha garanzia di disponibilità e vieta il pre-caricamento massivo o il download preventivo di aree. Fiber-Connect non pre-carica né archivia tile.

La vista satellitare utilizza Esri World Imagery tramite tile XYZ e visualizza l'attribuzione del servizio. I termini generali Esri distinguono l'uso non commerciale da quello commerciale: prima di distribuire o utilizzare Fiber-Connect in un contesto commerciale, verifica i termini del servizio e procurati la licenza appropriata. Le immagini non vengono scaricate né incluse nei file di progetto.

## Pubblicazione con GitHub Pages

Nelle impostazioni del repository apri **Settings → Pages**, seleziona **Deploy from a branch**, scegli `main` e `/(root)`, quindi salva. L'applicazione è statica e non richiede un backend.

## Test

È richiesto Node.js 20 o successivo:

```bash
npm test
npm run check
```

## Dati e riservatezza

I progetti vengono salvati in IndexedDB nel profilo del browser corrente. Non vengono caricati su GitHub e non sono sincronizzati tra dispositivi. Usa **Esporta** per creare una copia di sicurezza o trasferire un progetto. Le geometrie dello scenario importate vengono salvate nel progetto come dati vettoriali, con riferimenti agli oggetti OSM d'origine.

## Ambito e limiti tecnici

Questo progetto è un prototipo di pianificazione, non un sistema di progettazione certificato da un operatore. La versione iniziale gestisce elementi geografici e relazioni di base; non calcola ancora budget di potenza ottica, occupazione dei cavidotti, giunzioni fibra per fibra, assegnazione delle porte splitter, autorizzazioni di percorso o quantità di cantiere. La validazione strutturale non equivale a un collaudo sul campo né costituisce un'autorizzazione alla costruzione.

## Documentazione

- [Architettura applicativa](docs/architecture.md)
- [Manuale utente completo: strumenti, infrastrutture, livelli e relazioni](docs/manuale-utente.md)
- [Guida rapida: uso, cartografia e limiti di importazione](docs/quick-start.md)
- [Modello dei dati](docs/data-model.md)
- [Indagine sui pulsanti e sull'avvio dell'app](docs/button-runtime-investigation.md)

## Licenza

MIT. Consulta [LICENSE](LICENSE).
