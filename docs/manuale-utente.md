# Manuale utente — Fiber-Connect

Questo manuale descrive i comandi e gli oggetti disponibili nella versione corrente di Fiber-Connect. L'applicazione è un ambiente locale di pianificazione: rappresenta elementi geografici e relazioni di rete, ma non sostituisce un rilievo tecnico, un progetto esecutivo certificato o un sistema GIS completo.

## 1. Struttura dell'interfaccia

### Barra superiore
- **Nuovo** crea un nuovo progetto vuoto. Il progetto precedente resta nell'archivio locale del browser.
- **Progetti** apre l'archivio IndexedDB: puoi riaprire o eliminare un progetto salvato.
- **Importa** carica un progetto Fiber-Connect esportato in formato JSON. Non importa immagini, GeoJSON, Shapefile o GeoPackage.
- **Registro CSV** esporta la tabella degli elementi del progetto in formato CSV; le celle che potrebbero essere interpretate come formule vengono neutralizzate.
- **Esporta** salva il progetto completo, comprese geometrie, proprietà, relazioni e inventario ottico, in formato JSON.
- **Nome progetto** identifica il progetto attualmente aperto. Il comando accanto al nome permette di rinominarlo.

### Barra comandi della mappa
- **Seleziona** permette di selezionare un elemento già presente sulla mappa e aprirne le proprietà.
- **Sposta** disattiva la selezione e permette di trascinare la mappa. Quando si disegna una strada, il trascinamento è già disponibile e non bisogna attivare questo comando.
- **Verifica** esegue i controlli strutturali del progetto e mostra errori, avvisi e informazioni.
- **Modifica geometria** attiva OpenLayers Modify sull'elemento selezionato: trascina i vertici per cambiare la forma di linee e poligoni, oppure sposta un elemento puntuale.
- **Annulla / Ripristina** annulla o ripristina le modifiche geometriche della sessione corrente. Non sostituisce un sistema completo di versionamento del progetto.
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
| **PCN** | Punto | Punto di Consegna Neutro: nodo di interconnessione/consegna che permette agli operatori di accedere alla rete dell'infrastruttura wholesale. È una funzione distinta dalla centrale OLT. |
| **Centrale TLC / POP (OLT)** | Punto | Rappresenta il sito/nodo di presenza in cui è collocato l'OLT, apparato attivo che termina le linee PON. Nel modello didattico è il punto di origine della rete di accesso. |

La geometria descrive **dove si trova** l'elemento. Non crea automaticamente collegamenti logici o continuità ottica tra elementi.

## 3. Disegnare gli elementi

### Elementi puntuali
Seleziona Cameretta, Armadio, Accesso edificio, Palo, Giunto ottico, Splitter, PTE/ROE, PCN o Centrale TLC/OLT, quindi fai un singolo clic/tocco sulla posizione desiderata. Durante il disegno, lo snap può agganciare punti e vertici di linea a cavi, cavidotti e camerette visibili entro 18 pixel. Lo snap considera sia i vertici sia i segmenti delle linee. L'elemento viene creato e può essere modificato dal comando **Modifica geometria** dopo averlo selezionato.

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
Seleziona **Percorso cavidotto** o **Cavo ottico**, quindi clicca/tocca i vertici successivi del percorso. Servono almeno due punti. Durante il tracciamento del **Cavo ottico**, il pulsante **↶ Indietro** nel banner rimuove l’ultimo vertice inserito, senza annullare gli altri punti. Premi **Termina** nel banner oppure fai doppio clic per concludere la linea. Diversamente dalle strade, queste geometrie possono contenere più vertici e quindi seguire percorsi non rettilinei.

### Sagome degli edifici
Seleziona **Sagoma edificio**, clicca/tocca almeno tre vertici per definire il perimetro e concludi con **Termina** o doppio clic. Il poligono viene chiuso automaticamente. Nei dettagli puoi inserire **Numero piani**, **Unità immobiliari per piano** e, se noto, il totale delle **Unità immobiliari**. Il pulsante **Randomizza unità** conserva i piani già importati da OSM (se presenti), genera altrimenti 1–8 piani e assegna 1–6 UI per piano. I valori sono una simulazione, non un rilievo.

