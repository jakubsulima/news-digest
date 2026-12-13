# Dzisiaj na telefonie — podsumowanie i szczegóły wiadomości

13 grudnia 2026 · Etap 2 · Wdrożono w kodzie · [Wyniki i zrzuty](dzisiaj-mobile/etap-2/README.md)

[Pomiary po etapie 1](dzisiaj-mobile/README.md) · [Poprzedni plan](2026-12-13-dzisiaj-mobile.md)

## Decyzja o pierwszym ekranie

Pierwszy ekran ma dać czytelnikowi krótkie podsumowanie i wybór między analizą a listą wiadomości. W etapie 1 zwinięty wiersz „Ostatnie wydanie” zajmuje 52 px, ale nie zdradza zawartości. Ośmiominutowa analiza wymaga dwóch rozwinięć. Na szerokości 360 px przesuwa „Pozostałe wydarzenia” z 1056 do 13 254 px.

Zmieniamy wcześniejsze kryterium zmieszczenia trzech wiadomości bez przewijania. Na wydaniu z 13 grudnia o 06:07, przy domyślnej wielkości tekstu, sprawdzamy następujące cele.

| Widok | Co musi być widoczne nad dolnym paskiem |
| --- | --- |
| 360 × 740 | Data, skrót, oba dostępne wejścia do analizy, pełna pierwsza wiadomość i tytuł drugiej |
| 390 × 844 | To samo oraz pełna druga wiadomość i tytuł trzeciej |
| 320 px lub tekst 200% | Dopuszczalne przewijanie pionowe, pełne etykiety, brak nakładania i poziomego przewijania |

Kolejność na telefonie — data i czas → podsumowanie → trzy najważniejsze wiadomości → pozostałe wydarzenia → dolna nawigacja. Zachowujemy aktualny nagłówek, zakładki, dwa motywy, PL i EN. Widoki filtrowane zachowują pierwszeństwo wyników. Desktop i starszy widok strony pozostają bez zmian układu.

## 1. P0 — pokazać wartość wydania od razu

Pliki w apps/reader — components/today.tsx (BriefSlot), components/digest-brief.tsx (TodayBrief), app/loading.tsx.

- [x] Przenieść pojedynczy blok podsumowania nad „Najważniejsze dziś” w mobilnym widoku całego dnia. Zachować zgodną kolejność wizualną i klawiaturową. Nie powielać żądań ani treści dla czytników ekranu.
- [x] Użyć „Podsumowanie dnia” dla zakresu day i „Podsumowanie wydania” dla ostatniego przebiegu. Przy częściowym pokryciu wyświetlić np. „20 z 30 wydarzeń” według obecnego licznika unikalnych wydarzeń.
- [x] Pokazać od razu 1–2 pełne zdania z istniejącego streszczenia. Wybierać zdania zawierające konkretne informacje. Jeśli skrót powtarza pierwszy nagłówek, uwzględnić drugie zdanie z dodatkowym kontekstem. Zachować pełny tekst w widoku czytania.
- [x] Dodać główną akcję „Czytaj analizę · 8 min” z rzeczywistym czasem oraz drugą „Co obserwować”, gdy istnieją odpowiednie treści. Przy samym streszczeniu użyć „Czytaj całość”, jeśli jest dłuższe. Nie wyświetlać pustych akcji.
- [x] Zachować niezależne ładowanie wiadomości. Zarezerwować miejsce na skrót podczas oczekiwania. Przy braku lub błędzie pokazać listę i zachować obsługę ponowienia. Jeśli czytelnik już przewinął, utrzymać pozycję czytanego artykułu po nadejściu danych.

**Odbiór** — bez dotykania ekranu widać konkretną informację z podsumowania. Jedno dotknięcie otwiera wybraną treść. Sprawdzić także archiwum, pusty dzień i aktualizację wydania w trakcie czytania.

## 2. P0 — naprawić przyciski szczegółów

Pliki — components/today.tsx (Story), components/news-note-action.tsx.

- [x] Usunąć rozmiar ikonowy przy widocznej etykiecie Notatka. Obecnie przycisk ma 36 px szerokości, a zmierzona zawartość 51 px. Dopasować szerokość do tekstu i zachować wariant ikonowy w pozostałych miejscach.
- [x] Po opisie umieścić „Pokaż tekst oryginalny” i osobny link „Czytaj w [źródło]”. Rozróżnić rozwijanie treści w aplikacji od otwierania strony wydawcy.
- [x] Ujednolicić wygląd „Notatka” i „Oznacz jako przeczytane”. Dla przeczytanej wiadomości pokazać „Oznacz jako nieprzeczytane”. Przy braku miejsca przejść do dwóch pełnych wierszy. Pola dotyku co najmniej 44 × 44 px, odstęp minimum 8 px.
- [x] Zachować zakładkę przy tytule. Po zamknięciu notatki przywrócić fokus do jej przycisku i pozostawić wiadomość otwartą.

**Odbiór** — ikona i etykieta mieszczą się w obrysie, także po zmianie stanu. Dotknięcie dowolnej akcji nie zwija artykułu. Sprawdzić polskie i angielskie etykiety oraz długie nazwy wydawców.

