# Guida rapida — usare Fiber-Connect

Questa guida descrive le funzioni realmente disponibili nella versione corrente. In particolare, distingue la cartografia di sfondo dai dati vettoriali del progetto: **non sono la stessa cosa**.

## 1. Aprire un progetto e capire la mappa

Apri Fiber-Connect in un browser con connessione Internet. Il progetto viene salvato nel database locale IndexedDB del browser.

La cartografia di sfondo viene caricata automaticamente:
- **Mappa stradale**: tile OpenStreetMap.
- **Satellite**: Esri World Imagery, attivabile con il pulsante *Satellite* in alto a destra.

Non devi scaricare o caricare un'immagine per vedere queste mappe. Sono servizi online; senza connessione la cartografia può non apparire. La vista di sfondo non viene copiata nel file del progetto.

## 2. Importare OpenStreetMap nell'area visibile

Inquadra sulla mappa la zona che vuoi importare, quindi apri il pannello *Progetto* e premi **Rileva edifici + strade (OSM)**. L'applicazione prende il riquadro geografico corrente (extent della vista), interroga Overpass e importa:
- edifici OSM come poligoni *Sagoma edificio*;
- strade OSM come linee *Strada*.

Non è un caricamento di un'immagine: vengono importati oggetti vettoriali che puoi selezionare e modificare. Il riquadro è limitato a 0,06° per asse; se compare un avviso di area troppo estesa, aumenta lo zoom e riprova. Se il primo endpoint Overpass va in timeout, l'app prova il secondo server con un timeout indipendente.

Le geometrie OSM non sono un rilievo certificato. Verifica confini, accessi, posizioni e condizioni sul campo prima di usarle per un progetto esecutivo.

### Creare un montante ottico in 3D

1. Disegna o importa una **Sagoma edificio** e controlla i campi **Numero piani** e **Altezza**.
2. Seleziona la sagoma e premi **3D** sulla mappa.
3. Premi **Aggiungi passaggio al piano successivo** per estendere il cavo un livello per volta.
4. Premi **Salva Cavo ottico 3D**. Tornando alla mappa, il montante è un normale Cavo ottico 2D; selezionandolo puoi riaprire la camera per visualizzarne il profilo.

La vista 3D usa un'altezza stimata di 3 m per piano quando manca uno dei due dati verticali; segnala le stime. Se mancano sia piani sia altezza, inserisci prima almeno uno di questi valori. La geometria cartografica è la proiezione in pianta, mentre quote e livelli restano in 'verticalProfile3D'. Il modello non ricostruisce vani scala o cavedi interni.

### Stimare le porte del PTE in base al fabbricato

Dopo aver importato gli edifici OSM, seleziona un PTE: Fiber-Connect cerca la sagoma che lo contiene oppure quella più vicina entro 15 m. Seleziona poi la sagoma associata e inserisci il numero di piani e le UI per piano; il pulsante **🎲 Randomizza unità** può generare una simulazione. Tornando sul PTE, vedrai le porte utente necessarie confrontate con quelle dichiarate. Per dati reali, sostituisci sempre la simulazione con il numero di unità rilevato.

## 3. Disegnare una rete o un'area

Apri *Aggiungi* nella barra inferiore dello smartphone. Su desktop, usa la sezione *Inserisci infrastruttura* del pannello sinistro.

Scegli una categoria:
- **Oggetti puntuali**: Cameretta, Armadio, Accesso edificio, Palo, Giunto ottico, Splitter, PTE/ROE e OLT/POP. Dopo aver scelto l'oggetto, tocca/clicca sulla mappa. Lo snap può agganciare punti e vertici a cavi, cavidotti e camerette visibili.
- **Strada**: compare un mirino fisso al centro. Trascina la cartografia per allineare il punto desiderato al mirino, poi tocca/clicca la mappa: viene aggiunto un vertice (A, B, C…). Ripeti senza premere altri pulsanti; il percorso provvisorio collega già tutti i punti e il contatore mostra quanti vertici hai inserito. Quando hai finito, premi *Termina* una sola volta: i punti vengono salvati come un'unica strada continua.
- **Percorso cavidotto** e **Cavo ottico**: tocca/clicca i punti del tracciato; servono almeno due punti. Mentre disegni un **Cavo ottico**, *↶ Indietro* rimuove l'ultimo vertice inserito. Chiudi con *Termina* nel banner del disegno o con doppio clic.
- **Poligono**: Sagoma edificio. Tocca/clicca almeno tre vertici del contorno e chiudi con *Termina* o doppio clic.

