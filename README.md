# Serata Quiz

Quiz a squadre in tempo reale: l'host proietta la partita su uno schermo grande, le squadre rispondono dal telefono.

## Architettura

- **Next.js 16** (App Router) servito da un **custom server** (`server.ts`) che ospita anche **Socket.io**.
- **Firestore** (firebase-admin) per utenti, archivio domande e storico partite. **NextAuth v5** (JWT) per il login degli host.
- **Stato della partita in memoria** (`src/lib/socket/game-manager.ts`). La logica di gioco è una macchina a stati pura e testata (`src/lib/socket/game-engine.ts`).
  Firestore viene scritto in background ("write-behind") e serve a riprendere le partite dopo un riavvio.

## Sviluppo

```bash
npm install
npm run dev      # custom server + Socket.io su http://localhost:3000
npm test         # Vitest: motore di gioco, server socket (integrazione), API helpers
npm run lint
npm run build
```

Variabili d'ambiente (`.env.local` in sviluppo; in produzione le fornisce la piattaforma):

| Variabile | Uso |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | JSON del service account Firebase. Su Cloud Run non serve: il servizio usa la propria identità (Application Default Credentials) |
| `AUTH_SECRET` (o `NEXTAUTH_SECRET`) | Segreto NextAuth; il server socket lo usa per riconoscere l'host dal cookie di sessione |
| `NEXTAUTH_URL` | URL pubblico (usato per il QR code) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE` | Email di verifica e reset password |
| `NEXT_PUBLIC_ADSENSE_CLIENT_ID`, `NEXT_PUBLIC_ADSENSE_SLOT_ID` | Opzionali, banner AdSense |

## Deploy su Google Cloud Run

L'app gira su Cloud Run **nello stesso progetto Google del Firebase**: così accede a Firestore con l'identità del servizio, senza chiavi JSON.

### Prerequisiti (una volta)

1. Il progetto Firebase deve essere sul piano **Blaze** (fatturazione attiva: Cloud Run lo richiede).
   Con l'uso di qualche serata al mese si resta nel free tier di Cloud Run e di Firestore.
2. Consigliato: un **budget alert** (es. 1 €) in *Fatturazione → Budget e avvisi*, così ogni costo inatteso arriva per email.
3. Esegui i comandi da **Cloud Shell** (console.cloud.google.com, icona del terminale): ha già `gcloud`, `git` e `bash`.
4. Scegli una region vicina alla location di Firestore (*Firestore → Impostazioni*); con `eur3` va bene `europe-west1`.

### Setup iniziale (una volta)

```bash
git clone <repo> && cd serata-quiz
PROJECT_ID=<id-progetto-firebase> REGION=europe-west1 \
AUTH_SECRET='<segreto attuale, per non disconnettere gli host>' \
SMTP_PASS='<password smtp>' \
scripts/setup-cloud-run.sh
```

Lo script abilita le API e crea:
- il repository delle immagini, con pulizia automatica che tiene le ultime 2;
- un service account con il solo ruolo `roles/datastore.user`;
- un service account `serata-quiz-deploy` per il deploy automatico (vedi sotto);
- i secret `serata-auth-secret` e `serata-smtp-pass` in Secret Manager.

### Deploy

```bash
PROJECT_ID=<id-progetto-firebase> REGION=europe-west1 \
SMTP_HOST=smtp.example.com SMTP_USER=quiz@example.com SMTP_FROM='Serata Quiz <quiz@example.com>' \
scripts/deploy-cloud-run.sh
```

Lo script costruisce l'immagine con Cloud Build (`cloudbuild.yaml`, `Dockerfile`) e la pubblica su Cloud Run.
Al primo deploy imposta `NEXTAUTH_URL` sull'URL del servizio. Con un dominio personalizzato passa `APP_URL=https://...`.
Gli ID AdSense (`NEXT_PUBLIC_ADSENSE_*`) vanno passati allo script, perché finiscono nel bundle in fase di build.

### Deploy automatico a ogni merge su `main`

