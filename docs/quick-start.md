# Guida rapida — usare Fiber-Connect

Questa guida descrive le funzioni realmente disponibili nella versione corrente. In particolare, distingue la cartografia di sfondo dai dati vettoriali del progetto: **non sono la stessa cosa**.

## 1. Aprire un progetto e capire la mappa

Apri Fiber-Connect in un browser con connessione Internet. Il progetto viene salvato nel database locale IndexedDB del browser.

La cartografia di sfondo viene caricata automaticamente:
- **Mappa stradale**: tile OpenStreetMap.
- **Satellite**: Esri World Imagery, attivabile con il pulsante *Satellite* in alto a destra.

Non devi scaricare o caricare un'immagine per vedere queste mappe. Sono servizi online; senza connessione la cartografia può non apparire. La vista di sfondo non viene copiata nel file del progetto.

## 2. Caricare il solo scenario già pronto

La versione attuale include un esempio per **Palermo, Piazza Giuseppe Verdi / Teatro Massimo**.

- Desktop: trova la scheda *Scenario reale* nell'area progetto del pannello sinistro.
- Smartphone: apri la scheda inferiore *Esporta* e trova *Carica scenario di Palermo*.

Premendo il pulsante, l'applicazione interroga OpenStreetMap tramite Overpass e importa le geometrie disponibili nel riquadro configurato:
- edifici OSM come poligoni *Sagoma edificio*;
- strade OSM come linee *Strada*.

Non è un caricamento di un'immagine: vengono importati oggetti vettoriali che puoi selezionare e modificare. È un esempio limitato a quell'area di Palermo, non un importatore generico per qualsiasi città.

Le geometrie OSM non sono un rilievo certificato. Verifica confini, accessi, posizioni e condizioni sul campo prima di usarle per un progetto esecutivo.

## 3. Disegnare una rete o un'area

Apri *Aggiungi* nella barra inferiore dello smartphone. Su desktop, usa la sezione *Inserisci infrastruttura* del pannello sinistro.

Scegli una categoria:
- **Oggetti puntuali**: Cameretta, Armadio, Accesso edificio, Palo, Giunto ottico, Splitter, PTE/ROE e OLT/POP. Dopo aver scelto l'oggetto, tocca/clicca sulla mappa. Se sei vicino a un Cavo ottico visibile, il punto si aggancia automaticamente al centro della linea.
- **Strada**: compare un mirino fisso al centro. Trascina la cartografia per allineare il punto desiderato al mirino, poi tocca/clicca la mappa: viene aggiunto un vertice (A, B, C…). Ripeti senza premere altri pulsanti; il percorso provvisorio collega già tutti i punti e il contatore mostra quanti vertici hai inserito. Quando hai finito, premi *Termina* una sola volta: i punti vengono salvati come un'unica strada continua.
- **Percorso cavidotto** e **Cavo ottico**: tocca/clicca i punti del tracciato; servono almeno due punti. Mentre disegni un **Cavo ottico**, *↶ Indietro* rimuove l'ultimo vertice inserito. Chiudi con *Termina* nel banner del disegno o con doppio clic.
- **Poligono**: Sagoma edificio. Tocca/clicca almeno tre vertici del contorno e chiudi con *Termina* o doppio clic.

Durante il posizionamento di una strada puoi trascinare direttamente la mappa e aggiungere vertici con tap/click successivi; un trascinamento non viene contato come punto. Per spostare la mappa fuori da una modalità di disegno usa *Sposta* nella barra degli strumenti superiore. Per selezionare un elemento usa *Seleziona*.

### Avviare la missione FTTH e leggere il punteggio

Il riquadro **FTTH Planner** sulla mappa apre l'esercitazione. Prima di premere *Avvia esercitazione*, inquadra l'area scelta: se non esiste già un OLT, viene inserita una **Centrale TLC / POP (OLT)** didattica al centro della vista. Poi costruisci la catena OLT → cavo Primario → armadio → splitter → cavo Distribuzione → PTE/ROE → cavo Derivazione utente → accesso edificio.

**Come creare il feeder:** non cercare un pulsante Feeder separato. Scegli **Aggiungi → Cavo ottico**, disegna la linea, selezionala e apri **Dettagli → Attributi tecnici → Tipologia cavo**; imposta **Primario (feeder)** e premi **Salva proprietà**. Il planner usa un unico oggetto Cavo ottico con categorie diverse, perché feeder, distribuzione e derivazione sono ruoli dello stesso tipo di elemento. I nuovi cavi partono da **Distribuzione**, quindi ricordati di cambiarne la categoria per la tratta primaria.