### Camera 3D e montante ottico

Seleziona una **Sagoma edificio** nella mappa e premi **3D** nei controlli in alto a destra della mappa. Si apre una camera tridimensionale separata dalla cartografia 2D: il poligono viene estruso in altezza e i solai sono ricavati dal numero di piani e dall'altezza totale.

Per costruire un montante, premi **Aggiungi passaggio al piano successivo**. Il cavo sale dal piano terra di un livello per volta; la scena evidenzia ogni tratto e il relativo livello. Dopo aver raggiunto il piano desiderato, premi **Salva Cavo ottico 3D**. Il nuovo elemento è un normale **Cavo ottico** di categoria **Derivazione utente**, posa **Interna** e una fibra iniziale. I riquadri del titolo, dei controlli del montante e dei suggerimenti sono chiudibili con **×** e riapribili dai pulsanti compatti; il comando **2D · Esci** resta sempre disponibile.

Il progetto mantiene due rappresentazioni coordinate:
- la geometria principale resta una **LineString 2D**: parte dal PTE associato (se presente) o dalla facciata più vicina e arriva alla proiezione planimetrica del montante;
- l'attributo 'verticalProfile3D' conserva edificio, piani attraversati, quota di ogni piano, altezza e sviluppo verticale.

Tornando alla mappa 2D il montante compare quindi come un normale Cavo ottico, selezionabile, collegabile e presente nell'inventario. Selezionando il cavo, la scheda proprietà segnala il profilo 3D e permette di riaprire la camera in sola visualizzazione.

**Quote e stime:** se esiste il numero di piani ma manca l'altezza, viene stimata un'altezza di 3 m per piano; se è nota l'altezza ma mancano i piani, il numero viene derivato assumendo 3 m per piano. La camera segnala questi casi come stimati. Se mancano entrambi i dati o l'altezza media per piano è fuori dall'intervallo ammesso, il modello non viene avviato: completa prima gli attributi della sagoma.

Con il mouse la camera ruota normalmente; sul touch il trascinamento a un dito inverte il verso dell'orbita orizzontale per seguire il movimento diretto del dito. Il pinch a due dita continua a controllare zoom e spostamento. Il montante viene posizionato al centroide della sagoma e il collegamento planimetrico usa il PTE associato, se presente. La prima versione non ricostruisce pareti interne, vani scala, cavedi reali, porte o planimetrie di ogni piano: è un modello geometrico di edificio e di percorso verticale, non un BIM né un rilievo as-built. L'altezza e la posizione del montante vanno controllate prima di usarle come dati esecutivi.

La lunghezza del montante verticale viene sommata alla lunghezza planimetrica del cavo nel computo materiali, nei chilometraggi e nel budget ottico. La rappresentazione GeoJSON sulla mappa resta comunque bidimensionale.

### Annullare o concludere un disegno
- **↶ Indietro** (solo Cavo ottico) rimuove l'ultimo vertice inserito e permette di continuare dal punto precedente.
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
| **Nodi funzionali** | PCN e Centrale TLC / POP (OLT). |

Il pulsante **Tutti attivi** rende nuovamente visibili tutti i livelli. Nascondere un livello non modifica il file di progetto e non elimina gli oggetti. Gli elementi di un livello nascosto non vengono disegnati e non possono essere selezionati.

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
  - **Cavo ottico**: numero di fibre, categoria (Primario / feeder, Distribuzione, Derivazione utente o Dorsale) e modalità di posa (interrata, aerea o interna). Il feeder non è un tipo di elemento separato: è un Cavo ottico con categoria Primario, come le altre funzioni di cavo sono categorie dello stesso elemento.
  - **Percorso cavidotto**: posti cavo disponibili dichiarati, materiale e diametro interno in millimetri.
  - **Cameretta**: capacità dichiarata e tipo (pozzetto, cameretta ispezionabile o cassetta di giunzione).
  - **Armadio**: capacità dichiarata in fibre/porte e funzione (distribuzione, aggregazione o permutazione).
  - **Splitter**: rapporto di divisione (da 1:2 a 1:64) e componente/tecnologia indicata.
  - **PTE / ROE**: numero di porte utente disponibili. La scheda PTE mostra anche il fabbricato associato per posizione e confronta le porte dichiarate con le unità immobiliari stimate.
  - **OLT / POP**: numero di porte PON, da cui vengono generate le porte PON dell'inventario ottico.
  - **Strada**: classe stradale/tag `highway`, pavimentazione, numero di corsie, limite di velocità e larghezza in metri.
  - **Sagoma edificio**: tipologia, destinazione d'uso, numero di piani, unità immobiliari per piano, totale UI (se rilevato), altezza, via, numero civico e materiale.
  - Gli altri elementi puntuali non hanno ancora campi tecnici dedicati oltre a nome, stato e note. I valori sono descrittivi e dichiarati dall'utente: non sono misure automaticamente rilevate.
