# Lupus Online — V16

Web app multiplayer realtime per la variante personalizzata di Lupus in Fabula.

## Cosa cambia in questa versione
- Ogni giocatore vivo può inviare **una sola azione per notte**.
- Si seleziona il bersaglio e poi si preme **Invia**.
- Dopo l'invio l'azione è bloccata e non può essere cambiata.
- Quando tutti i giocatori chiamati ad agire hanno inviato, la notte si chiude automaticamente e sorge il sole; un Baron Samedi morto ma ancora dotato del potere partecipa come Fantasma.
- Contadini, Giullare e ruoli senza un'azione disponibile usano **Invia · Dormi** per dichiararsi pronti.
- Gli Innamorati sono due ruoli autonomi e occupano due posti distinti: non possono avere contemporaneamente il ruolo di Lupo, Contadino o un altro ruolo speciale.
- Quando entrambi gli Innamorati sono vivi, scegliere dove dormire è la loro unica azione notturna.
- Gli esiti del mattino sono mostrati con una schermata grafica dedicata; la vecchia cronaca è stata rimossa.
- Durante il giorno tutti i testi e i comandi di votazione sono centrati.
- Ogni giocatore può votare un nome oppure scegliere **Nessuno**; quando tutti i vivi hanno inviato, la votazione termina automaticamente. L'host non dispone più di un comando per chiuderla.
- La stanza include una chat condivisa con invio tramite pulsante o tasto Invio.
- Su desktop la chat resta sempre visibile nella colonna destra. I vivi vedono soltanto i messaggi dei vivi; i morti vedono sia il canale dei vivi sia quello dei morti, ma scrivono esclusivamente agli altri morti.
- **Restart** avvia una nuova partita con assegnazione casuale dei ruoli quando tutti i giocatori connessi hanno confermato e ne sono rimasti almeno 5; Lupi e Contadini vengono ricalcolati sul nuovo totale. **Nuovo gioco** lascia la stanza e torna alla home.
- L'elenco dei soli giocatori vivi è visibile nella colonna sinistra e sopra la carta del ruolo viene mostrato in evidenza il nickname del proprietario.
- Su telefono la chat è nascosta durante il gioco: si apre dal pulsante messaggio e si chiude con il tasto ×.
- La risoluzione della votazione mostra sempre chi è stato eliminato oppure segnala esplicitamente la parità/assenza di eliminazioni.
- L'esito della votazione resta visibile anche nella fase successiva, con il nome dell'eliminato oppure il messaggio che nessuno è stato eliminato.
- Ogni giocatore deve confermare **Restart**: un contatore mostra le conferme e la partita riparte solo quando tutti i connessi hanno accettato e sono almeno 5.
- La chat usa nuovamente il metodo stabile della V4: i messaggi sono inclusi nello stato principale personalizzato inviato a ciascun giocatore, preservando la distinzione tra chat dei vivi e dei morti.
- Il flusso multiplayer completo chat → notte → votazione → fine partita → consenso Restart → nuova assegnazione dei ruoli è verificato con cinque connessioni realtime.
- Codici, ruoli, Innamorati e spareggi casuali usano il generatore crittograficamente sicuro di Node. Al Restart l'intera assegnazione non può restare identica alla partita precedente.
- La colonna sinistra mostra tutti i giocatori: pallino verde se vivi e rosso se morti.
- Su mobile anche l'elenco giocatori è un pannello separato, apribile e chiudibile dal pulsante 👥.
- Il pulsante **Exit** rimuove il giocatore dalla partita e avvisa gli altri. Voti e azioni rivolti a chi esce vengono annullati e possono essere scelti nuovamente; le condizioni di vittoria vengono ricalcolate subito.
- La chat usa esclusivamente e integralmente il metodo della V9, senza aggiornamenti client aggiuntivi.
- A partita conclusa sono consentiti nuovi ingressi soltanto nei posti rimasti liberi rispetto alla capienza dei ruoli; raggiunto il limite, il server risponde **Stanza piena**. I nuovi arrivati ricevono il ruolo al Restart successivo.
- Se si libera un posto durante una partita in corso, un nuovo giocatore può entrare come spettatore in attesa e riceverà il ruolo al Restart successivo.
- La cache dei file frontend è disattivata e gli asset usano un identificatore di versione, evitando che il browser continui a eseguire vecchie copie di `app.js`.
- Verificati 1.000 invii chat consecutivi, ingresso durante la partita, capienza piena e Restart; verificata anche la visibilità reale dei messaggi nel DOM di due browser.
- Tutte le carte hanno artwork SVG coordinati ad alta definizione, cornici luminose specifiche per ruolo, aura animata e targhetta illustrata.
- Aggiunti come ruoli giocabili Mitomane, Baron Samedi, Archivista, Giudice, Lupo Alfa, Lupo Solitario, Maschera e Maledetto, ognuno con carta SVG e potere completo.

