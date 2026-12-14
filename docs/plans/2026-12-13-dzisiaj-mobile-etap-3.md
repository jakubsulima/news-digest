# Dzisiaj na telefonie — etap 3. Treść wydania i wygoda czytania

13 grudnia 2026 · [Wdrożenie A–D i wyniki odbioru](dzisiaj-mobile/etap-3/README.md) · [Plan etapu 2](2026-12-13-dzisiaj-mobile-etap-2.md) · [Pomiary i zrzuty po etapie 2](dzisiaj-mobile/etap-2/README.md)

## Cel i zakres

Czytelnik po otwarciu aplikacji poznaje najważniejsze fakty z różnych obszarów, a po przejściu do wiadomości lub analizy dostaje dodatkowy kontekst. Zachowujemy układ etapu 2, bezpośrednie wejścia „Czytaj analizę” i „Co obserwować”, działający panel rekomendacji oraz powrót do tej samej pozycji.

Punktem odniesienia jest polskie wydanie z 13 grudnia o 06:07. Lista zawiera 30 wydarzeń, analiza obejmuje 20, a widoczny skrót dotyczy wyłącznie cyberbezpieczeństwa. Po otwarciu pierwszej wiadomości tekst o poczcie i Teams przenosi się pod metadane. Podane dalej ścieżki kodu są względem apps/reader.

## 0. Utrwalić stan wyjściowy

- [x] Przygotować lokalny zestaw testowy na podstawie tego samego wydania, bez konta, ocen i prywatnych notatek. Zachować identyfikatory relacji między publikacjami, sekcjami i źródłami. Dodać warianty PL i EN, dzień jednotematyczny, brak tłumaczenia, brak analizy, archiwum i opóźnioną odpowiedź.
- [x] Wykonać pomiary na 360 × 740 i 390 × 844 przy domyślnej wielkości tekstu. Zapisać widoczny skrót, trzy tytuły i opisy, pierwszą wiadomość po rozwinięciu, spis, wybrany temat oraz „Co obserwować”.
- [x] Rozszerzyć components/today.test.tsx i testy funkcji z lib/story-text.ts. Najpierw odtworzyć podmianę opisu, powtórzenie streszczenia i dwa wpisy o orjson. Testy mają działać bez wywoływania dostawcy AI.

## 1. P0 — różnorodny skrót na pierwszym ekranie

**Przyczyna.** W lib/ai-summary.ts instrukcje PL i EN kierują generator do rozwinięcia jednego faktu, gdy pozostałe zdarzenia są niezależne. W lib/story-text.ts funkcja briefExcerpt wybiera jedno lub dwa zdania wyłącznie z tego samego streszczenia. Samo wydłużenie skrótu nie zapewni różnorodności.

**Decyzja.** Zbudować mobilny skrót z już dostępnych, powiązanych ze źródłami faktów. Pełny wstęp pozostawić w analizie. W pierwszej wersji nie zmieniać modelu, schematu danych, rankingu ani liczby wywołań AI.

- [x] W lib/story-text.ts wydzielić funkcję wyboru zdań. W components/digest-brief.tsx przekazać jej dane wydania z TodayBrief i MobileBrief. Zamiast samego pierwszego tytułu uwzględnić trzy wyróżnione pozycje i ich identyfikatory z components/today.tsx.
- [x] Zbudować kandydatów z highlights.whatHappened, potwierdzonych whyItMatters oraz kompletnych zdań sekcji z jednoznacznym przypisaniem do wydarzenia. Dla każdego zachować język, kolejność, identyfikator wydarzenia, temat, jeśli jest dostępny, oraz odwołania do źródeł. Sprawdzić rzeczywiste powiązania w lib/digest-brief-job.ts. Nie przypisywać samodzielnie źródła do zdania zbiorczego.
- [x] Wybrać pierwszy konkretny fakt według kolejności redakcyjnej. Jako drugi preferować inne zdarzenie z innego obszaru, które wnosi informację spoza trzech tytułów. Przy remisie zachować kolejność wydania. Nie zakładać, że różni wydawcy oznaczają różne tematy.
- [x] Wyświetlić maksymalnie dwa niezależne zdania. Cel na próbce to łącznie około 180–220 znaków. Gdy zdanie się nie mieści, poszukać krótszego kompletnego wariantu lub pokazać jeden fakt. Nie ucinać liczb, dat, jednostek, nazw ani zastrzeżeń. Nie używać zdań zaczynających się od niejasnego odwołania do poprzedniego akapitu.
- [x] Jeśli dzień jest jednotematyczny, dopuścić drugi odmienny skutek tego samego zdarzenia. Przy braku odpowiednich kandydatów zachować obecny briefExcerpt. W przypadku braku wydania nie blokować listy.
- [x] Zapewnić dostęp do źródeł obu faktów w analizie. Zachować osobne przypisy dla pełnego wstępu. Skrót złożony z innych faktów nie może dziedziczyć niepasujących summaryReferences.
- [x] Jeżeli dane przychodzą późno, zaktualizować skrót i opisy razem, zachować pozycję czytanego artykułu i nie zmieniać tekstu otwartej wiadomości.

