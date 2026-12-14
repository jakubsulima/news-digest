# Dzisiaj na telefonie — plan uproszczenia ekranu

13 grudnia 2026 · Wdrożono w kodzie · [Pomiary, zrzuty i ograniczenia](dzisiaj-mobile/README.md)

## Cel i punkt odniesienia

Po otwarciu czytnik ma pokazać datę i świeżość wydania, trzy najważniejsze wiadomości oraz wejście do podsumowania. Zachowujemy dolną nawigację, motywy, kolejność artykułów i dostęp do wszystkich akcji. Zakres obejmuje mobilny widok Today na stronie głównej. Bez zmian w rankingu, generowaniu treści, bazie i starszej wersji strony.

Pomiary z 13 grudnia w polskim wydaniu o 06:07, przy domyślnej wielkości tekstu

| Widok | Przed zmianami | Kryterium odbioru na tych samych treściach |
| --- | --- | --- |
| 360 × 740 | Pierwszy artykuł zaczyna się na wysokości 153 px. Dolny pasek zasłania metadane trzeciego. | Pierwszy artykuł zaczyna się do 110 px od góry. Wszystkie trzy tytuły, opisy i metadane mieszczą się nad nawigacją. |
| 390 × 844 | Widać trzy artykuły i początek długiego podsumowania. | Widać trzy artykuły, zwinięte podsumowanie i nagłówek „Pozostałe wydarzenia”. |
| Po przewinięciu | Od nagłówka podsumowania do kolejnej sekcji jest około 510 px. | Zamknięte podsumowanie zajmuje jeden wiersz o wysokości 48–56 px, jeśli tekst mieści się w jednej linii. |

Przy dłuższych tytułach i powiększeniu tekstu pozwalamy na przewijanie. Priorytetem jest pełny tytuł bez nakładania się elementów. Przed zmianami zachować ten sam zestaw treści do porównania, w tym długi tytuł i wiadomość bez tłumaczenia.

## 1. P0 — jeden nagłówek

Pliki w apps/reader — app/page.tsx, components/app-navbar.tsx, components/digest-run-panel.tsx, components/today.tsx, app/loading.tsx.

- [x] Ukryć osobny pasek marki o wysokości 56 px wyłącznie na mobilnym ekranie Today z załadowanym wydaniem. Dopasować szkielet ładowania i odstępy po przewinięciu.
- [x] Po lewej umieścić „Dzisiaj, 13 grudnia” (20 px) i „06:07 · 30 wydarzeń” (13 px). Zachować prawidłowe oznaczenie archiwum, odmianę liczebników i dostępną nazwę czasu wydania.
- [x] Po prawej zostawić ikonę odświeżania oraz menu źródeł. Zapewnić pola dotyku co najmniej 44 × 44 px, nazwy dla czytnika ekranu i widoczny fokus.
- [x] Zachować tekstowy stan pobierania, obsługę błędu i ponowienia. Sprawdzić pusty dzień, archiwum i powrót na początek z dolnej nawigacji.

## 2. P0 — trzy najważniejsze wiadomości

Plik — apps/reader/components/today.tsx, komponenty Today i Story.

- [x] W bieżącym wydaniu użyć „Najważniejsze dziś” (15 px, bez wersalików). W archiwum pozostawić „Najważniejsze”.
- [x] Wyróżnić tytuły (18 px, grubość 600–650). Opisy ustawić na 15 px, zwykła grubość, maksymalnie dwie linie w zwiniętym wierszu. Po rozwinięciu udostępnić cały opis i kontekst. Nie skracać tekstu w danych.
- [x] Pod opisem wyświetlić źródło i godzinę (13 px). Kategorię przenieść do szczegółów. Zachować rozróżnienie czasu dodania i publikacji oraz informacje o ograniczonym materiale i aktualizacji.
- [x] Zachować zakładkę przy tytule, wyciszyć niezapisany stan i powiększyć obszar dotyku do 44 px. Sprawdzić, że zapis nie rozwija artykułu.
- [x] Po etapach 1 i 2 zmierzyć oba widoki. Jeśli brakuje miejsca, zmniejszyć pionowe odstępy między wierszami przed rozważeniem dalszych skrótów.

## 3. P1 — podsumowanie na żądanie

Pliki — apps/reader/components/digest-brief.tsx (TodayBrief, ReferenceLinks, SourceActions) oraz components/today.tsx (BriefSlot).

- [x] Domyślnie zwinąć podsumowanie na telefonie. Dla zakresu day użyć „Podsumowanie dnia”, dla pozostałych „Ostatnie wydanie”. Czas czytania przypisać do pełnej analizy, jeśli dotyczy całego materiału.
- [x] Po rozwinięciu pokazać streszczenie, źródła, zakres przy częściowym pokryciu i dostęp do pełnej analizy. Przenieść notatkę i obie oceny do menu przy danym źródle. Zachować bezpośredni link do publikacji.
- [x] Zapewnić obsługę klawiaturą i powrót fokusu po zamknięciu menu. Przetestować opóźnione ładowanie, brak analizy i błąd. Wczytanie podsumowania nie może samo rozwinąć sekcji ani przesunąć czytanej wiadomości.

## 4. P1 — pozostałe wydarzenia i brak tłumaczenia

Plik — apps/reader/components/today.tsx, funkcja previewFor, komponent Story i filtry Today.

- [x] Ukryć nieaktywne „Nowe” i „Aktualizacje” z liczbą 0. Zostawić aktywny filtr nawet po wyzerowaniu wyników, możliwość powrotu do całego dnia i przycisk „Filtry”. Zachować zachowanie pierwszej wizyty.
- [x] Gdy brakuje tłumaczenia, użyć dostępnego oryginalnego tytułu z oznaczeniem języka. Stan tłumaczenia umieścić pomocniczo. Dopiero przy braku tytułu użyć nazwy źródła i „Pokaż oryginał”.
- [x] Sprawdzić zmianę filtrów, doładowanie listy, otwieranie szczegółów oraz zachowanie pozycji po powrocie.

## 5. Odbiór i kolejność wydania

- [x] Najpierw ocenić nagłówek i wiadomości, następnie podsumowanie i filtry. Po każdej grupie zapisać zrzuty 360 × 740 i 390 × 844. Porównać z tabelą przy identycznym wydaniu i stanie filtrów.
- [ ] Sprawdzić także 320 px, 430 px i desktop, oba motywy, PL i EN oraz powiększenie tekstu do 200%. Sprawdzić kontrast, kolejność fokusu, komunikaty czytnika ekranu i brak przewijania w poziomie. Na telefonie sprawdzić dolny bezpieczny obszar.
- [x] Dodać testy dla częściowego podsumowania, braku tłumaczenia, aktywnego filtra bez wyników i rozwijania pełnej treści. Sprawdzić, że inne zakładki i starszy widok zachowują dotychczasową nawigację.
- [x] Z katalogu daily-news-digest uruchomić pnpm lint:reader, pnpm typecheck:reader, pnpm test:reader i pnpm build:reader --webpack. Zapisać wyniki i odstępstwa obok porównania przed i po.