- **Note tecniche**: campo libero per osservazioni, vincoli e informazioni di sopralluogo.
- **Salva proprietà**: memorizza le modifiche.
- **Elimina elemento**: elimina l'oggetto e le relazioni che lo coinvolgono. L'operazione richiede conferma.
- **Geometria**: riporta il tipo di geometria e il numero di vertici o le coordinate.
- **Relazioni**: mostra i collegamenti espliciti associati all'elemento.

### Rilevamento del fabbricato e capacità del PTE

Il PTE viene associato automaticamente a una **Sagoma edificio** se il suo punto ricade dentro il poligono. Per PTE collocati sulla facciata o appena all’esterno, il sistema accetta la sagoma più vicina entro **15 m**: l’associazione per prossimità è indicativa e va controllata sul posto. Se non esistono impronte edificio nell’area, importa i dati OSM o disegna la sagoma.

La domanda dell’edificio si calcola usando il totale UI dichiarato oppure, in assenza del totale, **piani × unità immobiliari per piano**. Il randomizer genera dati sintetici e li marca come stima casuale; non deve essere usato come dato as-built o come numero reale di clienti. Se conosci il numero effettivo di unità, inseriscilo nel campo **Unità immobiliari totali**.

Nel pannello del PTE trovi il fabbricato associato, la domanda stimata, le porte utente dichiarate e l’eventuale deficit. La capacità minima di porte viene stimata come **una porta utente per ogni unità immobiliare**. Il valore **fibre equivalenti P2P** usa una fibra per UI solo come confronto punto-punto: non rappresenta il numero di fibre fisiche da predisporre a monte in una rete PON, dove gli splitter permettono di condividere la fibra fra più utenti. Se più PTE risultano associati allo stesso fabbricato, il programma segnala la situazione ma non ripartisce automaticamente gli appartamenti tra i PTE.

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

La vicinanza sulla mappa non crea automaticamente una relazione: bisogna registrarla esplicitamente. Le relazioni descrivono la connettività tra gli elementi del modello, ma non verificano la continuità fibra per fibra, le giunzioni effettive nel contenitore o la compatibilità tecnica dei componenti.

Per modellare una **giunzione ottica reale**, disegna ogni tratta come un Cavo ottico distinto e posiziona un **Giunto ottico** nel punto in cui le tratte si incontrano. Seleziona il primo cavo e crea **Giuntato a → Giunto ottico**; ripeti dal giunto verso ogni altro cavo che deve proseguire. Il giunto diventa un nodo passivo e bidirezionale di continuità: il percorso ottico può attraversare **cavo A → giunto → cavo B** senza trasformare i due cavi in un unico elemento. Le tratte mantengono geometrie, lunghezze e attributi indipendenti. Per rappresentare una continuità cartografica chiara, colloca il punto del giunto in corrispondenza dell'estremità delle tratte. Non usare **Alimenta** per simulare la fusione fisica dei cavi: Alimenta descrive la sequenza funzionale della rete; Giuntato a descrive la giunzione. Il giunto non è uno splitter né un gateway IP: è un punto passivo di transito ottico nel grafo del progetto.

