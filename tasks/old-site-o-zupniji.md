# Old site: "O župniji" capture (Župnija Pirniče)

> **Read this first.** The old site was **not** a WordPress site at zupnija-pirnice.si, and it had **no page titled "O župniji"**.
> The Wayback Machine has no captures of zupnija-pirnice.si at all (CDX for `zupnija-pirnice.si`, `www.zupnija-pirnice.si`, `zupnija-pirnice.si/*`, `*.zupnija-pirnice.si` and `matchType=domain` all return empty).
> The live domain serves the new Next.js site (`/o-zupniji` there is the new page, title "O župniji · Župnija Pirniče").
> The parish's previous web presence is the "Župnija Pirniče" section of the village portal **pirnice.si** (Concrete5 5.7.5.7), which is still live.
> The repo's own seed scripts (`studio/scripts/seed-parish-data.ts`) cite `https://pirnice.si/zupnija-pirnice` as the parish "history" source.
> Its landing page `https://pirnice.si/zupnija-pirnice` is the "about the parish" page captured below. Confirm with the parish that this is the page they mean by "O župniji".

- **Source URL (original):** https://pirnice.si/zupnija-pirnice (live, HTTP 200 on 2026-12-02)
- **Archive snapshot:** not needed, because the page is still live. The oldest Wayback capture for reference is http://web.archive.org/web/20170905174011/http://www.pirnice.si:80/zupnija-pirnice (timestamp 2017-09-05 17:40:11 UTC). The text is dated "April 2016".
- **Capture date:** 2026-12-02
- **Method:** the dev-browser skill server failed to start (`ERR_MODULE_NOT_FOUND` in its node_modules), so the page was loaded headless with that skill's bundled Playwright Chromium (1280 px viewport, `networkidle`). The text is `document.body.innerText` trimmed to the main content area (no nav, sidebar or footer). Element order and images come from the `<main>` HTML (curl).
- **Screenshot (full page):** `tasks/old-site-o-zupniji.png`. The in-content images show broken in it because they are served over `http://` on an `https://` page (mixed content). The bird image and both church photos do not render.

## Sections (in order)

The page has a single heading (H2 "Župnija Pirniče") and no sub-headings. In reading order it consists of:

1. Župnija Pirniče (page title, H2)
   1. Paragraph 1: how the parish came to be founded (post-war growth, split from Smlednik, the five villages)
   2. [image: church in Zgornje Pirniče, floated right]
   3. Paragraph 2: founding in 1985, the two existing churches, building the church of Marije Vnebovzete
   4. [image: church of sv. Križ, floated left]
   5. Paragraph 3: a living parish today
   6. Signature: "Msgr. dr. Blaž Jezeršek, župnik" (italic)
   7. Date: "April 2016" (italic, small)

Sidebar (section menu, right column), in this order: Osnovni podatki, Napovednik, Novice, Oznanila, Nedeljski nagovori, Karitas, VEROUČNA ŠOLA 2025/2026, Galerija, ORATORIJ PIRNIČE 2026 (full list below).

## Text

[image: decorative bird, `http://pirnice.si/application/files/5014/7695/4555/ptic-domaci-vrabec.jpg`, alt "#", left of the title (site-wide decoration, not content)]

## Župnija Pirniče

Po drugi svetovni vojni je gospodarski razvoj Medvod v naše kraje pripeljal veliko ljudi, ki so si v razvijajočih se tovarnah našli zaposlitev, v bližnjih krajih pa poiskali stanovanja. Mnogi so si v vaseh ob sotočju Sore in Save postavili hiše ali priskrbeli stanovanja v večstanovanjskih objektih. Prebivalstvo naših vasi se je množilo in v začetku osemdesetih let že preseglo število dva tisoč duš. Vodstvo župnije Smlednik je vse močneje čutilo, da pastoralnim potrebam, ki jih prinaša vse večje število prebivalcev na »oni« strani Brezovca, preprosto ne bo več kos: Nadškofijski ordinariat je obvestilo o nastalih razmerah in prosilo za ustanovitev nove župnije na območju vasi Verje, Zgornje Pirniče, Spodnje Pirniče, Vikrče in Zavrh pod Šmarno goro. Ker je bila soseska Pirniče tudi v civilnopravnem oziru povsem samostojna – imela je svojo krajevno skupnost, popolno osemletko, trgovino ... – se je nadškofija odločila za ustanovitev nove župnije: župnije Pirniče.

[image: `http://pirnice.si/application/files/1814/6787/5709/cerkev-zg.pirnice.jpg` (church in Zgornje Pirniče), no alt, 220×168, float right. It sits beside the next paragraph.]

