# Manuale utente — Fiber-Connect

Questo manuale descrive i comandi e gli oggetti disponibili nella versione corrente di Fiber-Connect. L'applicazione è un ambiente locale di pianificazione: rappresenta elementi geografici e relazioni di rete, ma non sostituisce un rilievo tecnico, un progetto esecutivo certificato o un sistema GIS completo.

## 1. Struttura dell'interfaccia

### Barra superiore
- **Nuovo** crea un nuovo progetto vuoto. Il progetto precedente resta nell'archivio locale del browser.
- **Importa** carica un progetto Fiber-Connect esportato in formato JSON. Non importa immagini, GeoJSON, Shapefile o GeoPackage.
- **Registro CSV** esporta la tabella degli elementi del progetto in formato CSV.
- **Esporta** salva il progetto completo, comprese geometrie, proprietà e relazioni, in formato JSON.
- **Nome progetto** identifica il progetto attualmente aperto. Il comando accanto al nome permette di rinominarlo.

### Barra comandi della mappa
- **Seleziona** permette di selezionare un elemento già presente sulla mappa e aprirne le proprietà.
- **Sposta** disattiva la selezione e permette di trascinare la mappa. Quando si disegna una strada, il trascinamento è già disponibile e non bisogna attivare questo comando.
- **Verifica** esegue i controlli strutturali del progetto e mostra errori, avvisi e informazioni.
- **Inquadra** adatta la vista all'estensione degli elementi presenti nel progetto.
- **Coordinate** mostra longitudine e latitudine del puntatore in WGS84; il livello di zoom è riportato accanto.
- **EPSG:3857 / WGS84** indica che la mappa usa la proiezione Web Mercator per la visualizzazione e coordinate geografiche WGS84 per i dati scambiati.

### Comandi sovrapposti alla mappa
- **Satellite / Mappa** alterna Esri World Imagery e la cartografia stradale OpenStreetMap.
- **+ / −** aumenta o riduce lo zoom.
- **N** ripristina l'orientamento con il nord in alto.
- **Indicatore zoom**: il valore chiamato “Scala” nella barra comandi in alto riporta il livello di zoom numerico (per esempio 17.0), non una scala metrica. Il riquadro “Scala” in basso a destra è un segnaposto non ancora valorizzato nella versione attuale.
- **Attribuzione** identifica il fornitore della cartografia di sfondo.

### Pannello progetto
Il pannello sinistro contiene il riepilogo del progetto, gli strumenti per aggiungere infrastrutture, i livelli cartografici e i comandi per scenario, registro e relazioni. I contatori **Elementi**, **Relazioni**, **Cavi** ed **Edifici** mostrano i conteggi presenti nel progetto.

### Pannello Dettagli
Il pannello destro mostra le proprietà dell'elemento selezionato. Su smartphone si apre dalla scheda **Dettagli** della barra inferiore o selezionando un oggetto sulla mappa.

## 2. Oggetti infrastrutturali