## 3. P0 — przenieść oceny do panelu „Dostosuj rekomendacje”

Plik — components/today.tsx (Story, vote). Wydzielić panel z zachowaniem istniejącej obsługi feedback.

- [x] Zastąpić widoczne pod artykułem rzędy ocen jednym przyciskiem, który wysuwa panel od dołu. Otwieranie i zamykanie panelu nie zmienia ocen.
- [x] Dla tematu pokazać „Więcej podobnych tematów” i „Mniej podobnych tematów”. Dla każdego dostępnego źródła pokazać nazwę i wybór „Częściej” lub „Rzadziej”. Uwzględnić nazwę źródła w dostępnej nazwie przycisku.
- [x] Dla jakości użyć jednoznacznych powodów „To powtórka” i „Materiał niskiej jakości”. Zachować obecne identyfikatory, zaznaczenie, cofanie ponownym dotknięciem i przywracanie poprzedniego stanu po błędzie.
- [x] Zapewnić widoczne zamknięcie, Escape, fokus wewnątrz panelu i powrót do przycisku otwierającego. Przy wielu źródłach przewijać panel niezależnie od strony.

**Odbiór** — w szczegółach nie występują powtarzające się przyciski „Mniej”. Na danych testowych sprawdzić dodanie i cofnięcie oceny, brak źródła, kilka źródeł oraz błąd zapisu.

## 4. P1 — osobny widok analizy i szybki powrót

Pliki — components/digest-brief.tsx (BriefAnalysis, ReferenceLinks), components/today.tsx. Wykorzystać istniejące dane tego samego wydania.

- [x] Na telefonie otwierać pełnoekranowy widok czytania z przewijaniem niezależnym od listy. Zostawić listę zamontowaną w tle i wyłączyć jej interakcje. Udostępnić „Wróć do wydania” oraz obsłużyć systemowe Wstecz.
- [x] „Czytaj analizę” otwiera początek z pełnym streszczeniem, „Co obserwować” prowadzi prosto do odpowiedniego nagłówka. Dodać zwijany spis tematów z przejściem do konkretnych sekcji.
- [x] Zgrupować odnośniki pod „Źródła (liczba)” przy właściwym fragmencie. Zachować dostęp do publikacji, notatek i ocen. „Pełna treść · 1 źródło” pokazać jako zwykłą metadaną bez obramowania przycisku.
- [x] Przy wyjściu odtworzyć pozycję, fokus, rozwinięty artykuł i doładowane pozycje. Nie zmieniać daty wydania. Nie podmieniać czytanej analizy po nadejściu nowego wydania.

**Odbiór** — po przejściu do końca analizy i powrocie ten sam element listy pozostaje w tej samej pozycji z tolerancją 2 px przy niezmienionym układzie. Pełna analiza nie zwiększa wysokości listy.

**Zależność** — etapy 1 i 4 wydać razem, aby obie akcje prowadziły od razu do celu. Etapy 2 i 3 można wdrożyć wcześniej.

## 5. P1 i P2 — jakość skrótów i porządek na liście

- [x] **P1** W podglądach użyć krótkiego pełnego zdania, a gdy go brakuje, skracać na granicy wyrazów z zachowaniem liczb i jednostek. Dodać test dla „około 35 państw”, dat i wartości procentowych. Po rozwinięciu zachować pełny tekst.
- [x] **P2** Gdy „Cały dzień” jest jedynym wyborem i żaden filtr nie jest aktywny, pokazać licznik dnia obok nagłówka z jednoznaczną etykietą „30 w całym dniu”. Nie sugerować, że zostało 30 kolejnych pozycji. Zachować „Filtry” i reset przy aktywnych filtrach.
- [x] **P2** Porównać dwa wpisy o orjson z badanego wydania ze źródłami. Ustalić, czy to powtórzenie, czy aktualizacja. Udokumentować wynik przed ewentualną zmianą grupowania. Nie usuwać tematów wyłącznie na podstawie podobnych tytułów.

## 6. Weryfikacja przed wydaniem

- [x] Rozszerzyć components/today.test.tsx o zakres podsumowania, brak sekcji, niepełne dane, skróty i stany przycisków. W teście przeglądarkowym sprawdzić powrót, fokus, zapis na danych testowych i brak przesunięć przy opóźnionym podsumowaniu.
- [x] Porównać zrzuty etapu 1 i 2 na tych samych treściach przy 360 × 740 i 390 × 844. Zapisać start, szczegóły, panel rekomendacji, początek analizy, „Co obserwować” oraz powrót. Pomierzyć pozycję artykułu przed i po załadowaniu podsumowania.
- [ ] Sprawdzić także 320, 430 i 1280 px, PL i EN, jasny i ciemny motyw, tekst 200%, klawiaturę, czytnik ekranu i telefon z dolnym obszarem bezpiecznym. Odnotować niewykonane próby.
- [x] Uruchomić z katalogu daily-news-digest polecenia pnpm lint:reader, pnpm typecheck:reader, pnpm test:reader i pnpm build:reader --webpack. Zapisać wyniki, odstępstwa i zrzuty w docs/plans/dzisiaj-mobile/etap-2/.