Per ogni tratto usa la relazione **Alimenta** nel verso dalla centrale verso l'utente e senza saltare la tappa successiva. Ogni collegamento consecutivo conforme al manuale assegna **+5 PT**; le tappe completate assegnano ulteriori bonus. Gli errori tecnici, le relazioni invertite o i collegamenti che saltano una tappa diventano rossi e sottraggono punti (**-XX PT**). Correggere un errore recupera la penalità e assegna un bonus correzione di **+5 PT**. Il totale e l'ultima variazione **+XX / -XX PT** sono mostrati direttamente nel riquadro sulla mappa.

Premi **Suggerimento** nel riquadro FTTH Planner per ricevere indicazioni contestuali. Le correzioni degli errori attivi hanno priorità; altrimenti il sistema mostra la prossima tappa da realizzare secondo il manuale.

Il riquadro mostra i chilometri di strade e cavi; nella scheda missione trovi anche i cavidotti, gli obiettivi, gli errori, i suggerimenti e il registro punti. Le distanze sono calcolate sulle geometrie disegnate e sono stime planimetriche, non lunghezze as-built.

Il PCN è disponibile come elemento facoltativo distinto dalla Centrale OLT: se lo aggiungi alla missione, collegalo alla centrale con **Connesso a**.

Consulta anche il [manuale utente completo](manuale-utente.md) per la descrizione di tutti gli strumenti, gli elementi, i livelli, le relazioni e il regolamento dell'esercitazione.

## 4. Livelli e dettagli

- *Livelli*: attiva o nasconde le categorie Infrastruttura civile, Rete ottica, Edifici e Nodi funzionali.
- *Dettagli*: seleziona un elemento nella mappa per aprire il pannello delle proprietà. Puoi cambiarne nome, stato, note e attributi tecnici; premi *Salva proprietà*.
- *Aggiungi relazione*: nel pannello Dettagli collega esplicitamente l'elemento selezionato a un altro elemento. La vicinanza geometrica, da sola, non crea una relazione di rete. Per una giunzione, collega ciascun Cavo ottico allo stesso **Giunto ottico** con **Giuntato a**: il giunto permette al percorso ottico di proseguire da un segmento di cavo all'altro. Le relazioni possono essere eliminate singolarmente dall'ispettore o dalla scheda *Relazioni*, senza cancellare gli elementi collegati.

## 5. Importare ed esportare un progetto

Il pulsante *Importa* apre un file picker che accetta **un progetto Fiber-Connect in JSON** (schema versione 1), precedentemente esportato dall'applicazione. Non è un importatore di mappe.

Il pulsante *Esporta* salva il progetto completo in JSON. *Registro CSV* salva l'elenco degli elementi e le rispettive geometrie/attributi in CSV.

I dati restano nel browser corrente finché non esporti una copia. Per trasferirli su un altro dispositivo, esporta il progetto JSON e poi importalo lì.

## 6. Dove ottenere dati cartografici

### Per l'esempio integrato

Il pulsante Palermo recupera automaticamente strade ed edifici da OpenStreetMap tramite Overpass. Non devi procurarti file separati.

### Per un'altra città o una zona personalizzata

Fonti utili per preparare dati vettoriali:
- **OpenStreetMap / Overpass Turbo**: cerca gli oggetti di un'area e usa *Export → Data → GeoJSON*. Overpass Turbo permette di esportare i risultati OSM come GeoJSON.
- **Geofabrik**: fornisce estratti regionali OSM, ad esempio in formati PBF e GeoPackage; gli estratti pubblici sono normalmente aggiornati ogni giorno.

Questi file **non possono ancora essere importati direttamente in Fiber-Connect**. Il programma non ha ancora un comando *Importa GeoJSON*, *Importa Shapefile*, *Importa GeoPackage* o *Importa immagine georeferenziata*. Per una zona diversa da Palermo, in questa versione puoi disegnare manualmente gli elementi sulla cartografia di sfondo, oppure preparare i dati esternamente in attesa di un futuro importatore GIS.

Un flusso GIS comune è: scaricare/delimitare i dati OSM, aprirli in un software GIS come QGIS, selezionare solo l'area e gli oggetti necessari ed esportarli in GeoJSON con coordinate WGS84 (EPSG:4326). Questo prepara un file adatto a un futuro importatore, ma non rende il file importabile nella versione attuale.

Non usare screenshot di Google Maps o di altri servizi come se fossero dati vettoriali, e non copiare geometrie da cartografie protette dentro OpenStreetMap senza autorizzazione.

## 7. Licenze e limiti

I dati OpenStreetMap sono distribuiti con licenza ODbL e richiedono attribuzione a OpenStreetMap e ai suoi contributori. I tile pubblici OSM sono un servizio best-effort, non un servizio con garanzia di disponibilità; non vanno scaricati in massa o pre-caricati. Anche Esri World Imagery è soggetto alle condizioni del relativo servizio.

Fiber-Connect è un prototipo di pianificazione. Le geometrie cartografiche non sostituiscono rilievi sul campo, dati catastali ufficiali o verifiche tecniche e autorizzative.