| Elemento | Geometria | Funzione nel modello |
|---|---|---|
| **Cameretta** | Punto | Rappresenta un pozzetto o una cameretta d'ispezione in cui possono transitare, essere accessibili o giuntati cavi e cavidotti. |
| **Armadio** | Punto | Rappresenta un armadio di rete, ad esempio un punto di distribuzione, aggregazione o permutazione. |
| **Accesso edificio** | Punto | Indica il punto geografico d'ingresso della rete in un edificio. Non rappresenta il perimetro dell'edificio. |
| **Sagoma edificio** | Poligono | Rappresenta l'impronta a terra dell'edificio. Il contorno si disegna con almeno tre vertici. |
| **Strada** | Linea continua multi-vertice | Rappresenta l'asse stradale. Una singola strada può contenere due o più vertici in sequenza, anche lungo una curva. |
| **Palo** | Punto | Rappresenta un sostegno della rete aerea o un punto di supporto. |
| **Percorso cavidotto** | Linea | Rappresenta il tracciato di un'infrastruttura civile interrata o canalizzata. Può avere più vertici. |
| **Cavo ottico** | Linea | Rappresenta il percorso geografico di un cavo in fibra. Può avere più vertici e attributi tecnici come numero di fibre, categoria e modalità di posa. |
| **Giunto ottico** | Punto | Rappresenta una chiusura/box in cui le fibre possono essere giuntate o organizzate. |
| **Splitter** | Punto | Rappresenta uno splitter ottico passivo e il relativo rapporto di divisione, ad esempio 1:16 o 1:32. |
| **PTE / ROE** | Punto | Rappresenta il punto terminale ottico dell'edificio o della rete di accesso (terminologia variabile secondo l'architettura). |
| **OLT / POP** | Punto | Rappresenta un nodo funzionale: l'OLT è l'apparato di terminazione della rete PON; POP identifica un punto di presenza più generale. |

La geometria descrive **dove si trova** l'elemento. Non crea automaticamente collegamenti logici o continuità ottica tra elementi.

## 3. Disegnare gli elementi

### Elementi puntuali
Seleziona Cameretta, Armadio, Accesso edificio, Palo, Giunto ottico, Splitter, PTE/ROE o OLT/POP, quindi fai un singolo clic/tocco sulla posizione desiderata. L'elemento viene creato e può essere modificato nel pannello Dettagli.

### Strade: tracciamento continuo con mirino centrale
La strada è una singola geometria lineare che può contenere molti vertici. Il disegno è continuo: non si apre alcuna finestra o menu fra un punto e l'altro.

1. Seleziona **Strada**. Compare un mirino fisso al centro dell'area cartografica.
2. **Trascina la mappa** per portare il primo punto desiderato sotto il mirino. Il mirino resta fermo sullo schermo mentre la cartografia scorre sotto di esso.
3. Tocca/clicca la mappa una volta: viene registrato il vertice **A** e compare il relativo marcatore.
4. Trascina di nuovo la mappa per allineare il punto successivo al mirino, quindi tocca/clicca ancora: viene aggiunto **B**. La linea provvisoria collega immediatamente A e B.
5. Continua nello stesso modo per aggiungere **C, D, E…**. Il numero di vertici viene aggiornato nel banner; il pulsante finale mostra il conteggio, per esempio **Termina (5)**.

Un trascinamento sposta la cartografia e non aggiunge vertici; un tap/click aggiunge un punto. Quando il tracciato è completo, premi **Termina una sola volta**. Fiber-Connect salva tutti i vertici in ordine come **un'unica geometria LineString e un solo elemento Strada**, dall'inizio alla fine. Non vengono creati segmenti separati per ogni coppia di punti.

Non serve attivare **Sposta**: la mappa è già trascinabile durante il tracciamento. Per annullare l'intero disegno usa **Annulla disegno** o il tasto **Esc**. Servono almeno due vertici per terminare la strada.

### Cavidotti e cavi ottici
Seleziona **Percorso cavidotto** o **Cavo ottico**, quindi clicca/tocca i vertici successivi del percorso. Servono almeno due punti. Premi **Termina** nel banner oppure fai doppio clic per concludere la linea. Diversamente dalle strade, queste geometrie possono contenere più vertici e quindi seguire percorsi non rettilinei.

### Sagome degli edifici
Seleziona **Sagoma edificio**, clicca/tocca almeno tre vertici per definire il perimetro e concludi con **Termina** o doppio clic. Il poligono viene chiuso automaticamente.

### Annullare o concludere un disegno
- **Annulla disegno** interrompe il comando corrente senza salvare l'elemento.
- **Esc** annulla il disegno corrente.
- **Termina** conclude una strada, un cavidotto, un cavo ottico o un poligono. Per una strada lo usi una sola volta, dopo aver aggiunto tutti i vertici.

