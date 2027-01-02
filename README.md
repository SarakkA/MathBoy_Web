# MathBoy – versione browser

Porting graduale di MathBoy (gioco desktop in Python + pygame) nel browser, con [Phaser 3](https://phaser.io).
Non c'è nessun build step e nessuna dipendenza da installare: sono moduli JavaScript serviti così come sono.

**Stato attuale:**
- intro con nome e scelta tra i tre personaggi, poi il menu principale;
- tutti e cinque i mondi della storia, 3 stanze ciascuno:
  - Z e Q: numeri interi e frazioni, carica per × e ÷;
  - Z[x] e Q[x]: polinomi di primo grado da portare a "x". Q[x] è diverso dal desktop: ogni stanza ha una finestra di colpi minimi (1–3, 2–4, 3–5) e arrivano i polinomi con le **parentesi**, `2(x + 1)` o `(x - 3)/2`: il colpo resta fuori dalle parentesi, che si sciolgono solo dividendo (o moltiplicando) per il coefficiente giusto. Nelle stanze 1 e 2 le staccionate hanno dei varchi (`tools/make_gap_maps.py`);
  - Eqz: equazioni di primo grado da portare a "x = numero" (nella stanza 3, solo web, una su tre con le parentesi: `2(x + 1) = 6`), più una quarta stanza col **BOSS**: il baule dà il proiettile "x" (sposta le x da un lato all'altro dell'uguale), poi sbuca un'equazione con la x da tutte e due le parti e numeri grandi, che sputa numeri a ondate (anello, ventaglio mirato, spirale). Ogni ondata ha un tema e si risolve con un proiettile solo: tutti uguali, poi lo stesso numero con ±, poi i suoi multipli. Nelle stanze 2 e 3 i muri hanno dei varchi (`tools/make_gap_maps.py`);
- baule e dialoghi, armi che si sbloccano, monete, vite, statistiche e sblocco del mondo successivo;
- modalità **Survivor**: ondate infinite, boss-equazione con minion, carte potenziamento a ogni livello, pozioni ghiaccio / elettrico / fuoco;
- modalità **Parametrico**: equazioni con i parametri a e b che cadono dall'alto, munizioni a, b, −1, 2; si perde una vita se toccano la striscia rossa. Solo web: **parentesi** come in Q[x] (`2(x + b) = 1`: si sciolgono solo dividendo per 2) e parametri **al quadrato** (`a²x = b`, `ax + a² = b`), che si semplificano con la divisione;
- modalità **1 Minuto**: 60 secondi per risolvere più equazioni possibile; ogni equazione risolta viene sostituita da una nuova nello stesso punto;
- modalità **Specchio** (solo web), "ragiona al contrario": cinque fasi (proiettili 1 2 3 5, poi −1 −2 −3 −5, di nuovo normali, 1 ½ ⅓ ⅕, infine −1 −½ −⅓ −⅕); risolte 4 equazioni i proiettili cambiano, così il + può togliere e il × dividere. Le equazioni vanno su e giù sopra due stagni e sparano; ogni minuto esce da terra uno scheletro con un'equazione in testa che ti insegue e attacca con la spada (`?skeleton=10` nell'indirizzo per farli uscire ogni 10 s). C'è una vita sola: in classifica (per tempo) solo chi completa tutte le fasi;
- **Potenze e radici** (solo web, "difendi la torre"): un baule sblocca potenza (+ → × → potenza) e radice (− → ÷ → radice), poi quattro ondate di scheletrini e slime con un'equazione in testa camminano lungo un sentiero a serpentina verso la torre, sempre più veloci. Tre vite a ondata; finite, si riparte dalla stessa ondata. Niente punteggio né classifica (`src/config/powersTower.js`, `src/math/powers.js`, `src/scenes/PowersTowerScene.js`, mappa: `tools/make_powers_map.py`, test: `node tests/powers.mjs` e `node tests/march.mjs`). "Esponenziali e logaritmi" ha solo il bottone;
- **Geometria** (solo web): piano cartesiano da -10 a 10 con 8 rette in forma implicita che rimbalzano. Risolta una retta per y, dopo 4 secondi passa un fascio di luce: lo prende chi ci si è messo sopra leggendo m e q. Contano fasci presi e tempo (record solo nel browser; `src/math/lines.js`, `src/scenes/GeometryScene.js`, mappa: `tools/make_geometry_map.py`, test: `node tests/lines.mjs`);
- **multiplayer online**, Sfida (versus) e Coop, sullo stesso server del gioco desktop: chi gioca dal browser e chi dal .exe finiscono nelle stesse partite;
- **Arena online** (solo web): versus tutti contro tutti fino a 5 giocatori sulla mappa del multiplayer, 5 minuti. Il primo entrato (l'host) preme START quando ci sono almeno 3 giocatori; a 5 parte da sola. Classifica finale per kill, a parità meno morti;
- **classifiche online**, le stesse del gioco desktop (Firestore): campagna (con precisione e voto; ordinata per voto, a pari voto per tempo), Survivor, Parametrico e 1 Minuto. Il punteggio **non parte da solo**: a fine partita lo manda il giocatore col bottone "Invia punteggio", chi non vuole comparire non lo preme. Solo web: **Sistemi** e **Specchio** (per tempo, solo partite finite) e **Coop** (per squadra: kill di squadra, rianimazioni, ace);
- **schermata di fine partita** animata: le statistiche compaiono una alla volta e i numeri contano fino al valore, timbro del voto, record, bottone per inviare il punteggio (poi compare la posizione in classifica) e bottone per aprire la classifica della modalità;
- **mercato** (solo web): si apre dal soldino in alto a sinistra nel menu e si spendono le monete raccolte in skin: capelli e vestiti, che si combinano, e completi speciali, validi per tutti e tre i personaggi. Colori e prezzi in `assets/skins/palettes.json`, zone da ricolorare da `tools/make_skins.py`, texture create al volo (`src/core/outfit.js`, `src/ui/ShopPanel.js`, test: `node tests/shop.mjs`). In locale `?coins=500` regala le monete per provarlo. Online gli altri giocatori vedono ancora i colori di sempre;
- pagina dei **crediti**.

All'inizio sono aperti solo il Mondo Z, le Classifiche e i Crediti; ogni mondo finito sblocca il successivo (Z → Q → ZX → QX → Equazioni) e finire il mondo Equazioni sblocca tutte le modalità extra. Chi sa già giocare (per esempio per andare subito al multiplayer) tiene premuto per 2 secondi il titolo "MathBoy" nel menu, anche col dito: si sblocca tutto. Lo stesso fa il tasto T tenuto premuto, `?unlock=all` nell'indirizzo, oppure `UNLOCK_EVERYTHING = true` in `src/core/profile.js`.

Si gioca su https://sarakka.github.io/MathBoy_Web/.

## Comandi

| Tasto | Azione |
|---|---|
| W A S D | muoversi |
| click sinistro | spara + (dopo averlo sbloccato) |
| click destro | spara − (dopo averlo sbloccato) |
| tenere premuto sinistro / destro | carica: al rilascio spara × o ÷ (dopo averli sbloccati nel Mondo Q) |
| rotella | cambia numero (anche il proiettile "x" del boss di Eqz: solo + e −, niente carica) |
| E | apre il baule e chiude i dialoghi |
| F3 | mostra/nasconde FPS e renderer (WebGL/Canvas), nascosti di default |
| R | continua (game over: si torna al menu) |
| click / tasto (fine partita) | mostra subito tutte le statistiche; poi R, Invio o ESC tornano al menu |
| T tenuto premuto 2 s (menu) | sblocca tutti i mondi, come nel gioco desktop |
| ESC (crediti, coda online) | torna al menu |
| ESC o bottone pausa in alto a destra (in partita) | "Tornare al menu?" in ogni modalità: da soli la partita si ferma, online no |
| E tenuto premuto (coop) | rianima il compagno a terra |

**Da telefono (in orizzontale):**
- **pollice sinistro:** joystick che compare dove appoggi il dito nella metà sinistra;
- **pollice destro:** bottoni + e −, che sparano nella direzione in cui guarda il player (i puntini davanti al player indicano dove). Tenendoli premuti si carica × o ÷;
- **bottone E:** compare vicino al baule;
- **valore:** si cambia toccando la pallina del numero;
- **pausa / menu:** bottone pausa in alto a destra, poi Si / No (toccare fuori dal riquadro annulla);
- **carte del Survivor:** si toccano la carta e poi "Conferma".

I controlli touch compaiono al primo tocco e spariscono appena usi tastiera o mouse (`src/core/input.js`).

**Impostazioni:** l'ingranaggio in alto a destra del menu apre lingua e volume (`src/ui/SettingsPanel.js`). Il volume parte da zero ed è ricordato nel browser (`src/core/audio.js`); la lingua si sceglie anche con `?lang=en` nell'indirizzo (anche `es`, `fr`, `de`).

**Modalità extra:** nel menu a vetrina, quella scelta al centro con la sua mappa, con le frecce o con ← → (`src/ui/extraMenus.js`, elenco `MODES`).

**Salvataggi:** nome, personaggio, mondi sbloccati, monete totali e livello record del Survivor restano salvati nel browser (`src/core/profile.js`). Con `?unlock=all` nell'indirizzo si sbloccano tutti i mondi, comodo per i test.

## Multiplayer online

Il server è quello del gioco desktop (`server_online.py`, nel progetto Python), che gira sulla VPS e decide tutto: posizioni, colpi, soluzioni, morti. Il browser non può aprire connessioni TCP, quindi sulla VPS c'è un piccolo ponte WebSocket (`ws_bridge.py`) con Caddy davanti per l'https:

```
browser --wss://mathboy-game.duckdns.org/ws--> Caddy --> ws_bridge.py --tcp--> server_online.py <--tcp-- .exe
```

- L'indirizzo è in `src/net/connection.js` (`ONLINE_SERVER_URL`); per provare in locale si aggiunge `?server=ws://localhost:8770` all'indirizzo del gioco.
- Le istruzioni per la VPS (ponte, Caddy, DuckDNS, protezioni) stanno nel progetto Python: `tools/DEPLOY_ONLINE.md`.
- Le formule arrivano dal server come testo sympy (`Eq(x + 10, 0)`) e le legge `src/math/sympyParse.js`, un parser scritto a mano: niente `eval` su testo che arriva dalla rete. `tests/sympyParse.mjs` lo verifica su 400 formule generate dal server.

Per provarlo tutto in locale (nella cartella `src/network` del progetto Python):

```
python server_online.py --duration 60
python ws_bridge.py
```

poi due finestre del browser su `http://localhost:8765/?server=ws://localhost:8770`, menu → MultiPlayer.

## Provarlo in locale

I moduli JS non funzionano aprendo il file con doppio click: serve un server locale. Dalla cartella del progetto:

```
python -m http.server 8000
```

Poi apri http://localhost:8000.

## Struttura

```
index.html
lib/phaser.min.js        Phaser 3.90, copiato nel repo: le reti scolastiche spesso bloccano le CDN
assets/                  generati dal progetto Python (tools/export_level_web.py), non modificare a mano
  maps/                  <mappa>.png (terreno) + <mappa>.json (oggetti Tiled)
  sprites/  sfx/  fonts/ font bitmap ricavati da Gold.ttf
  locales/               traduzioni esportate dai locale Python
src/
  main.js                configurazione di Phaser
  config/
    settings.js          costanti prese dal gioco Python (velocità, HP, danni, profondità)
    worlds.js            mondi e stanze: mappa, livello dei nemici, contenuto del baule
    survivor.js          Survivor: ondate, carte potenziamento, pozioni
    physics.js           Fisica (messa da parte, fuori dal menu): manche, formule e proiettili
    skins.js             i tre personaggi: fogli, righe e frame delle animazioni
    webStrings.js        stringhe che esistono solo nella versione web
  core/
    input.js             input unico: tastiera+mouse o touch, la scena riceve solo le azioni
    run.js               dati della partita (HP, vite, armi, monete; nel Survivor anche i potenziamenti)
    grade.js             precisione e voto di fine mondo
    profile.js           profilo salvato nel browser: nome, personaggio, mondi sbloccati, record
  net/
    connection.js        connessione WebSocket al server online, coda dei messaggi, ping
    i18n.js              traduzioni: t("chiave")
    utils.js             collisioni, palline sfumate, testo con ombra
  math/                  motore algebrico, senza dipendenze da Phaser
    fraction.js          frazioni esatte (al posto di sympy.Rational)
    linear.js            espressioni a·x + b ed equazioni di primo grado
    tokens.js            da espressione a pezzi da impaginare (convenzioni del LaTeX di sympy)
    generators.js        formule dei nemici per tipo e livello
    physics.js           Fisica: formule con tante lettere, proiettili-lettera (Sym)
    parametric.js        Parametrico: equazioni con a e b, parentesi e quadrati, generatore
    symbolic.js          conti con a, b e x come sympy.cancel (Rat)
    sympyParse.js        legge le formule che manda il server online
    bulletCost.js        colpi minimi per risolvere un nemico (per la precisione)
  scenes/
    BootScene.js         caricamento degli asset
    IntroScene.js        titolo, nome, scelta del personaggio
    MenuScene.js         menu principale
    BaseLevelScene.js    parte comune di ogni modalità su mappa: player, sparo, carica, proiettili, monete, danno
    LevelScene.js        una stanza qualsiasi di un mondo (porta, baule, tutorial)
    BossScene.js         stanza del boss di Eqz (EQ_4): comparsa, movimento, ondate di numeri
    SurvivorScene.js     modalità Survivor
    ParametricScene.js   modalità Parametrico
    PhysicsScene.js      modalità Fisica (messa da parte: non registrata in main.js)
    OneMinuteScene.js    modalità 1 Minuto
    OnlineLobbyScene.js  coda online: connessione, nomi, attesa degli altri giocatori
    NetMatchScene.js     parte comune delle partite online (predizione, snapshot, proiettili, timer)
    VersusScene.js       Sfida online: equazione sopra ogni giocatore, forzieri, power-up
    CoopScene.js         Coop online: ondate condivise, ruoli + × / − ÷, rianimazione
    StatsScene.js        riepilogo animato di fine partita (tutte le modalità), invio alla classifica
    CreditsScene.js      crediti
  entities/              Player, Bullet, Coin, Chest, Door, Potion, enemies/MathEnemy (numero, polinomio o equazione)
  ui/                    Hud, DialogBox, TouchControls, UpgradeOverlay, cardFx (sfondi delle carte), WaveHud, PotionAura (player con una pozione attiva), bulletTrails (scia dei proiettili), mathText, menuBackground, weaponIcon, floatingReward, floaters
tests/algebra.mjs        test del motore algebrico: node tests/algebra.mjs
tests/physics.mjs        test della Fisica (ogni formula si risolve coi proiettili della manche): node tests/physics.mjs
tests/parametricWeb.mjs  test del Parametrico sul web (parentesi, quadrati, ogni equazione si risolve): node tests/parametricWeb.mjs
tests/parametric.mjs     test dei conti del Parametrico contro 120 casi calcolati con sympy: node tests/parametric.mjs
tests/sympyParse.mjs     test del parser delle formule del server online: node tests/sympyParse.mjs
tests/bulletCost.mjs     test dei colpi minimi contro 1000 casi calcolati con bullet_cost.py: node tests/bulletCost.mjs
```

**Corrispondenza con il Python:**

| Python | Web |
|---|---|
| `game_manager.py`: `data`, `treasure_config_*`, `levels_*` | `core/run.js`, `config/worlds.js` |
| `level_base.py` | `scenes/BaseLevelScene.js` |
| `level_Z.py` (e gli altri mondi) | `scenes/LevelScene.js` |
| (solo web per ora) boss di Eqz, mappa `EQ_4.tmx` | `scenes/BossScene.js` |
| `survivor_state.py`, `upgrade_overlay.py`, `upgrade_speed.py`, `potion.py` | `scenes/SurvivorScene.js`, `config/survivor.js`, `ui/UpgradeOverlay.js`, `entities/Potion.js` |
| `credits_state.py`, `utils/floaters.py` | `scenes/CreditsScene.js` |
| `letterale_state.py`, `enemy_parametric.py` | `scenes/ParametricScene.js`, `math/parametric.js`, `math/symbolic.js` |
| `one_minute_state.py` | `scenes/OneMinuteScene.js` |
| `utils/bullet_cost.py`, `game_manager.py` `compute_accuracy` / `compute_grade` | `math/bulletCost.js`, `core/grade.js` |
| `utils/floaters.py` | `ui/floaters.js` |
| `online_state.py`, `lobby_state.py` | `scenes/OnlineLobbyScene.js`, `net/connection.js` |
| `multiplayer_state3.py`, `enemy_1v1.py`, `versus_chest.py` | `scenes/NetMatchScene.js`, `scenes/VersusScene.js` |
| `multiplayer_coop_state.py` | `scenes/CoopScene.js` |
| `entities/*.py`, `ui/*.py` | `entities/`, `ui/` |
| `utils/locales/*.py` | `assets/locales/*.json`, esportati in automatico |
| `intro_state.py`, `menu_state.py`, `stats_state.py` | `scenes/IntroScene.js`, `MenuScene.js`, `StatsScene.js` |
| `draw_utils.render_latex` (matplotlib) | `ui/mathText.js` |
| `enemy.py`, `enemy_number.py`, `enemy_poly.py`, `enemy_equation2.py`, `enemy_equation_super.py` | `entities/enemies/MathEnemy.js` + `math/` |

I nomi dei file sono case-sensitive su GitHub Pages: un import scritto con maiuscole o minuscole sbagliate funziona in locale su Windows ma non online.

## Aggiungere una stanza

1. Nel progetto Python, aggiungi la mappa a `MAPS` in `tools/export_level_web.py` e lancia `python tools/export_level_web.py`.
2. Aggiungi la stanza in `src/config/worlds.js` (con `scene` se non è una stanza normale, come il boss).
3. Se i nemici sono di un tipo nuovo, aggiungi il livello in `src/math/generators.js`.

## Motore algebrico e formule

Il gioco desktop usa sympy per la matematica e LaTeX (matplotlib) per disegnare i nemici: troppo pesanti per il browser. Qui il lavoro è diviso in tre strati:

1. **Calcolo** (`src/math/`): `Frac` per le frazioni esatte, `Linear` per a·x + b, `Equation` per due lati lineari. Hanno tutte la stessa interfaccia:
   - `apply(op, valore)` è il colpo: su un'equazione agisce su entrambi i lati, su un polinomio su tutta l'espressione;
   - `isSolved()` dice se il nemico è risolto (0, oppure "x", oppure "x = numero");
   - `toTokens()` restituisce i pezzi da impaginare.
2. **Pezzi** (`tokens.js`): testo, frazione, segno, operatore. Seguono le convenzioni del LaTeX di sympy: `\frac{3x}{2}` con la x nel numeratore, il meno davanti alla frazione, il termine noto dopo la x.
3. **Disegno** (`ui/mathText.js`): mette i pezzi su una riga, tutti sullo stesso asse orizzontale. Le frazioni hanno cifre più piccole, impilate attorno a una barra di 1 px. Per allineare l'inchiostro delle cifre senza spazi vuoti usa `assets/fonts/metrics.json`, misurato dallo script di export.

**Parentesi** (`paren.js`, mondo Q[x]): k·(x + c) + d. + e − cambiano solo d, × e ÷ cambiano k e d; quando k torna 1 diventa un `Linear`. Come funzione è sempre k·x + (k·c + d), quindi i colpi minimi sono quelli del polinomio espanso. `tests/qx.mjs` controlla i colpi e le finestre di ogni stanza.

**Fisica** (`physics.js`, modalità messa da parte; per rimetterla: `main.js`, `MenuScene.js` e `RankScene.js`): si divide solo per lettere e numeri, mai per una somma, quindi ogni lato è sempre una somma di monomi con esponenti anche negativi (F/S = F·S⁻¹). I conti sono esatti e ogni colpo si annulla col suo inverso; la frazione si ricompone solo per disegnarla.

**Parametrico** (`parametric.js`): il lato con la x è k·(dentro) + d, con k monomio e d somma di termini in a e b. Come in `paren.js` + e − cambiano solo d, × e ÷ cambiano k e d; le parentesi si sciolgono quando k torna 1. I conti su k, d e l'altro lato li fa `Rat` (`symbolic.js`): polinomio espanso diviso un monomio, come `sympy.cancel`, verificato contro sympy da `tests/parametric.mjs`.

Il nemico (`MathEnemy`) non sa che formula ha: chiama solo queste tre funzioni. Per un tipo nuovo di formula (es. secondo grado, x su entrambi i lati) basta una classe con la stessa interfaccia.

## Roadmap (indicativa)

1. ~~Mondo Z~~, ~~intro e menu~~, ~~Mondo Q~~, ~~Z[x], Q[x] ed Eqz con il motore algebrico~~, ~~Survivor~~, ~~crediti~~, ~~Parametrico~~, ~~multiplayer online~~, ~~1 Minuto~~, ~~precisione, voto e classifica della campagna~~.
2. Musica (pesa: va scelto se e come caricarla senza rallentare l'avvio).

## Classifiche online

`src/net/leaderboard.js` parla con Firestore via REST (niente SDK, niente CDN): raccolta `scores`, la stessa che usa il desktop (`src/utils/firebase.py`). I nomi delle modalità su Firestore (`"Survivor"`, `"Letterale"`, `"Mondo Z"`…) sono condivisi col desktop e non vanno tradotti. `"Sistemi"`, `"Specchio"`, `"Fisica"` e `"Coop"` esistono solo nel web.

**Coop**: un documento per squadra (`name` e `mate`, in ordine alfabetico). Lo inviano tutti e due i giocatori con lo stesso ID, ricavato da nomi e statistiche: il secondo invio riceve 409 (esiste già) e non lo duplica, anche se il compagno gioca dal .exe.

**Classifiche separate:** la versione itch ha la sua (`groups/itch/scores`), il sito e il desktop usano quella di sempre (`scores`). Lo decide `RANK_GROUP` in `src/config/edition.js`; un gruppo nuovo va aggiunto anche nelle regole (`knownGroup` in `MathBoy2/tools/firestore.rules`), da pubblicare nella console Firebase.

**Letture risparmiate** (Firestore le fa pagare a documento): ogni classifica letta resta salvata nel browser per 10 minuti, anche ricaricando la pagina, e il punteggio appena inviato ci entra subito senza rileggerla. La posizione a fine partita si ricava dalle stesse righe; solo chi sta più in basso si conta con `count` (1 lettura).

**Un giocatore, una riga:** si invia un punteggio solo se batte quelli già salvati con lo stesso nome (in coop con la stessa coppia) nella stessa modalità, e in lettura di ogni giocatore si tiene il migliore, così spariscono anche i doppioni vecchi e quelli del desktop. Le regole del database non cambiano: i record superati restano salvati ma non si vedono. Due persone con lo stesso nome contano come una. Test: `node tests/leaderboard.mjs`.

**Provando in locale (`localhost`) i punteggi non vengono inviati**, per non riempire la classifica vera di partite di prova: la schermata finale lo scrive in piccolo, e la console del browser mostra cosa sarebbe stato inviato. La lettura funziona (classifiche e posizione). Per inviarli lo stesso: `?rank=send` nell'indirizzo.

Chi può scrivere cosa lo decidono le regole in `tools/firestore.rules` del progetto Python: solo aggiunte, campi e limiti controllati. Vanno pubblicate dalla console Firebase prima di mettere online questa versione. Il punteggio lo calcola comunque il browser: un punteggio falso ma plausibile resta possibile, e i nomi offensivi si cancellano a mano dalla console.

## Versione itch.io

`python tools/make_itch_zip.py` crea `dist/mathboy-itch-<versione>.zip`, da caricare su itch.io come gioco HTML. Il codice è lo stesso: `src/config/edition.js` presenta il multiplayer come beta, apre da subito le modalità extra, sceglie la lingua del browser, ha la musica (`src/core/music.js`) e parte col volume al 30%. I brani vanno preparati una volta con `python tools/make_music.py`: non stanno nel repo perché la licenza vieta di condividere i file da soli. Lì si impostano anche `VERSION` (da alzare a ogni zip) e `FEEDBACK_URL` (il modulo: finché è vuoto il bottone Feedback non compare). In locale si prova con `?edition=itch`; test: `node tests/edition.mjs`.

## Pubblicazione

Il workflow `.github/workflows/pages.yml` pubblica il repo su GitHub Pages a ogni push su `main`
(Settings → Pages → Source: "GitHub Actions"). In circa un minuto la versione nuova è online.
Ogni deploy si vede nella tab Actions; in Deployments (colonna di destra del repo) c'è il commit attualmente online.
