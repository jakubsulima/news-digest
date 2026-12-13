# Dzisiaj na telefonie po trzecim etapie

13 grudnia 2026 · [Plan A–D](../../2026-12-13-dzisiaj-mobile-etap-3.md) · [Wyniki etapu 2](../etap-2/README.md)

**Ocena** — oba rozmiary spełniają cele pierwszego ekranu, również z dolnym obszarem bezpiecznym 34 px. Na 360 px czytelnik widzi o 16 px mniej listy, bo opis zakresu przeszedł do drugiego wiersza. W zamian od razu poznaje dwa różne wydarzenia. Po otwarciu wiadomości zachowuje widoczny opis. Do dowolnego tematu można przejść z paska w dwóch dotknięciach.

## Porównanie z etapem 2

Chrome, polskie wydanie z 06:07, domyślne wagi i wielkość tekstu, bez filtrów. Lista ma 30 wydarzeń, analiza obejmuje 20. Zrzuty przedstawiają ten sam zestaw publikacji. Pomiary w pikselach CSS od górnej krawędzi okna.

| Widok | 360 × 740 przed | 360 × 740 po | 390 × 844 przed | 390 × 844 po |
| --- | --- | --- | --- | --- |
| Start | [przed](przed-start-360.png) | [po](po-start-360.png) | [przed](przed-start-390.png) | [po](po-start-390.png) |
| Trzy wiadomości | [przed](przed-trzy-360.png) | [po](po-trzy-360.png) | [przed](przed-trzy-390.png) | [po](po-trzy-390.png) |
| Pierwsza po rozwinięciu | [przed](przed-szczegoly-360.png) | [po](po-szczegoly-360.png) | [przed](przed-szczegoly-390.png) | [po](po-szczegoly-390.png) |
| Wstęp analizy | [przed](przed-analiza-360.png) | [po](po-analiza-360.png) | [przed](przed-analiza-390.png) | [po](po-analiza-390.png) |
| Spis tematów | [przed](przed-spis-360.png) | [po](po-spis-360.png) | [przed](przed-spis-390.png) | [po](po-spis-390.png) |
| Drugi temat | [przed](przed-temat-360.png) | [po](po-temat-360.png) | [przed](przed-temat-390.png) | [po](po-temat-390.png) |
| Co obserwować | [przed](przed-obserwuj-360.png) | [po](po-obserwuj-360.png) | [przed](przed-obserwuj-390.png) | [po](po-obserwuj-390.png) |

| Pomiar | 360 × 740 | 390 × 844 |
| --- | ---: | ---: |
| Koniec wymaganej wiadomości przed → po | pierwsza 520 → 536 | druga 634 → 634 |
| Koniec następnego tytułu przed → po | drugi 575 → 591 | trzeci 712 → 712 |
| Początek nawigacji bez dodatkowego odstępu | 671 | 775 |
| Początek nawigacji przy odstępie 34 px | 637 | 741 |
| Górna krawędź pierwszej karty przed analizą → po powrocie | 261,25 → 261,25 | 224,625 → 224,625 |
| Pozycja otwartej karty przed → po opóźnionej odpowiedzi | pierwsza 58 → 58,25 | szósta 57,98 → 57,73 |

## A. Dobór treści i zgodność źródeł

Odczytano trzy zapisane wydania przez funkcje czytnika z testowym identyfikatorem i bez prywatnych ocen lub notatek. W 29, 32 i 30 wystąpieniach przypisów potwierdzono zgodność identyfikatora wiadomości, publikacji i grupy z rekordami dnia do godziny wydania. To **91 powiązań** obejmujących także powtórne cytowania. Sprawdzono adresy przypisane wybranym faktom. Kontrola dotyczy treści i odnośników w wydaniach, bez niezależnej weryfikacji wszystkich doniesień u wydawców.