Per l'esercitazione FTTH, la relazione **Alimenta** è direzionale: va impostata dall'elemento a monte verso quello a valle. I cavi devono essere modellati come elementi intermedi della catena, non soltanto come linee disegnate vicino ai nodi. La sequenza didattica richiesta è: OLT → cavo primario → armadio → splitter → cavo distribuzione → PTE/ROE → cavo derivazione → accesso edificio.

La scheda **Relazioni** elenca tutti i collegamenti del progetto e permette di eliminare una singola relazione con il comando **Elimina**. La rimozione non cancella i due elementi collegati: elimina soltanto quel collegamento. La stessa azione è disponibile accanto a ogni relazione nell'ispettore dell'elemento selezionato. Dopo la conferma, il punteggio e la verifica vengono aggiornati sul progetto corrente.

## 7. Esercitazione FTTH, punteggio e chilometraggi

Il comando **FTTH Planner** sovrapposto alla mappa apre la scheda dell'esercitazione. Prima di avviarla, inquadra sulla mappa il luogo in cui vuoi collocare la centrale: all'avvio, se nel progetto non esiste già un OLT, viene creato un nodo didattico **Centrale TLC / POP (OLT)** al centro della vista corrente. Il nodo è sintetico e non rappresenta una centrale reale o una posizione verificata.

L'esercitazione propone una topologia di riferimento a splitting distribuito, utile per imparare a modellare una catena FTTH. Non è l'unica architettura possibile: il profilo generico contempla anche splitting concentrato, punto-punto e architetture personalizzate. I dettagli effettivi dipendono dall'operatore, dal progetto e dalle specifiche dei componenti.

### Catena da realizzare

1. **Centrale OLT → cavo primario (feeder)**: dal menu **Aggiungi** scegli **Cavo ottico** (su desktop: **Inserisci infrastruttura → Cavo ottico**) e disegna la tratta. Seleziona la linea, apri **Dettagli → Attributi tecnici → Tipologia cavo** e scegli **Primario (feeder)**, poi premi **Salva proprietà**. Non esiste un pulsante Feeder separato perché il feeder è una funzione/categoria del Cavo ottico, non un diverso tipo di oggetto. Attenzione: un nuovo cavo parte dalla categoria **Distribuzione**, quindi va modificata esplicitamente.
2. **Cavo primario → armadio**: aggiungi un armadio di distribuzione.
3. **Armadio → splitter**: inserisci uno splitter passivo e scegli un rapporto valido, ad esempio 1:8 o 1:16.
4. **Splitter → cavo di distribuzione → PTE/ROE**: disegna il secondo tratto ottico e imposta *Tipologia cavo = Distribuzione*.
5. **PTE/ROE → cavo di derivazione → accesso edificio**: disegna il tratto finale e imposta *Tipologia cavo = Derivazione utente*. L'accesso edificio è un punto distinto dalla sagoma dell'edificio.

Per ogni passaggio funzionale seleziona il primo elemento, premi **Aggiungi relazione**, seleziona quello successivo e imposta **Alimenta**. Il verso è importante: l'alimentazione deve procedere dalla centrale verso l'utente. Quando una tratta è suddivisa in più cavi fisici, collega i segmenti attraverso un **Giunto ottico** usando **Giuntato a**: il percorso FTTH e la verifica della sequenza possono attraversare il giunto senza richiedere un collegamento Alimenta fra i segmenti. Se vuoi modellare la posa in infrastruttura civile, aggiungi un cavidotto e una relazione **Contiene** dal cavo al cavidotto. Un PCN è facoltativo nel modello generico: se lo inserisci, collegalo alla centrale OLT con **Connesso a**.

### Come viene calcolato il punteggio

Il punteggio è derivato dallo stato corrente del progetto. Il riquadro FTTH Planner mostra il totale con segno (per esempio **+35 PT** o **-10 PT**) e, subito sotto, l'ultima variazione registrata. Ogni variazione è visualizzata esplicitamente come **+XX PT** in verde oppure **-XX PT** in rosso. Gli obiettivi completati sono verdi e assegnano punti; gli errori tecnici e le violazioni del manuale sono rossi e applicano penalità. Gli obiettivi non ancora svolti rimangono in stato neutro e non sottraggono punti.