Durante il disegno di punti e linee, lo snap usa cavi, cavidotti e camerette visibili: allinea i vertici in modo più preciso, ma non crea da solo relazioni di rete. Per modificare una geometria già disegnata, selezionala e attiva **Modifica geometria**; trascina i vertici e usa **Annulla / Ripristina** per la cronologia della sessione. Per spostare la mappa fuori da una modalità di disegno usa *Sposta* nella barra degli strumenti superiore. Per selezionare un elemento usa *Seleziona*.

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

## 5. Computo, fibre, budget e guasti

Nel pannello *Progetto* trovi quattro strumenti aggiuntivi:
- **Computo materiali e lunghezze**: lunghezze planimetriche di strade, cavi e cavidotti; quantità di cavi, fibre-km e conteggio di apparati. Le quantità sono geometriche nette, senza scorte o sfridi.
- **Inventario fibre e porte**: genera le fibre A/B dei cavi e le porte PON OLT, ingresso/uscite splitter e porte utente PTE. Registra le connessioni fra terminazioni e porte (fusione, connettore, patch o alimentazione).
- **Budget ottico OLT → PTE**: seleziona una centrale e un PTE; il calcolo usa prima i collegamenti fibra-per-fibra e, se non esistono, segnala la stima basata sul grafo degli apparati. Il profilo generico è didattico, non una specifica di operatore.
- **Simula taglio di un cavo**: confronta i PTE raggiungibili prima e dopo l'interruzione; l'analisi fibra-per-fibra richiede i collegamenti effettivi tra porte e terminazioni. Gli edifici vengono indicati solo quando esiste una relazione esplicita PTE → edificio con **Serve**.

I progetti salvati possono essere riaperti dal pulsante **Progetti**. Durante l'importazione di un JSON con ID già presente, scegli se importare come copia, sostituire esplicitamente il progetto locale o annullare.

## 6. Importare ed esportare un progetto

Il pulsante *Importa* apre un file picker che accetta **un progetto Fiber-Connect in JSON** (schema versione 1), precedentemente esportato dall'applicazione. Non è un importatore di mappe.

Il pulsante *Esporta* salva il progetto completo in JSON. *Registro CSV* salva l'elenco degli elementi e le rispettive geometrie/attributi in CSV.

I dati restano nel browser corrente finché non esporti una copia. Per trasferirli su un altro dispositivo, esporta il progetto JSON e poi importalo lì.

## 7. Dati cartografici e importazioni

Per importare un'altra zona non devi usare lo scenario di Palermo: porta la mappa sull'area desiderata e usa **Rileva edifici + strade (OSM)**. La richiesta include strade ed edifici OSM nel riquadro attualmente inquadrato, entro il limite geografico indicato nell'interfaccia.

Fonti utili per verificare e preparare dati:
- **OpenStreetMap / Overpass Turbo**: consente di esplorare gli oggetti cartografici e controllare i tag disponibili.
- **Geofabrik**: fornisce estratti regionali OSM per attività GIS esterne.

I file GeoJSON, Shapefile e GeoPackage non sono ancora importabili direttamente come progetti. L'importazione OSM nell'area visibile è il percorso supportato per acquisire nuove strade e sagome; per altre fonti o formati GIS occorre ancora disegnare manualmente gli elementi o prepararli esternamente.

Non usare screenshot di Google Maps o di altri servizi come se fossero dati vettoriali, e non copiare geometrie da cartografie protette dentro OpenStreetMap senza autorizzazione.

## 8. Licenze e limiti

I dati OpenStreetMap sono distribuiti con licenza ODbL e richiedono attribuzione a OpenStreetMap e ai suoi contributori. I tile pubblici OSM sono un servizio best-effort, non un servizio con garanzia di disponibilità; non vanno scaricati in massa o pre-caricati. Anche Esri World Imagery è soggetto alle condizioni del relativo servizio.

Fiber-Connect è un prototipo di pianificazione. Le geometrie cartografiche non sostituiscono rilievi sul campo, dati catastali ufficiali o verifiche tecniche e autorizzative.