| Wydanie | Pierwsze zdanie i powód wyboru | Drugie zdanie i powód wyboru |
| --- | --- | --- |
| [13 XII, 06:07](po-start-390.png) · 30 wydarzeń · 219 znaków | Pierwszy wyróżniony fakt podaje nazwę agencji, zawieszenie operacji i prewencyjne wyłączenie usług. [The Guardian o UKAEA](https://www.theguardian.com/technology/2026/dec/12/uk-nuclear-research-agency-cybersecurity-breach) | Jednoznacznie przypisany akapit o G20 dodaje skalę spotkania w Miami, około 35 państw. Ten sam wydawca, inny temat. [The Guardian o G20](https://www.theguardian.com/world/2026/dec/12/world-leaders-arrive-in-miami-for-g20-summit-hosted-by-an-embattled-trump) |
| [12 XII, 19:04](test-12-pl-430.png) · 55 wydarzeń · 160 znaków | Pierwsze zdanie łączy potwierdzenie naruszenia z konkretnym skutkiem. [The Guardian](https://www.theguardian.com/technology/2026/dec/12/uk-nuclear-research-agency-cybersecurity-breach) | Kolejny obszar to polityka UE. Zachowano numer pakietu sankcji i słowo „wstępnie”, istotne dla stanu uzgodnień. [France 24](https://www.france24.com/en/eu-agrees-22nd-sanctions-package-against-russia-targeting-athletes-and-shipping) |
| [11 XII, 17:33](test-11-pl-390.png) · 27 wydarzeń · 228 znaków | Pierwsza wypowiedź Huanga zawiera zapowiedź kontroli użycia systemów Nvidii oraz zastrzeżenie o wcześniejszych dostawach. [BBC](https://www.bbc.co.uk/news/articles/cmglr31p7w87o) | GitLab 19.6 wnosi informację o rozszerzeniu Duo. Odrzucono niejasny początek „Test obejmował…”. [InfoQ](https://www.infoq.com/news/2026/12/gitlab-19-6-ai-governance/) |

Cel 180–220 znaków jest orientacyjny. Dopuszczono 230 dla pary pełnych zdań. Algorytm zachowuje kolejność redakcyjną, korzysta z kategorii i identyfikatorów, a przy braku odpowiednich zdań wraca do dotychczasowego skrótu. Rozpoznawanie zależnych początków i podobnych tematów jest heurystyczne. Model, schemat, ranking i liczba wywołań AI pozostają bez zmian.

| Warstwa z 13 XII | Zmiana |
| --- | --- |
| Skrót | Wcześniej oba zdania dotyczyły cyberbezpieczeństwa. Obecnie agencja i G20 mają [dwa osobne odnośniki](po-zrodla-390.png) przypisane do konkretnych zdań. |
| Pierwsza karta | Skutek dla poczty i Teams pozostaje raz pod tytułem, nad metadanymi. Pełny kanał „The Guardian World” jest w szczegółach. |
| Druga karta | Liczba państw trafiła do skrótu. Karta dodaje poniedziałkowy termin, miejsce i plan kolacji. |
| Trzecia karta | Pozostaje informacja o planach ograniczenia dostępu Pekinu do układów. Żaden opis nie powtarza całego zdania skrótu. |
| Wstęp | Ma trzy własne przypisy. Pierwsze zdanie częściowo pokrywa się znaczeniowo ze skrótem. Zachowano kontekst dla następującego „Równolegle…” i informację o nieustalonym sprawcy. Dosłownie powtórzony wstęp można rozwinąć w „Skrócie wydania”. |

**orjson** — w publikacji `1b04fd8b-cec7-4b98-9732-115d2bd53db0` [Simon Willison](https://simonwillison.net/2026/Dec/11/unpatched-critical-vulnerabilities-in-orjson/) ma grupę `8d94ca6a-a600-4d59-8fb4-408d69f0b697`, a [BleepingComputer](https://www.bleepingcomputer.com/news/security/unpatched-critical-orjson-python-library-flaws-allow-code-execution/) grupę `6caeb2e7-142a-4b02-baea-93f713b9f986`. Relacje dotyczą tego samego ujawnienia, ale wnoszą różne informacje o reakcji opiekuna i tymczasowym wsparciu. Zachowano dwie pozycje i oba źródła. Do sprawdzenia na etapie grupowania publikacji pozostaje rozdzielenie relacji. Test z jednym wspólnym identyfikatorem potwierdza połączenie obu akapitów bez utraty przypisów.

## B. Czytanie

- Zbadano otwarcie od wstępu i bezpośrednio od „Co obserwować”. Po wyborze drugiego tematu jego nagłówek miał fokus i zaczynał się na wysokości 65 px, poniżej paska. Spis zaznaczył bieżący temat. Escape oraz Wstecz zamykały najpierw spis, przywracając pozycję i fokus, a następnie analizę.
- Na dole postęp doszedł do 100% na obu ekranach. Dla krótkiej treści linia była ukryta. Po zmianie stanu źródeł, tekstu do 135% i obrocie 390 → 844 → 390 px różnica między wskaźnikiem a obliczeniem z wysokości kontenera była mniejsza niż 0,001. Nowe wydanie w tle pozostawiło otwartą analizę i przycisk „Pokaż nowe”.
- Po doładowaniu 15 → 27 pozycji, otwarciu pierwszej i powrocie z końca analizy zachowano 27 pozycji, rozwinięcie, fokus wywołującego przycisku i położenie listy. Zrzuty powrotu [360](po-powrot-360.png) i [390](po-powrot-390.png).

## C. Terminy i notatki

- Wyróżniono „do 31 maja 2027 roku”. Względne terminy pozostają w brzmieniu wydania, także w archiwum. Ukryto puste uzasadnienie. Przycisk otwiera [edytowalny szkic](po-notatka-390.png). Termin występuje w nim raz.
- Na danych testowych sprawdzono wybór jednego z dwóch artykułów, anulowanie bez zapisu i brak akcji bez prawidłowej relacji. API wymaga identyfikatora wiadomości i nie obsługuje samodzielnych notatek.
- Symulowano brak sieci, utratę odpowiedzi po zapisie i ponowienie. Trzy próby miały ten sam identyfikator. W [Notatniku](po-notatnik-390.png) widoczna była jedna notatka przy właściwym artykule. Fokus wrócił na przycisk na wysokości 582 px. Poprawiono zawijanie długiego adresu i przekazanie identyfikatora przez parser. Osobny test serwera z atrapą bazy sprawdza ponowienie i odrzucenie zmienionej treści.

## D. Regresja i dostępność

- Chrome z emulacją telefonu i lokalną kopią komponentów. Zapis, filtry, odpowiedzi z opóźnieniem i zmianę wersji symulowano. Zakładkę oraz preferencję tematu ustawiono i cofnięto. Filtr „Polska” pokazał pusty wynik, „Cały dzień” przywrócił listę. [Bez analizy i tłumaczenia](bez-ai-360.png) pozostało 15 dostępnych artykułów z oznaczeniem języka.
- Przy 320 px i 200% poprawiono łamanie daty i nagłówka. Sprawdzono [PL](test-13-pl-320.png), [EN na danych testowych](test-13-en-320.png), [analizę](analiza-13-pl-320.png) i [spis](spis-13-en-320.png). Nie wykryto poziomego przewijania dokumentu, analizy ani spisu. Uwzględniono [360](test-13-pl-360.png) i [390](test-13-pl-390.png) z obszarem bezpiecznym, [430 w ciemnym motywie](test-12-pl-430.png) i [desktop 1280](desktop-1280.png).
- Sprawdzono odmiany PL i EN dla 0, 1, 2, 5, 12 i 22, rozwijanie oryginału, obrót ikony, Enter, Escape, fokus i nazwy odnośników. W [działającej aplikacji](http://127.0.0.1:3000/) potwierdzono HTTP 200, wydanie 06:07, treść trzech kart i powrót fokusu w drzewie dostępności.
- **Ograniczenia** — brak fizycznego telefonu i odsłuchu VoiceOver lub TalkBack. Test klawiatury i drzewa dostępności nie obejmuje gestów ani wymowy. Nie wykonywano zapisu na rzeczywistym koncie ani próby z produkcyjną bazą notatek.

## Automatyzacja

Z katalogu projektu uruchomiono `pnpm lint:reader`, `pnpm typecheck:reader`, `pnpm test:reader`, `pnpm build:reader --webpack` oraz `git diff --check`. Wszystkie kontrole zakończyły się powodzeniem. Vitest zaliczył **347 testów**, 3 warunkowe pominięto z powodu braku READER_SQL_FIXTURE i PILOT_URL. Kompilacja wygenerowała 14 stron statycznych.

[Próbka wydania](../../../../apps/reader/lib/fixtures/edition-2026-12-13.json) zawiera wybrane sekcje, skrócone akapity i rzeczywiste powiązania, bez danych konta. [Testy treści](../../../../apps/reader/lib/story-text.test.ts), [widoków](../../../../apps/reader/components/today.test.tsx), [terminów](../../../../apps/reader/lib/watch-signal.test.ts), [przypisów](../../../../apps/reader/lib/digest-brief.test.ts) oraz [notatek](../../../../apps/reader/lib/reader-notes.test.ts) można powtórzyć bez dostawcy AI. Zrzuty wykonano w osobnym środowisku testowym na pełnych kopiach trzech wydań.