| Obiettivo | Punti |
|---|---:|
| Base stradale disponibile | +5 |
| Tratta primaria OLT → feeder → armadio | +20 |
| Tratta di distribuzione armadio → splitter → cavo → PTE | +20 |
| Derivazione PTE → drop → accesso edificio | +15 |
| Catena ottica completa fino all'edificio | +30 |
| Cavo associato a un cavidotto tramite Contiene | +5 |
| PCN collegato alla centrale OLT (facoltativo) | +5 |

Gli errori strutturali rilevati dal validatore (per esempio geometria non coerente, numero di fibre non valido, rapporto splitter non valido, riferimento interrotto o capacità superata) producono penalità, normalmente da **-10 a -15 punti**. Una relazione **Alimenta** che inverte il flusso oppure salta una tappa obbligatoria della sequenza produce **-10 punti**: nell'esercitazione ogni collegamento diretto deve rispettare la successione indicata nella catena. Ogni collegamento **Alimenta** correttamente orientato e tra due tappe consecutive assegna anche un bonus di conformità al manuale pari a **+5 punti**. Non basta quindi collegare nodi qualsiasi: l'ordine deve essere OLT → feeder → armadio → splitter → distribuzione → PTE → drop → accesso edificio.

Quando un errore viene corretto, la penalità attiva viene recuperata e viene assegnato un ulteriore **bonus correzione di +5 punti**. Se un obiettivo già completato o un collegamento conforme viene rimosso o modificato, il relativo punteggio viene sottratto. Il PCN è penalizzato solo dopo che è stato inserito e rimane non collegato; non è obbligatorio nei progetti che non lo prevedono.

Il riquadro sulla mappa mostra la variazione più recente; aprendo FTTH Planner trovi il registro dettagliato con il valore **+XX / -XX PT** e la motivazione. I suggerimenti operativi vengono aggiornati in base agli errori attivi e alla prossima tappa mancante: i suggerimenti di correzione hanno priorità. Il punteggio non è una certificazione: valuta soltanto le regole didattiche esplicitate qui e i controlli strutturali già implementati.

### Chilometraggi

Il riquadro FTTH Planner mostra la lunghezza delle **Strade** e dei **Cavi ottici**: per un montante 3D aggiunge allo sviluppo planimetrico anche la lunghezza verticale dichiarata nel profilo 'verticalProfile3D'. Nella scheda della missione è mostrato anche il totale dei **Percorsi cavidotto**. Le lunghezze planimetriche sono calcolate tra i vertici successivi delle LineString WGS84.

Le misure sono lunghezze cartografiche stimate: per i cavi 2D non includono risalite verticali non modellate; i montanti creati nella camera 3D contribuiscono con la loro quota verticale dichiarata. Non includono scorte, riserve, curve non rilevate o maggiorazioni di posa. Non sono quindi una distinta di acquisto né una misura as-built. Se carichi lo scenario Palermo, il chilometraggio stradale comprende tutte le geometrie stradali importate da OpenStreetMap presenti nel progetto.

Il collegamento **Manuale** nella barra superiore e il collegamento in questa scheda aprono il manuale completo.

