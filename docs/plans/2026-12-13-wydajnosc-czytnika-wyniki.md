# Czytnik — weryfikacja zmian 4–7

## Uruchomienie

Przed włączeniem funkcji bazodanowych zastosować migracje z prefiksem `202612130640`. Wszystkie nowe przełączniki w `apps/reader/.env.example` mają domyślną wartość 0. Ustawienie 1 włącza wybraną funkcję po ponownym uruchomieniu aplikacji.

| Zmienna | Zakres |
|---|---|
| READER_DAY_CACHE | Surowe nagłówki maksymalnie 8 wydań, 4 MiB i 60 s. Wersja rejestru zmienia się także przy retencji. Szczegóły pobierają bieżącą i ostatnią różniącą się wersję. |
| READER_FEED_SQL | Historia i okres od wizyty, wszystkie lub nieprzeczytane. Dla latest i top limit + 1, dla rankingu osobistego cały pasujący zbiór. Liczniki są przeliczane na każdej stronie. Kursor v2 jest ważny godzinę. |
| READER_RANK_SNAPSHOT | Wymaga SQL. Od 500 kandydatów, 5 minut ważności, do trzech kontekstów na konto. Czyszczenie przy kolejnym zapisie. |
| DIGEST_BATCH_WRITE | Jeden zapis partii z dzierżawą w v2. Wyłączenie przywraca indywidualne aktualizacje w kolejnej partii. |
| READER_DEFER_CARDS | Eksperyment z wyrenderowaniem pierwszych 10 kart, z zachowaniem 20 rekordów w odpowiedzi. |

Przy wycofaniu wyłączyć migawki przed SQL. Klient po 409 zastępuje listę świeżą pierwszą stroną. Stare kursory nadal korzystają z wcześniejszej ścieżki. Przełącznik `READER_TIMINGS=1` włącza pomiary etapów i odczytów. W przeglądarce znaczniki `reader.brief.detected` i `reader.brief.rendered` pozwalają rozdzielić wykrycie zapisu i montaż treści.

## PostgreSQL 17

Lokalny kontener bez sieci, wyłącznie dane syntetyczne. Schemat testowy zawierał zastępcze funkcje auth i pustą tabelę public.allowed_reader_emails wymaganą przez historyczną migrację 004. Nowe migracje sprawdzono na pustym schemacie aplikacji i po dodaniu newsa.

Pojedyncze czasy w ms z `infra/supabase/tests/reader-feed-performance.sql`, bez transferu HTTP i wykonania rankingu w aplikacji. Koszt liczników wchodzi już w czas RPC. Dla migawek użyto syntetycznych decyzji.

| Wiersze | latest | top | Liczniki top | Kandydaci dla rankingu | Zapis migawki | Odczyt strony 5 |
|---:|---:|---:|---:|---:|---:|---:|
| 500 | 3,9 | 1,0 | 0,6 | 10,6 | 1,8 | 1,5 |
| 5000 | 8,2 | 3,6 | 2,5 | 74,8 | 9,0 | 4,9 |
| 50000 | 48,7 | 27,7 | 20,7 | 785,0 | 78,6 | 37,4 |

Indeks próbny dla top skrócił sam wybór 21 ID, ale przy 50 tys. rekordów czas całej funkcji zmienił się z 27,7 na 26,8 ms. Migracja nie dodaje go. Przy dużym zbiorze należy ocenić także rozmiar żądania zapisu migawki i czas całej sesji.

Porównanie SQL z TypeScript można powtórzyć w katalogu projektu na pustej testowej bazie po migracjach. Zmienna TEST_DATABASE_URL powinna wskazywać wyłącznie tę bazę.

```sh
fixture=$(mktemp)
psql "$TEST_DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 -v export_fixture=1 -f infra/supabase/tests/reader-feed-page.sql > "$fixture"
READER_SQL_FIXTURE="$fixture" pnpm test:reader
```

Porównanie obejmuje pięć stron po 20 rekordów, dwa sortowania i obie polityki. Testy osobno sprawdzają zmianę członkostwa, brak wizyty i izolację kont. Próba zapisu wzbogacenia obejmuje cztery artykuły, wycofanie zmian po błędzie, obcy artykuł, ponowienie i utratę dzierżawy. Nie wykonano płatnych wywołań AI ani pobrań z rzeczywistych źródeł. Przed włączeniem zapisu porównać czas do publikacji, poprawność briefów, pokrycie źródeł i koszt na rzeczywistych przebiegach.

## Chromium

Node 22.21.1, Webpack, build `WH_5JnJ27DgWQYb41-8KS`, 390 × 844, opóźnienie symulatora 50 ms, rozgrzewka i po trzy próby. To krótkie porównanie wariantów. Do oceny p95 potrzebna jest pełna seria 30 prób. Pomiar przeglądarkowy korzystał z domyślnych odczytów bez nowych RPC.

| Metryka | 20 kart domyślnie | Eksperyment z 10 kartami |
|---|---:|---:|
| Dokument /news w bajtach | 251 058 | 197 758 |
| Po kompresji w bajtach | 16 219 | 15 606 |
| Koniec pobierania dokumentu | 269 ms | 270 ms |
| Pierwszy widoczny tytuł | 456 ms | 453 ms |
| Przewinięcie historii do 20. pozycji | 76 ms | 124 ms |
| Suma przesunięć układu do przewinięcia | 0,064 | 0,767 |

Pozostawić 20 kart. Domyślna lista mieści się w 250 KiB. Czas pierwszego widocznego tytułu nie osiągnął 350 ms. Wariant 10 kart zwiększył koszt pierwszego przewinięcia. Dla orientacji pojedyncza próba przed zmianami na Webpacku dała 378 931 bajtów dokumentu i 18 010 po kompresji.

Testy Chromium sprawdzają oba języki, szerokość telefonu i desktopu, kompaktowe i pełne doładowanie dnia oraz powrót do karty na piątej stronie historii jednym dodatkowym żądaniem listy. Symulator przechwytuje kliknięcie przed otwarciem szczegółów i odświeża stronę listy.