Ob ustanovitvi župnije Pirniče – na praznik Marije Vnebovzete leta 1985 – je imela ta dve cerkvi: cerkev sv. Križa v Spodnjih Pirničah in cerkev sv. Tomaža, apostola v Zgornjih Pirničah. Prostora za spodobno zakramentalno življenje – predvsem za obhajanje svete maše – ni bilo dovolj. Prvi župnik, g. Peter Slevec, se je zato lotil gradnje novega svetišča, nove cerkve, ki naj bi prevzela nalogo župnijskega središča in bila kot taka nekakšen izvir milosti za vse župnijsko občestvo. V rekordnem času je s pomočjo pridnih rok faranov in s prispevki mnogih pirniških družin zrasla cerkev Marije Vnebovzete. Obliko ji je dal arhitekt Jože Kregar, za izvedbo projekta pa je poskrbelo Splošno gradbeno podjetje Tehnik iz Škofje Loka.

[image: `http://pirnice.si/application/files/3414/6787/5753/Cerkev-sv-kriza.jpg` (church of sv. Križ), no alt, float left. It sits beside the next paragraph.]

Vse od ustanovitve je Župnija Pirniče živa župnija. Kot vsak živ organizem se je v prvih letih srečevala z “otroškimi boleznimi”, zdaj pa iz leta v leto bolj samozavestno in smelo sprejema svojo vlogo v življenju krajevne Cerkve in na svoj način postaja zrela in odgovorna krščanska skupnost. Svojim članom ponuja zavetje doma, vsem drugim pa roko sodelovanja, da skupaj gradimo srečnejšo prihodnost naših petero vasi.

*Msgr. dr. Blaž Jezeršek, župnik*

*April 2016*

There are no links inside the content text.

## Menu children of "Župnija Pirniče" (sidebar, in order)

1. [Osnovni podatki](https://pirnice.si/zupnija-pirnice/osnovni-podatki) (text captured below)
2. [Napovednik](https://pirnice.si/napovednik-dogodkov/napovednik-zupnije-pirnice)
3. [Novice](https://pirnice.si/novice-spletnega-portala/novie-zupnije-pirnice)
4. [Oznanila](https://pirnice.si/zupnija-pirnice/oznanila) (Wayback also has the child `/zupnija-pirnice/oznanila/arhiv-oznanil`)
5. [Nedeljski nagovori](https://pirnice.si/zupnija-pirnice/nedeljski-nagovori) (child `/zupnija-pirnice/nedeljski-nagovori/arhiv-nagovorov`)
6. [Karitas](https://pirnice.si/zupnija-pirnice/karitas)
7. [VEROUČNA ŠOLA 2025/2026](https://pirnice.si/zupnija-pirnice/veroucna-sola-24-25)
8. [Galerija](https://pirnice.si/zupnija-pirnice/galerija)
9. [ORATORIJ PIRNIČE 2026](https://pirnice.si/razvoj/prijava-oratorij-2025)

Older children seen in the Wayback CDX (seasonal sign-up pages): `prijava-oratorij-2019` … `prijava-oratorij-2024-1`, `prijava-adventni-oratorij-2024`, `veroucna-sola-23-24`.

### Osnovni podatki (short, captured verbatim; H3 under the H2 "Župnija Pirniče")

A two-column table (label | value):

| | |
|---|---|
| Ime organizacije: | Župnija Pirniče |
| Naslov: | Zgornje Pirniče 74B, 1215 Medvode |
| Telefon kontaktne osebe: | 01 / 362 11 71 |
| Elektronski naslov: | zupirnice@gmail.com |
| Župnik: | Msgr. dr. Blaž Jezeršek |
| Uradne ure: | Pon.: 17.00 – 18.00<br>Tor.: 11.00 – 12.00<br>Čet.: 7.30 – 8.00<br>Pet.: 17.00 – 18.00 |
| Urnik svetih maš: | Pon. in pet.: Sp. Pirniče ob 18.30<br>Tor., sre. in sob.: Zg. Pirniče ob 18.30<br>Čet.: Zg. Pirniče ob 7.00<br>Ned: Sp. Pirniče ob 8.00 in Zg. Pirniče ob 10.00 |
| Matična številka: | 1118188000 |
| Davčna številka: | 56669020 |
| Transakcijski račun: | SI56 0202 1026 2993 393 |

## What was tried

1. `http://zupnija-pirnice.si/`, `/o-zupniji`, `/o-zupniji/` and `/zupnija` all serve the new Next.js site (`_next` assets). They are not the old page.
2. Wayback CDX for zupnija-pirnice.si (every URL pattern and `matchType=domain`) returned no captures. `archive.org/wayback/available` returned no snapshots, and `/web/2026/…` and `/web/2025/…` returned 404. The CDX does work: it returns results for pirnice.si and example.com.
3. Searched the repo for old-site URLs. That found the `pirnice.si/zupnija-pirnice` pages in `studio/scripts/seed-parish-*.ts`.
4. `https://pirnice.si/zupnija-pirnice/o-zupniji` returns 404. No link labelled "O župniji" exists on pirnice.si.