**Riferimenti terminologici:** [Glossario Open Fiber](https://openfiber.it/glossario/) (PCN e Punto di Distribuzione); [Processo di cablaggio: OLT, PCN, POP e splitting](https://openfiber.it/media/news/termini-utili-processo-di-cablaggio/); [Notiziario Tecnico TIM – architetture ODN a splitter distribuiti e concentrati](https://www.gruppotim.it/it/newsroom/notiziario-tecnico-tim/Anno-2023/n1-2023/Sperimentazioni-25GS-PON-e-50G-PON.html).

## 8. Verifica, registro e geometrie

**Verifica** esegue controlli automatici sulla struttura del progetto, sulle geometrie, sulle relazioni e sull'inventario ottico. Le segnalazioni sono classificate in errori, avvisi e informazioni. Se una segnalazione è associata a un elemento, selezionandola il programma prova a portare quell'elemento in evidenza.

Il rapporto controlla il modello dati: non è un collaudo di campo e non certifica la conformità di una rete reale.

Il **Registro elementi** apre l'elenco di tutti gli oggetti con nome, tipo e stato. Da qui è possibile selezionare una riga per richiamare l'elemento sulla mappa o esportare l'elenco in CSV.

### Modificare le geometrie

1. Seleziona un elemento visibile sulla mappa.
2. Premi **Modifica geometria** nella barra comandi.
3. Trascina i vertici della linea o del poligono per modificarne il tracciato; per un punto, trascina il simbolo.
4. Premi nuovamente **Modifica geometria** per uscire dalla modalità.
5. Usa **↶ Annulla** o **↷ Ripristina** per annullare/ripetere una modifica geometrica.

La modifica agisce sull'elemento selezionato. Le geometrie vengono aggiornate nel progetto e salvate in IndexedDB. Lo snap usa gli elementi di riferimento visibili (cavi, cavidotti e camerette); non effettua automaticamente una connessione logica tra gli oggetti.

### Computo materiali e lunghezze

Apri **Computo materiali e lunghezze** nel pannello progetto. Il report riassume:
- lunghezza planimetrica complessiva di strade, cavi e cavidotti;
- tratte cavo raggruppate per categoria e numero fibre;
- fibre-km, cioè lunghezza del cavo moltiplicata per il numero fibre dichiarato;
- cavidotti raggruppati per materiale e diametro;
- conteggi di camerette, giunti, splitter e PTE.

Le lunghezze sono calcolate tra i vertici consecutivi delle geometrie. Il computo è preliminare: non include riserve, scorte, sfridi, risalite verticali o maggiorazioni di posa.

### Inventario di fibre e porte

Apri **Inventario fibre e porte**. Ogni cavo genera una fibra per ogni numero indicato nell'attributo fiberCount; ogni fibra ha un'estremità **A** e una **B**. OLT, splitter e PTE generano porte in base agli attributi rispettivi:
- OLT: porte PON;
- splitter: un ingresso e un'uscita per ogni ramo del rapporto (per esempio 1:8);
- PTE: porte utente.

Il pannello permette di collegare due terminazioni o porte con **Giunzione / fusione**, **Connettore**, **Permutazione / patch** o **Alimentazione direzionale**. Per una linea continua, registra tutti i collegamenti in sequenza: porta PON OLT → estremità della fibra feeder → ingresso splitter → uscita splitter → fibra distribuzione → porta utente PTE. Lo splitter inoltra il percorso dal proprio ingresso verso le uscite. Le porte/fibre in eccesso rispetto agli attributi correnti vengono disattivate, non cancellate automaticamente.

### Budget ottico OLT → PTE

Apri **Budget ottico OLT → PTE**, seleziona una centrale e un PTE, quindi premi **Calcola budget**. Il motore cerca prima un percorso fibra-per-fibra tra le porte PON e le porte utente. Se non trova una tratta di porte completa, usa il grafo degli apparati quando possibile e lo indica nel risultato.

Il budget somma attenuazione per lunghezza, perdite per giunzioni, connettori e splitter. Il profilo caricato è il file **profiles/generic-ftth.json** e contiene valori **dimostrativi**, non specifiche di operatore, produttore o classe PON. La soglia è solo un riferimento didattico: sostituiscila con dati reali prima di qualsiasi valutazione tecnica.

### Simulare il taglio di un cavo

Apri **Simula taglio di un cavo**, scegli una tratta e avvia la simulazione. Il sistema esclude il cavo scelto e confronta i PTE raggiungibili prima e dopo il guasto:
- sul grafo degli apparati, usa le relazioni **Alimenta** e **Termina in**;
- sul grafo fibra-per-fibra, se i collegamenti tra porte e terminazioni sono presenti, cerca quali porte PTE perdono il percorso da una porta PON OLT.

Gli edifici vengono indicati come coinvolti soltanto se esiste un percorso esplicito PTE → edificio con relazione **Serve**. Se questa relazione non è stata inserita, l'applicazione dichiara che la copertura degli edifici non è determinabile, invece di indovinarla.

## 9. Importazione OpenStreetMap e cartografia

Il comando **Rileva edifici + strade (OSM)** interroga Overpass usando l’estensione geografica corrente della mappa. Importa le impronte degli edifici (`building`) e le strade (`highway`) mappate nell’area inquadrata. Il rilevamento usa i poligoni OpenStreetMap, non interpreta immagini satellitari e non può trovare costruzioni che non sono presenti nella cartografia.

L'area massima è limitata a 0,06° per asse; se il riquadro è troppo esteso, aumenta lo zoom e riprova. Ogni endpoint Overpass ha un timeout indipendente e il secondo server viene tentato dopo il timeout del primo. Gli oggetti vengono aggiunti alle geometrie del progetto e marcati come dati OSM non verificati sul campo. Quando selezioni un PTE, il programma cerca automaticamente la sagoma che lo contiene; se il punto è appena fuori dal perimetro, accetta la sagoma più vicina entro 15 m e segnala che l’associazione va verificata.

La cartografia di sfondo e gli elementi del progetto sono distinti: la cartografia OSM/Esri viene visualizzata da servizi online; gli elementi, le fibre e le relazioni vengono salvati nel progetto locale; la mappa di sfondo non viene incorporata nel JSON.

## 10. Progetti, importazione ed esportazione

Fiber-Connect salva i progetti nel database **IndexedDB** del browser corrente. Non c'è sincronizzazione automatica tra browser o dispositivi.

- **Progetti** mostra l'elenco dei progetti salvati in questo browser e permette di aprirli o eliminarli.
- **Nuovo** crea un progetto vuoto.
- **Importa** accetta un file JSON prodotto da Fiber-Connect, con schema attualmente supportato versione 1.
- Se il JSON importato contiene un ID già presente, il programma propone **Importa come copia** (nuovo ID), **Sostituisci progetto locale** (solo dopo conferma) o **Annulla**.
- **Esporta** produce il progetto JSON completo, comprese geometrie, relazioni, fibre e porte.
- **Registro CSV** esporta le righe degli elementi. I campi di testo che iniziano con caratteri interpretabili come formule vengono prefissati con apostrofo per ridurre il rischio di esecuzione in fogli di calcolo.

Per trasferire un lavoro su un altro dispositivo, esporta il JSON e poi importalo sul dispositivo di destinazione. È consigliabile conservare copie di sicurezza periodiche. I progetti rimangono nel browser corrente fino alla cancellazione esplicita o alla rimozione dei dati del browser.

## 11. Limiti attuali

- Non è ancora disponibile l'importazione diretta di GeoJSON, Shapefile, GeoPackage o immagini georeferenziate.
- Non è disponibile il calcolo automatico dell'occupazione fisica dei cavidotti basato su diametri reali, raggi di curvatura o coefficienti di riempimento.
- Il computo materiali non include scorte, sfridi, riserve, giunzioni di riserva, risalite o maggiorazioni di posa.
- Il budget ottico usa valori didattici generici; non sostituisce un budget di progetto basato su componenti, lunghezze misurate e limiti di apparato verificati.
- La simulazione di guasto riflette soltanto gli elementi e le relazioni inseriti. Per individuare gli edifici coinvolti occorre definire anche le relazioni **Serve** tra PTE e accessi/sagome edificio.
- Non sono implementati collaudo, certificazione, autorizzazioni, gestione permessi di scavo o verifica sul campo.
- Le geometrie OSM e la vista satellitare sono fonti cartografiche, non rilievi certificati.

Per le aree diverse da quella inquadrata puoi usare l'importazione OSM dell'area visibile oppure disegnare manualmente gli elementi sulla cartografia di sfondo. Altri formati GIS non sono ancora importabili.

## 12. Dati, fonti e responsabilità

Le geometrie OpenStreetMap sono soggette alla licenza ODbL e richiedono l'attribuzione ai contributori. Le mappe di sfondo e le immagini satellitari sono servizi esterni soggetti ai rispettivi termini e limiti di utilizzo.

Prima di usare una geometria per lavori reali, verifica posizione, quote, accessi, proprietà, vincoli, disponibilità dei sottoservizi e autorizzazioni tramite rilievi e fonti appropriate. Fiber-Connect è un prototipo di pianificazione e non certifica la correttezza dei dati inseriti.
