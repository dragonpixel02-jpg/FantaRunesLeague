# Fanta Riftbound

Lega fantasy per Riftbound con 19 giocatori, formazione da tre, capitano ×2 e classifica dopo la chiusura delle iscrizioni. Le squadre sono salvate per ID Discord in Redis.

## GitHub e Vercel

1. Carica i file in un repository GitHub e importalo in Vercel. Il progetto usa la configurazione inclusa e Node 24.
2. Crea un’app nel Discord Developer Portal. In OAuth2 registra come redirect l’URL di produzione seguito da `/api/auth?action=callback`.
3. Crea un database Redis Upstash. In Vercel imposta le variabili elencate in `.env.example`. Usa il dominio di produzione in `APP_URL` e un segreto casuale ottenuto con `openssl rand -hex 32` in `SESSION_SECRET`. Conserva i segreti nelle variabili di Vercel.
4. Ridistribuisci dopo aver configurato le variabili e prova un accesso Discord e il salvataggio di una squadra.

## Edizione e punteggi

Modifica `public/league.json`. Imposta `closesAt` con una data ISO 8601 completa di fuso orario per chiudere le iscrizioni. Le chiavi di `scores` sono le posizioni dei giocatori nella lista a partire da 1. I valori sono i punti inseriti dall’organizzatore. Dopo la chiusura, la classifica mostra il nome Discord delle squadre e il loro totale. Per una nuova edizione usa un nuovo `event.id`. Mantieni l’ordine dei giocatori durante l’edizione perché le formazioni sono salvate tramite la loro posizione.

## Verifica locale

Esegui `npm test`. Per avviare sito e API usa `vercel dev`.

## Squadre e amministrazione

La pagina Squadre mostra pubblicamente le formazioni salvate e il totale.
Gli utenti Discord con username esatti `tigerdeath` e `giobbe` vedono la pagina Admin. Possono creare eventi, aggiungere giocatori alla rosa
e assegnare un piazzamento per giocatore in ciascun evento. Per usare identificativi immutabili, imposta
`DISCORD_ADMIN_IDS` con i due ID Discord separati da virgola. Dopo questa
configurazione l'autorizzazione usa esclusivamente gli ID.

I piazzamenti salvati da un admin aggiornano la classifica. Ogni piazzamento
sostituisce il precedente per quello stesso evento. I punti degli eventi si sommano
e il moltiplicatore del capitano si applica al totale.
Gli amministratori già autenticati devono uscire e rientrare una volta per
aggiornare la sessione con lo username Discord.

Gli eventi bonus assegnano un numero di punti personalizzato a ogni giocatore selezionato. Cambiare il valore aggiorna tutte le assegnazioni esistenti. Rimuovere il bonus elimina i punti corrispondenti. I piazzamenti già registrati restano validi.