## Configurazione della stanza
Quando l'host crea la stanza può scegliere:
- numero di Lupi normali (0–5);
- numero di Contadini (0–12);
- Veggente sì/no;
- Guardia sì/no;
- Medium sì/no;
- Giullare sì/no;
- Mitomane, Baron Samedi, Archivista, Giudice, Maschera e Maledetto sì/no;
- Lupo Alfa e Lupo Solitario sì/no: sono Lupi extra, aggiungono un posto ciascuno e contano nel limite totale dei Lupi;
- 2 Innamorati sì/no (se attivi occupano esattamente 2 posti distinti).

La selezione è presentata come un rullino di carte: le frecce, i pallini, i tasti freccia della tastiera o lo scorrimento col dito permettono di passare da un ruolo all'altro. Le carte di Lupo e Contadino contengono il selettore della quantità; tutte le altre permettono di attivare o disattivare il ruolo. La scheda **Istruzioni ruoli** resta disponibile separatamente.

La capienza della stanza è esattamente la somma di Lupi, Contadini, ruoli speciali e dei 2 Innamorati, quando attivi. Per esempio, 1 Lupo + 2 Contadini + 2 Innamorati forma una stanza da 5 giocatori diversi. Quando tutti i posti sono occupati, ulteriori ingressi ricevono il messaggio **Stanza piena**.

Il numero totale consentito di ruoli-Lupo è calcolato come `floor(giocatori / 5)`, con un minimo di 1. Contano insieme Lupi normali, Lupo Alfa e Lupo Solitario: da 5 a 9 giocatori è permesso un solo Lupo complessivo, da 10 a 14 ne sono permessi 2, da 15 a 19 ne sono permessi 3. Per questo è possibile scegliere 0 Lupi normali quando l'unico posto da Lupo è occupato da Alfa o Solitario. Una configurazione diversa viene bloccata con un messaggio chiaro.

## Ruoli
- Lupo Mannaro
- Contadino
- Veggente
- Guardia
- Medium
- Giullare
- Mitomane
- Baron Samedi
- Archivista
- Giudice
- Lupo Alfa (Lupo extra)
- Lupo Solitario (Lupo extra)
- Maschera
- Maledetto
- Innamorato × 2 (due ruoli autonomi assegnati a due giocatori diversi)

## Regole dei ruoli extra
- **Mitomane:** sceglie una persona e diventa Veggente se copia il Veggente, Lupo se copia qualsiasi tipo di Lupo, altrimenti Contadino.
- **Baron Samedi:** una volta per partita riporta in vita un morto; se è già morto continua ad agire durante la notte come Fantasma e può anche riportare in vita sé stesso.
- **Archivista:** una volta sceglie due giocatori e riceve soltanto l'esito “fazioni uguali” oppure “fazioni differenti”.
- **Giudice:** durante il giorno può preparare una sola ripetizione. Se il candidato più votato non è il Giudice, il verdetto viene annullato, quel candidato viene escluso e tutti votano di nuovo. Se il candidato è il Giudice, il potere non può salvarlo.
- **Lupo Alfa:** una volta rende l'attacco del branco inarrestabile; la Guardia viene ignorata quella notte.
- **Lupo Solitario:** vede tutti i Lupi, mentre il branco non vede lui. Una volta può sostituire segretamente il bersaglio scelto dal branco.
- **Maschera:** la prima notte sceglie un altro giocatore e vince se quell'obiettivo viene eliminato dal voto mentre la Maschera è ancora viva.
- **Maledetto:** il primo attacco non lo uccide. Rimane umano durante il giorno e viene trasformato e mostrato al branco soltanto all'inizio della notte successiva.

## Regola speciale degli Innamorati
Ogni notte i due Innamorati scelgono una delle loro due case in cui dormire insieme.
- Sono sempre due giocatori distinti e non possiedono nessun altro ruolo.
- Devono inviare la stessa casa.
- Se uno ha già inviato una casa e l'altro prova a inviarne una diversa, il secondo invio viene rifiutato e deve scegliere la stessa casa.
- Se i Lupi attaccano la casa in cui stanno dormendo entrambi, muoiono entrambi.
- Se i Lupi attaccano la casa rimasta vuota, non muore nessuno.
- Se la Guardia protegge la casa in cui dormono e i Lupi la attaccano, entrambi sopravvivono.
- Se uno dei due viene eliminato di giorno, l'altro non muore automaticamente.

## Carte illustrate
Le carte dei ruoli sono incluse in `public/assets/` come SVG locali. Non richiedono immagini o servizi esterni.

## Avvio su Windows PowerShell
Se PowerShell blocca `npm.ps1`, usa direttamente:

```powershell
npm.cmd install
npm.cmd start
```

Poi apri:

```text
http://localhost:3000
```

In alternativa puoi usare Prompt dei comandi (cmd) e lanciare normalmente `npm install` e `npm start`.

## Test multiplayer
Per testare in locale puoi aprire più schede/browser. Per giocare da telefoni diversi serve pubblicare l'app online oppure esporre il server sulla stessa rete locale.

## Pubblicazione
Il progetto usa Node.js + Express + Socket.IO e include `render.yaml` e `Dockerfile`.