Un trigger di Cloud Build esegue `cloudbuild-deploy.yaml` a ogni push su `main`: costruisce l'immagine (taggata con il commit) e la pubblica con le stesse impostazioni dello script.
Prima del build controlla `/api/health`: **se ci sono telefoni o schermi host connessi si ferma**, per non spezzare una serata in corso.
Variabili d'ambiente e secret già presenti sul servizio (`NEXTAUTH_URL`, `SMTP_*`, `AUTH_SECRET`) restano invariati.

Configurazione (una volta, dalla console):

1. Rilancia `scripts/setup-cloud-run.sh` (è idempotente): crea il service account `serata-quiz-deploy` con i soli permessi per il deploy.
2. *Cloud Build → Repository* → collega GitHub nella region del servizio (es. `europe-west1`), installa l'app Google Cloud Build sul repo `serata-quiz` e collegalo.
3. *Cloud Build → Trigger → Crea trigger*:
   - region: la stessa del passo 2; evento: **push su un ramo**, ramo `^main$`;
   - configurazione: **file di configurazione Cloud Build**, percorso `cloudbuild-deploy.yaml`;
   - variabili di sostituzione: `_ADSENSE_CLIENT_ID` e `_ADSENSE_SLOT_ID` (gli ID AdSense; senza, i banner spariscono); `_REGION` solo se non è `europe-west1`;
   - service account: `serata-quiz-deploy@<id-progetto>.iam.gserviceaccount.com`.
4. Prova con **Esegui** sul trigger e controlla il risultato in *Cloud Build → Cronologia*.

Se il controllo blocca un deploy, rilancia il build dalla cronologia a serata finita, oppure esegui il trigger con `_FORCE_DEPLOY=true`.
Cloud Build non manda email per i build falliti: dai un'occhiata alla cronologia dopo un merge.

### Impostazioni del servizio (e perché)

| Impostazione | Motivo |
|---|---|
| `--max-instances=1` | Lo stato delle partite vive nella memoria di **una sola istanza** |
| `--min-instances=0`, `--cpu-throttling` | Si paga solo mentre qualcuno è connesso; tra una serata e l'altra il servizio si spegne. La partita riprende comunque da Firestore |
| `--concurrency=1000` | Ogni telefono connesso è una richiesta aperta (il default è 80) |
| `--timeout=3600` | Le WebSocket durano al massimo 60 minuti, poi i client si riconnettono da soli (il default è 5 minuti) |
| `--cpu-boost`, 1 vCPU, 512 MiB | Avvio a freddo più rapido; il server usa circa 130 MB |

### Da sapere

- **Non fare deploy durante una serata.** Cloud Run lascia le connessioni aperte sulla vecchia revisione e manda le nuove alla nuova: la partita in corso si dividerebbe tra due istanze.
- Il primo accesso dopo un periodo di inattività richiede qualche secondo (avvio a freddo): apri la pagina host un paio di minuti prima della serata.
- **Health check:** `GET /api/health` restituisce `{ ok, uptime, activeGames, connections }`. Non usare `/healthz`: Cloud Run riserva alcuni path che finiscono in "z".
- **Riavvii:** su `SIGTERM` il server avvisa i client, completa le scritture in sospeso e chiude.
  Le partite riprendono dalla schermata risultati, e i giocatori rientrano nella squadra con il token salvato sul telefono.
- Gli indici Firestore richiesti sono quelli già usati dalla dashboard (`games`: `hostId` + `createdAt desc`).
- Log: *Cloud Run → serata-quiz → Log*, oppure `gcloud run services logs read serata-quiz --region=europe-west1`.

## Immagini delle categorie

Le animazioni stanno in `public/categories/*.webp` (WebP animato 224×224, ~150–500 KB l'uno).
Per aggiungerne una partendo da APNG/GIF/MP4 (serve ffmpeg con libwebp):

```bash
scripts/optimize-category-image.sh percorso/animazione.apng
```

Poi va registrata in `src/lib/category-images.ts`; un test verifica che ogni file referenziato esista.