**Przykład oczekiwanego efektu na próbce** — „Brytyjska agencja badająca fuzję wstrzymała część operacji po cyberataku. W Miami na szczycie G20 mają spotkać się przedstawiciele około 35 państw.” To wzór redakcyjny. W aplikacji użyć wyłącznie zdań potwierdzonych w aktualnym wydaniu.

**Odbiór** — w zestawie z dostępnymi faktami z dwóch obszarów pojawiają się dwa różne tematy. W dniu z jednym tematem nie pojawia się sztuczne urozmaicenie. Te same dane dają ten sam wynik. Sprawdzić ręcznie co najmniej trzy różne wydania, w tym jedno archiwalne, i zapisać powód wyboru każdego zdania w raporcie testowym.

## 2. P0 — ograniczyć powtórzenia przy zachowaniu faktów

Pliki — lib/story-text.ts, components/today.tsx, components/digest-brief.tsx.

- [x] Porównywać opis każdej wyróżnionej wiadomości z faktycznie wyświetlonym skrótem i jej tytułem. Obecnie previewFor przekazuje całe brief.summary. Preferować nową informację, np. konkretny skutek. Gdy jej brak, zostawić sam tytuł i metadane zamiast powtarzać tytuł w opisie.
- [x] Pomijać identyczne zdania po normalizacji odstępów i wielkości liter. Zbieżność kilku słów traktować jako wskazówkę przy wyborze, bez automatycznego usuwania. Chronić zmiany liczb, dat, przeczeń, statusu i przypisania informacji do źródła.
- [x] Po wejściu do analizy pokazać dodatkowy kontekst. Jeśli wstęp w całości powtarza skrót, udostępnić go jako zwijany „Skrót wydania” i od razu pokazać spis oraz pierwszy temat. Gdy tylko początek się powtarza, pozostawić resztę samodzielnie wyłącznie wtedy, gdy jest zrozumiała bez pominiętych zdań. Pełna analiza musi pozostać zrozumiała także po bezpośrednim wejściu.
- [x] Dla dwóch materiałów o orjson użyć ustaleń z etapu 2. Sprawdzić wspólny identyfikator wydarzenia i zachować oba źródła oraz różniące się fakty. Przy pewnym wspólnym powiązaniu prezentować jeden temat w spisie i oba konteksty w treści. Przy braku wiarygodnego powiązania pozostawić odrębne pozycje i opisać przypadek do poprawy grupowania. Nie dodawać wyjątku dla konkretnej biblioteki.
- [x] Dopilnować, aby kolejność spisu, cele skoków i licznik obejmowały właściwe zdarzenia. Nie zmieniać historii publikacji, danych ocen ani przypisania notatek.

**Odbiór** — porównać skrót, trzy opisy i wstęp analizy obok siebie. Żaden opis nie powtarza całego zdania skrótu. Materiały o tym samym temacie z inną datą, nową liczbą lub zmianą stanu pozostają dostępne. Każdy zachowany fakt prowadzi do właściwego źródła.

## 3. P1 — zachować opis po rozwinięciu

Pliki — components/today.tsx (previewFor i Story), lib/story-text.ts (previewSentence, storyExcerpt, storyText).

