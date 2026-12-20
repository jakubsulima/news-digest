# Dzisiaj — jedno wydarzenie, jedna karta

Plan wdrożenia dla widoku „Dzisiaj”. Priorytetem jest usunięcie powtórek w obrębie wybranego dnia, także po doładowaniu kolejnych stron. Kilka kart może pozostać otwartych jednocześnie.

## 1. Odtworzyć powtórkę

W `apps/reader/components/today.tsx` pierwsze trzy elementy i reszta pochodzą z rozłącznych fragmentów jednej listy. W `apps/reader/lib/today-model.ts` funkcja `mergeDay` łączy publikacje według `story_cluster_id`. To nie wyklucza dwóch identyfikatorów dla tego samego wydarzenia ani powtórek przy dołączaniu stron. Przyczyna zgłoszonego przypadku wymaga potwierdzenia.

- Na kopii problematycznego wydania porównać obie karty przed i po „Pokaż więcej”. Sprawdzić identyfikator wiadomości, grupę wydarzenia, wydanie, oryginalny adres, tytuł i czas. Oddzielić powielony rekord od dwóch relacji oraz od powtórzonego tłumaczenia.
- Utrwalić przypadek w anonimowych danych testowych. Dołożyć wariant, w którym duplikat trzeciego newsa trafiłby na drugą stronę.

## 2. Najpierw usunąć powtórki

1. W modelu dnia rozpoznać ten sam artykuł po identyfikatorze wiadomości lub potwierdzonym adresie kanonicznym. Przy porównaniu adresów pominąć znane parametry śledzące, zachować parametry określające treść. Jeśli potrzebny jest adres, dodać go do wyniku `today_headings` przez nową migrację. Zachować obecne łączenie wersji jednego wydarzenia.
2. Jeśli relacje różnych redakcji trafiły do osobnych grup, sprawdzić `digest-builder/stage-runners/story-clustering.ts`. Powiązać relacje po zgodności faktów, podmiotów i czasu. Sam wspólny temat lub podobny tytuł nie wystarcza. Przetestować dwie różne decyzje tej samej instytucji tego samego dnia.
3. Przed liczeniem wyników, rankingiem i podziałem na strony zbudować jedną stabilną listę wydarzeń. Zachować najnowszą wersję, wcześniejsze wersje oraz powiązania z materiałami źródłowymi i analizą. Nie usuwać oryginalnych rekordów, notatek ani zakładek. Aktualizację oznaczać na istniejącej karcie.
4. Wybrać do trzech różnych wydarzeń do „Najważniejszych”. Kolejne unikalne wydarzenie uzupełnia wolne miejsce. „Pozostałe wydarzenia” zawierają wyłącznie resztę. Przy dołączaniu strony odrzucać powtórną odpowiedź dla tego samego kursora. Zachować spójne liczniki i kolejność.
5. Po zmianie filtra lub sortowania pokazać każdy pasujący news raz. Gdy sekcja „Najważniejsze” znika, jej wydarzenia nadal można znaleźć w wynikach. Po powrocie do „Cały dzień” przywrócić podział. Nie ukrywać wydarzeń w kolejnych dniach na podstawie samego faktu przeczytania.

## 3. Uprościć kartę

- W `today.tsx` pod nagłówkiem umieścić kategorię, godzinę i klikalną nazwę źródła z ikoną. Link jest osobnym elementem obok przycisku rozwijania. Przy długiej nazwie pozwolić na zawinięcie tekstu. Gdy brakuje adresu, zostawić nazwę bez linku.
- W `digest-brief.tsx` po rozwinięciu od razu pokazać analizę. Usunąć widoczny nagłówek „Analiza wiadomości”. W szczegółach zachować dodatkowe źródła, ocenę materiału i uzupełniające streszczenie. Nie powtarzać głównego linku ani identycznego tekstu. Przy braku analizy pokazać dostępne streszczenie.
- W jednym rzędzie umieścić ikony notatki, stanu przeczytania, rekomendacji i szczegółów. Zachować zakładkę przy tytule. Zapewnić nazwy po polsku i angielsku, widoczny fokus, obsługę klawiatury oraz pola dotyku co najmniej 44 × 44 px. Rozróżnić aktywne stany ikon.
- Lekko przygasić przeczytane nagłówki z zachowaniem kontrastu. Zachować ręczne oznaczanie przeczytania. Dodać krótkie rozwijanie z zachowaniem pozycji nagłówka i obsługą ograniczenia animacji. Nie zwijać innych otwartych kart.

## 4. Warunki odbioru

- W `today-model.test.ts` sprawdzić przypadki 0–3 wydarzeń, powtórki między wydaniami, dodatkowego źródła, aktualizacji i dwóch podobnych, ale różnych zdarzeń. Dla 25 unikalnych wydarzeń i 2 kopii oczekujemy 3 wyróżnionych i 22 pozostałych po doładowaniu.
- W `infra/tests/today.cjs` sprawdzić po każdym doładowaniu, że obie sekcje nie mają wspólnych wydarzeń, także przy różnych identyfikatorach artykułów. Powtórzyć po filtrowaniu, powrocie z archiwum i odświeżeniu. Sprawdzić zgodność liczników i brak pustego nagłówka drugiej sekcji.
- W `today.test.tsx` i w przeglądarce sprawdzić właściwą analizę oraz dostęp do wszystkich źródeł, dwóch otwartych kart, notatki, zakładki, cofnięcia przeczytania i rekomendacji. Zastąpić test widocznego nagłówka sprawdzeniem treści wybranej analizy.
- Zweryfikować szerokości 320, 390 i 1280 px, powiększenie tekstu, oba motywy oraz PL i EN. Uruchomić testy czytnika, kontrolę typów, build webpack i test przeglądarkowy.
- Wdrożyć w dwóch osobnych zmianach. Najpierw poprawić listę i potwierdzić wynik na zgłoszonym wydaniu, potem zmienić wygląd. Pozwala to niezależnie wycofać zmiany wizualne.