## 4. Livelli cartografici

I livelli permettono di mostrare o nascondere categorie di oggetti senza cancellarli.

| Livello | Elementi inclusi |
|---|---|
| **Infrastruttura civile** | Camerette, armadi, pali, strade e percorsi cavidotto. |
| **Rete ottica** | Cavi ottici, giunti, splitter e PTE/ROE. |
| **Buildings / Edifici** | Accessi e sagome degli edifici. |
| **Nodi funzionali** | OLT/POP. |

Il pulsante **Tutti attivi** rende nuovamente visibili tutti i livelli. Nascondere un livello non modifica il file di progetto e non elimina gli oggetti.

## 5. Proprietà, attributi e stato

Selezionando un elemento si apre l'ispettore. Sono disponibili:
- **Nome elemento**: etichetta leggibile nel progetto.
- **Stato di avanzamento**:
  - *Pianificato*: elemento previsto;
  - *Rilevato*: posizione o caratteristiche rilevate;
  - *Progettato*: elemento inserito nel progetto;
  - *Installato*: dichiarato installato;
  - *Verificato*: controllato;
  - *Bloccato*: presenza di un vincolo o impedimento.
- **Attributi tecnici**: i campi presenti dipendono dal tipo di elemento:
  - **Cavo ottico**: numero di fibre, categoria (primario, distribuzione, derivazione utente o dorsale) e modalità di posa (interrata, aerea o interna).
  - **Percorso cavidotto**: posti cavo disponibili dichiarati, materiale e diametro interno in millimetri.
  - **Cameretta**: capacità dichiarata e tipo (pozzetto, cameretta ispezionabile o cassetta di giunzione).
  - **Armadio**: capacità dichiarata in fibre/porte e funzione (distribuzione, aggregazione o permutazione).
  - **Splitter**: rapporto di divisione (da 1:2 a 1:64) e componente/tecnologia indicata.
  - **PTE / ROE**: numero di porte di terminazione.
  - **OLT / POP**: numero di porte PON (quando noto).
  - **Strada**: classe stradale/tag `highway`, pavimentazione, numero di corsie, limite di velocità e larghezza in metri.
  - **Sagoma edificio**: tipologia, destinazione d'uso, numero di piani, altezza, via, numero civico e materiale.
  - Gli altri elementi puntuali non hanno ancora campi tecnici dedicati oltre a nome, stato e note. I valori sono descrittivi e dichiarati dall'utente: non sono misure automaticamente rilevate.
- **Note tecniche**: campo libero per osservazioni, vincoli e informazioni di sopralluogo.
- **Salva proprietà**: memorizza le modifiche.
- **Elimina elemento**: elimina l'oggetto e le relazioni che lo coinvolgono. L'operazione richiede conferma.
- **Geometria**: riporta il tipo di geometria e il numero di vertici o le coordinate.
- **Relazioni**: mostra i collegamenti espliciti associati all'elemento.

## 6. Relazioni di rete

Le relazioni rappresentano il collegamento logico o funzionale tra due elementi. Si creano selezionando un oggetto, premendo **Aggiungi relazione**, scegliendo l'altro oggetto e il tipo di relazione.

| Relazione | Significato nel modello |
|---|---|
| **Contiene** | Un elemento contiene o ospita un altro elemento. |
| **Passa attraverso** | Un percorso o un elemento attraversa un'infrastruttura/intermedio. |
| **Connesso a** | Due elementi sono collegati. |
| **Giuntato a** | Due elementi/fibre sono uniti tramite una giunzione. |
| **Termina in** | Un cavo o un percorso termina presso un elemento. |
| **Alimenta** | Un nodo fornisce servizio o segnale a un altro nodo. |
| **Serve** | Un elemento o nodo serve un altro elemento o un'area rappresentata. |