- [x] Wyliczyć jeden zestaw treści dla obu stanów wiadomości. Rozróżnić tytuł, widoczny opis oraz dodatkowe zdania. Zapamiętać, czy opis pochodzi z description czy impact.
- [x] Pozostawić opis w tym samym miejscu nad metadanymi. Gdy wybrano impact, dodać niewidoczny wcześniej description pod metadanymi, tylko jeśli wnosi nową informację. Usunąć powtórzenie impact w szczegółach. Jeśli wyświetlono skróconą część zdania, pozwolić jej rozwinąć się w miejscu do pełnej treści.
- [x] Przy wybranym artykule utrzymać widoczny tekst do zwinięcia, również podczas doładowania tłumaczenia lub analizy. Wyczyścić zapamiętany wariant przy zmianie wydania lub artykułu.
- [x] Sprawdzić brak opisu, ograniczony materiał, długie zdanie, tłumaczenie i oryginał. Zachować istniejące akcje i poprawny stan aria-expanded.

**Odbiór** — zdanie o poczcie i Teams pozostaje pod nagłówkiem w obu stanach, występuje dokładnie raz i nie znika w trakcie ładowania. Zwinięcie odtwarza poprzedni widok. Test powtórzyć dla wiadomości spoza pierwszej trójki.

## 4. P1 — poruszanie się po długiej analizie

Plik — components/digest-brief.tsx (MobileBrief, ReadingContent, BriefAnalysis).

- [x] W stałym pasku zachować „Wróć do wydania” i dodać „Spis tematów”. Na małej szerokości skrócić etykiety do „Wróć” i „Spis” z pełnymi nazwami dostępnymi dla czytników ekranu. Nie dublować obecnego spisu.
- [x] Spis otwierać nad aktualnym tekstem, z własnym przewijaniem. Wskazać bieżącą sekcję, uwzględnić „Co obserwować”, jeśli dostępne. Wybór zamyka spis, ustawia nagłówek pod paskiem i przenosi do niego fokus. Zamknięcie bez wyboru zachowuje pozycję. Escape i Wstecz zamykają najpierw spis, następnie analizę.
- [x] Pokazać dyskretną linię postępu pod paskiem, liczoną z przewinięcia kontenera analizy względem jego przewijalnej wysokości. Ukryć dla krótkich treści. Przeliczać po zmianie orientacji, rozmiaru tekstu i rozwinięciu źródeł. Nie ogłaszać każdego ruchu czytnikowi ekranu.
- [x] Zachować pozycję i fokus na liście po powrocie. Przetestować otwarcie analizy od początku i przez „Co obserwować” oraz zmianę wydania w tle.

**Odbiór** — z dowolnego tematu można przejść do innego w dwóch dotknięciach. Pasek nie zasłania tytułów. Postęp osiąga koniec po przewinięciu do dołu. Po zamknięciu analizy różnica pozycji listy nie przekracza 2 px przy niezmienionym układzie.

## 5. P1 — „Co obserwować” z terminem i notatką

Pliki — components/digest-brief.tsx, components/news-note-action.tsx, components/note-composer.tsx. Sprawdzić lib/ai-summary.ts i lib/digest-brief-job.ts pod kątem formatu sygnałów.

- [x] Pokazać termin, krótkie zdarzenie, jedno zdanie o znaczeniu oraz źródła. Gdy termin jest jednoznaczny, wyróżnić go typograficznie i nie powtarzać w tytule. Jeśli nie da się bezpiecznie rozdzielić tekstu, zachować oryginalny sygnał.
- [x] Dla próbki wyróżnić „31 maja 2027”. Zachować „w przyszłym roku” i „w ciągu dwóch tygodni” w brzmieniu źródła, gdy brakuje jednoznacznej daty odniesienia. Nie przeliczać terminów względem dnia otwarcia archiwum. Bez daty pominąć wiersz terminu.
- [x] Usunąć puste objaśnienia powtarzające sygnał. Zachować informację o niepewności, planowanym charakterze lub warunku wydarzenia. Bez podstaw w źródłach nie dopisywać konsekwencji.
- [x] Dodać „Do notatnika”. Ponownie użyć formularza notatki. Wstawić do edytowalnego szkicu treść sygnału, termin i źródło bez powtórzeń. Zapisać dopiero po potwierdzeniu. Formularz ma zachować dotychczasowe działanie poza analizą.
- [x] NewsNoteAction wymaga itemId. Dla jednego powiązanego wydarzenia użyć jego identyfikatora. Przy kilku różnych wydarzeniach dać wybór źródła z tytułem. Bez poprawnego powiązania nie przypisywać losowego artykułu. Sprawdzić możliwość samodzielnej notatki, a w razie jej braku ukryć akcję i udokumentować ograniczenie.
- [x] Sprawdzić anulowanie, błąd zapisu, ponowienie bez duplikatu, widoczność w Notatniku i powrót do tego samego punktu. Używać danych testowych.

