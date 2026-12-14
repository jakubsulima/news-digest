# Dzisiaj na telefonie po drugim etapie

[Plan](../../2026-12-13-dzisiaj-mobile-etap-2.md) · [Etap 1](../README.md) · 13 grudnia 2026

**Ocena** — oba ekrany spełniają nowe cele. Czytelnik widzi dwa zdania i zakres analizy od razu. Do początku analizy i do listy „Co obserwować” prowadzi jedno dotknięcie. Kosztem skrótu jest mniej miejsca na trzecią wiadomość na mniejszym ekranie. Po rozwinięciu analizy można wrócić bez szukania poprzedniej pozycji.

Porównanie wykonano w Chrome na tej samej kopii polskiego wydania z 06:07, z 30 wydarzeniami, przy domyślnych wagach, bez aktywnych filtrów i osobistych ocen. Analiza obejmuje 20 wydarzeń. Pomiary w pikselach CSS przy domyślnej wielkości tekstu.

| Pomiar | 360 × 740 | 390 × 844 |
| --- | ---: | ---: |
| Koniec wymaganej pełnej wiadomości | pierwsza 520 | druga 634 |
| Koniec kolejnego tytułu | drugi 575 | trzeci 712 |
| Początek dolnej nawigacji | 671 | 775 |
| Początek nawigacji z dolnym obszarem 34 px | 637 | 741 |
| Pozycja „Pozostałych wydarzeń” po rozwinięciu analizy w etapie 1 | 13 254 | 12 465 |
| Zmiana wysokości listy po otwarciu analizy w etapie 2 | 0 | 0 |
| Przesunięcie siódmej wiadomości po opóźnionym wczytaniu skrótu | 0,38 | 0,25 |
| Przesunięcie pierwszej wiadomości po powrocie z końca analizy | 0 | 0 |

## Zrzuty

| Widok | Przed 360 | Po 360 | Przed 390 | Po 390 |
| --- | --- | --- | --- | --- |
| Start | [Przed](przed-start-360.png) | [Po](po-start-360.png) | [Przed](przed-start-390.png) | [Po](po-start-390.png) |
| Podsumowanie | [Po rozwinięciu](przed-skrot-360.png) | [Na starcie](po-start-360.png) | [Po rozwinięciu](przed-skrot-390.png) | [Na starcie](po-start-390.png) |
| Szczegóły | [Przed](przed-szczegoly-360.png) | [Po](po-szczegoly-360.png) | [Przed](przed-szczegoly-390.png) | [Po](po-szczegoly-390.png) |
| Rekomendacje | [Pod artykułem](przed-szczegoly-360.png) | [Panel](po-panel-360.png) | [Pod artykułem](przed-szczegoly-390.png) | [Panel](po-panel-390.png) |
| Analiza | [Przed](przed-analiza-360.png) | [Po](po-analiza-360.png) | [Przed](przed-analiza-390.png) | [Po](po-analiza-390.png) |
| Co obserwować | [Przed](przed-obserwuj-360.png) | [Po](po-obserwuj-360.png) | [Przed](przed-obserwuj-390.png) | [Po](po-obserwuj-390.png) |
| Powrót do otwartego artykułu | — | [Powrót](po-powrot-360.png) | — | [Powrót](po-powrot-390.png) |

Dodatkowe próby obejmują [licznik całego dnia](po-lista-360.png), [320 px](start-pl-100-320.png), tekst 200% w [PL](start-pl-200-320.png) i [EN](start-en-200-320.png), dolny obszar 34 px przy [360 px](start-pl-100-360.png) i [390 px](start-pl-100-390.png), [430 px w ciemnym motywie](start-en-100-430.png) oraz [desktop](desktop-1280.png).

## Co sprawdzono i poprawiono

- Zamiast powielać w pierwszym podglądzie treść skrótu, czytnik wykorzystuje dostępne zdanie o konsekwencjach wydarzenia. Przyciski analizy na 320 px przechodzą do dwóch wierszy. Poszerzenie opisu pod zakładką pozwoliło zmieścić trzeci tytuł także z dolnym marginesem 34 px.
- Wykryte skracanie etykiet nawigacji przy tekście 200% poprawiono przez zmianę liczby kolumn. Sprawdzono szerokości przycisków, długie nazwy wydawców, brak poziomego przewijania i powrót fokusu z notatki oraz panelu. Test daty wykrył pomijanie roku po przecinku w języku angielskim. Poprawkę obejmuje test regresji.
- W próbie powrotu doładowano listę do 27 pozycji i pozostawiono otwartą pierwszą wiadomość. Po przejściu przez spis tematów i koniec analizy systemowe Wstecz przywróciło pozycję 245,25 px oraz fokus przycisku. „Co obserwować” ustawiło fokus na właściwym nagłówku. Zamknięcie notatki przy źródle pozostawiło analizę otwartą.
- Po otwarciu analizy lista znika z drzewa dostępności i pozostaje zamontowana. Przy 360 px zmierzona wysokość dokumentu z 15 pozycjami wyniosła 3336 px przed otwarciem i w trakcie czytania. Nowe wydanie czekało w tle. Sprawdzono też powrót do daty archiwalnej, pusty dzień, brak analizy, błąd i ponowienie, filtr bez wyników i reset.
- Zapisy symulowano w przeglądarce. Sprawdzono zakładkę, notatkę, zmianę stanu przeczytania, dodawanie i cofanie preferencji tematu, źródła i obu powodów jakościowych, brak źródeł, dziesięć źródeł i błąd zapisu bez utraty poprzedniej oceny. Otwarcie i zamknięcie panelu nie wysyła oceny.

## Dwa wpisy o orjson

Obie publikacje z 11 grudnia opisują to samo ujawnienie Trail of Bits. [Simon Willison](https://simonwillison.net/2026/Dec/11/unpatched-critical-vulnerabilities-in-orjson/) skupia się na zależnościach projektów, a [BleepingComputer](https://www.bleepingcomputer.com/news/security/unpatched-critical-orjson-python-library-flaws-allow-code-execution/) opisuje również chronologię kontaktu z opiekunem projektu. W obu materiałach stan poprawki jest ten sam. To powtórzenie wydarzenia z dodatkowym kontekstem, bez potwierdzonej zmiany sytuacji. Zachowano obie publikacje i dotychczasowe grupowanie.

## Wyniki i ograniczenia

| Polecenie z katalogu projektu, Node 22.21.1 | Wynik |
| --- | --- |
| `pnpm lint:reader` | OK |
| `pnpm typecheck:reader` | OK |
| `pnpm test:reader` | 334 zaliczone, 3 pominięte, 0 błędów |
| `pnpm build:reader --webpack` | OK |

Testy Playwright uruchomiono na lokalnej kopii komponentów z odczytanym wydaniem i symulowanym API. Archiwum, pusty dzień, zmiana wydania i treści EN były scenariuszami testowymi. Sprawdzono klawiaturę, drzewo dostępności i emulację bezpiecznego obszaru. Nie wykonano próby na fizycznym telefonie ani odsłuchu w VoiceOver lub TalkBack. Testy nie zmieniały danych konta.