La vicinanza sulla mappa non crea automaticamente una relazione: bisogna registrarla esplicitamente. La relazione è un'informazione del modello e non verifica da sola la continuità fisica delle fibre o la compatibilità tecnica dei componenti.

La scheda **Relazioni** elenca tutti i collegamenti del progetto.

## 7. Verifica e registro elementi

**Verifica** esegue controlli automatici sulla struttura del progetto, sulle geometrie e sulle relazioni. Le segnalazioni sono classificate in errori, avvisi e informazioni. Se una segnalazione è associata a un elemento, selezionandola il programma prova a portare quell'elemento in evidenza.

Il rapporto è un controllo del modello dati: non misura attenuazione, potenza ottica, bilanciamento PON, occupazione reale dei cavidotti, conformità normativa o autorizzazioni di cantiere.

Il **Registro elementi** apre l'elenco di tutti gli oggetti con nome, tipo e stato. Da qui è possibile selezionare una riga per richiamare l'elemento sulla mappa o esportare l'elenco in CSV.

## 8. Scenario di Palermo e cartografia

Il comando **Carica scenario di Palermo** importa un esempio nell'area di Piazza Giuseppe Verdi / Teatro Massimo. Recupera da OpenStreetMap, tramite Overpass, le geometrie disponibili di strade ed edifici nella zona configurata. Non occorre caricare preventivamente un file.

Le strade vengono aggiunte come linee e gli edifici come sagome modificabili. Se i dati dello scenario sono già presenti, il comando può limitarsi a ripristinare l'inquadratura dell'area. Si tratta di dati OpenStreetMap, non di un rilievo certificato.

La cartografia di sfondo e gli elementi del progetto sono distinti: la cartografia OSM/Esri viene visualizzata da servizi online; gli elementi e le relazioni aggiunti dall'utente vengono salvati nel progetto locale; la mappa di sfondo non viene incorporata nel JSON.

## 9. Progetti, importazione ed esportazione

Fiber-Connect salva i progetti nel database **IndexedDB** del browser corrente. Non c'è sincronizzazione automatica tra browser o dispositivi.

- **Nuovo** crea un progetto vuoto.
- **Importa** accetta un file JSON prodotto da Fiber-Connect, con schema attualmente supportato versione 1.
- **Esporta** produce il progetto JSON completo.
- **Registro CSV** produce un elenco tabellare degli elementi.

Per trasferire un lavoro su un altro dispositivo, esporta il JSON e poi importalo sul dispositivo di destinazione. È consigliabile conservare copie di sicurezza periodiche.

## 10. Cosa non è ancora supportato

Nella versione documentata non sono disponibili:
- importazione diretta di GeoJSON, Shapefile, GeoPackage o immagini georeferenziate;
- caricamento di cartografie locali o mappe raster personalizzate;
- calcolo del budget di potenza ottica o dei livelli di attenuazione;
- assegnazione fibra per fibra e porta per porta degli splitter;
- calcolo automatico dell'occupazione dei cavidotti;
- validazione esecutiva, autorizzazioni e certificazione del progetto.

Per le aree diverse dallo scenario Palermo è possibile disegnare gli elementi manualmente sulla cartografia di sfondo. I dati cartografici esterni possono essere preparati con strumenti GIS, ma non possono essere importati direttamente finché non sarà aggiunta una funzione d'importazione dedicata.

## 11. Dati, fonti e responsabilità

Le geometrie OpenStreetMap sono soggette alla licenza ODbL e richiedono l'attribuzione ai contributori. Le mappe di sfondo e le immagini satellitari sono servizi esterni soggetti ai rispettivi termini e limiti di utilizzo.

Prima di usare una geometria per lavori reali, verifica posizione, quote, accessi, proprietà, vincoli, disponibilità dei sottoservizi e autorizzazioni tramite rilievi e fonti appropriate. Fiber-Connect è un prototipo di pianificazione e non certifica la correttezza dei dati inseriti.