**Odbiór** — konkretny termin można znaleźć bez czytania całego akapitu, względny termin nie staje się wymyśloną datą, zapisana notatka zawiera wybrany sygnał i właściwe źródło. Pusta lista nie pozostawia przycisku na ekranie głównym.

## 6. P2 — metadane, etykiety i ikony

- [x] Zastąpić „20 z 30 wydarzeń” etykietą „Analiza obejmuje 20 wydarzeń”. W nagłówku pozostawić łączną liczbę dnia. Liczyć unikalne identyfikatory jak w TodayBrief, sprawdzić odmianę dla 1, 2, 5, 12 i 22, PL i EN. Przy zerze lub niepewnym zakresie nie pokazywać mylącej liczby.
- [x] Użyć krótszych nazw znanych wydawców w mobilnych metadanych. Dla „The Guardian World” pokazać „The Guardian”. Zachować pełną nazwę kanału w szczegółach, filtrach i panelu rekomendacji. Stosować jawne mapowanie, bez obcinania nieznanych nazw i zmiany identyfikatorów.
- [x] Zastąpić domyślne trójkąty spójną ikoną rozwijania z używanej biblioteki. Zachować semantykę, stan rozwinięcia, widoczny fokus, co najmniej 44 × 44 px dla akcji i ograniczenie ruchu. Nie dodawać zbędnych ikon w sprawnym panelu ocen.

## 7. Kolejność wdrożenia i kontrola jakości

| Pakiet | Zakres | Warunek zakończenia |
| --- | --- | --- |
| A | 0, 1, 2 i 3 | Wspólny wybór zdań, źródła i stabilne rozwijanie przechodzą testy razem |
| B | 4 | Spis, postęp, powrót i Wstecz działają na obu rozmiarach |
| C | 5 | Terminy i notatki sprawdzone na danych testowych |
| D | 6 oraz odbiór całości | Porównanie z etapem 2 i raport regresji |

- [ ] Sprawdzić 320, 360, 390 i 430 px oraz desktop 1280 px. Uwzględnić oba motywy, PL i EN, powiększenie tekstu do 200%, dolny obszar bezpieczny, klawiaturę, telefon i czytnik ekranu. W raporcie odróżnić emulację od urządzeń fizycznych. **Wykonano emulację, klawiaturę i kontrolę drzewa dostępności. Pozostały telefon fizyczny i odsłuch czytnika ekranu.**
- [x] Na próbce 360 × 740 nad nawigacją mają zostać skrót, oba wejścia, pierwsza wiadomość i drugi tytuł. Na 390 × 844 także pełna druga wiadomość i trzeci tytuł. Przy większym tekście dopuścić przewijanie pionowe, bez ściskania czcionek i obcinania faktów.
- [x] Sprawdzić nowe i archiwalne wydanie, opóźniony skrót, brak AI, brak sieci przy zapisie, otwarte źródła, filtry, zakładki, doładowanie listy i rekomendacje. Porównać pozycję artykułu przed i po doładowaniu. Nie dodawać drugiego zapytania do AI na otwarcie strony.
- [x] Z katalogu daily-news-digest uruchomić pnpm lint:reader, pnpm typecheck:reader, pnpm test:reader i pnpm build:reader --webpack. Sprawdzić działającą aplikację pod http://127.0.0.1:3000/.
- [x] W docs/plans/dzisiaj-mobile/etap-3/README.md zapisać zrzuty przed i po, przykłady doboru faktów wraz ze źródłami, pomiary przesunięć i wyniki testów. Wymienić niewykonane próby i pozostałe ograniczenia.
