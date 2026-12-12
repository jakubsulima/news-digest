# Dzisiaj · szybki przegląd wydarzeń

Propozycja przebudowy strony głównej. Zmienia układ opisany w [planie całodziennego przeglądu](2026-12-11-calodzienny-przeglad.md). Zachowujemy ranking, zakres dnia, historię zmian i personalizację.

## Pierwsze spojrzenie

Czytelnik ma od razu poznać trzy najważniejsze fakty, a tuż pod nimi przeczytać, co z nich wynika. Do tego momentu nie musi niczego rozwijać ani wybierać filtra.

Przykład na telefonie z fikcyjną treścią. Symbol ☆ oznacza zakładkę.

```text
Dzisiaj · 12 grudnia          Odśwież  ⋯
Wydanie 08:40 · 27 wydarzeń

Najważniejsze

Miasto wydłuża kursy metra             ☆
Od piątku ostatnie pociągi odjadą
godzinę później.
07:50 · Transport · 3 źródła

Wraca nocna linia na lotnisko          ☆
Autobusy pojadą co pół godziny
od północy do piątej.
07:20 · Transport · Aktualizacja

Dworzec zamyka wejście od parku        ☆
Przez dwa tygodnie pasażerowie
wejdą od strony rynku.
06:45 · Infrastruktura · 2 źródła

Podsumowanie dnia
W weekend łatwiej będzie dojechać
nocą na lotnisko. Przy przesiadce
na dworcu trzeba jednak uwzględnić
dłuższe dojście do peronów. [1] [2]
Pełna analiza i co obserwować  ↓

Pozostałe wydarzenia           Filtry
Cały dzień   Nowe 7   Aktualizacje 3

Tytuł kolejnego wydarzenia             ☆
Jedno zdanie z najważniejszym faktem.
…
```

Na komputerze zachować tę samą kolejność i jedną kolumnę tekstu. Na obu ekranach wyróżnić tytuły grubością pisma, opisy zostawić w normalnym kontraście, wyciszyć metadane. Cienkie linie oddzielają wydarzenia. Podsumowanie wyróżnia delikatne tło. Kolor akcentu pomaga rozpoznać aktywny filtr, zmianę lub zapisaną pozycję.

## Co łączymy

| Obecnie | Po zmianie |
| --- | --- |
| Panel pobierania nad wydaniem, data i liczniki w kilku miejscach | Jeden nagłówek z datą, godziną publikacji, liczbą wydarzeń i odświeżaniem. Źródła i przebieg pobierania w menu. Błąd z właściwym ponowieniem widoczny od razu. |
| Opis tylko przy wyróżnieniach, czasem zamiast faktu widać sam skutek | Każdy tytuł ma pod spodem jedno krótkie zdanie o tym, co się stało. Źródła, czas i zmiana niżej. |
| Filtry przerywają lekturę, skrót ucięty po dwóch liniach, a po otwarciu ponownie pojawiają się wstęp i wyróżnienia | Cały akapit podsumowania i przypisy bezpośrednio po wyróżnieniach. Rozwinięcie dodaje wyłącznie dalszą analizę, cytowania i „Co obserwować”. |
| Kilka rzędów kategorii, statusów i sortowania | Jeden pasek szybkiego wyboru. Działy, tagi i kolejność pod „Filtry”. Aktywne ustawienia widoczne z możliwością wyczyszczenia. |

## Zasady czytania

- **Jedno wydarzenie, jedna pozycja.** Pierwsze trzy pochodzą ze wspólnej listy. Dalej kontynuujemy od czwartego. Przy jednym lub dwóch pokazujemy tyle, ile jest. Przy braku kolejnych pomijamy pusty nagłówek. Odnośniki w analizie mogą wskazywać te same wydarzenia bez powtarzania ich kart.
- **Opis uzupełnia tytuł.** Preferować zgodny z wersją i językiem fakt z podsumowania, następnie pierwsze treściwe zdanie tłumaczenia lub materiału. Pomijać zdania powtarzające nagłówek. Jeśli brak wiarygodnego opisu, zostawić tytuł i oznaczenie ograniczonego materiału. Nie dopowiadać skutków. W szczegółach pokazywać tylko dodatkowy kontekst, oryginał, poprzednią wersję oraz linki do źródeł.
- **Podsumowanie łączy fakty.** Docelowo 2–3 zdania o wspólnym kontekście lub konsekwencjach potwierdzonych w źródłach. Bez ponownego wyliczania tytułów. Odróżnić cały dzień od ostatniego pobrania. Jeśli opisano część dnia, podać zakres przy przypisach. Nie skracać istniejącego tekstu w połowie zdania. Przy braku AI wydarzenia pozostają czytelne. Jeśli wersja zastępcza wyłącznie powtarza tytuły, pominąć ją i pokazać krótki status.
- **Filtry dotyczą całego dnia.** Po wyborze filtra lub sortowania pokazać pasek i jedną listę wyników od pierwszego dopasowania, również spośród wyróżnionych. W tym trybie pominąć ogólne podsumowanie, żeby nie sugerowało opisu wyników. „Cały dzień” odtwarza układ domyślny. Przy pierwszej wizycie pominąć informację o zmianach od poprzedniej wizyty.
- **Akcje przy wydarzeniu.** Zakładka zawsze pod ręką. Tytuł otwiera szczegóły z notatką, stanem przeczytania i ocenami tematu, źródła, powtarzalności i jakości. Zachować zarządzanie źródłami, doładowanie listy i przejście do poprzedniego dnia.
- **Aktualizacje bez utraty miejsca.** Gotowe podsumowanie trafia tylko do zgodnego wydania. Zachować pozycję czytania, szkic i otwarty artykuł. Nowe wydanie czeka na „Pokaż nowe”, z możliwością powrotu do lektury. Przy pustym dniu pokazać pobieranie lub ostatnie dostępne wydanie z rzeczywistą datą.

## Kolejność wdrożenia

1. W [Today](../../apps/reader/components/today.tsx) przenieść filtry niżej. Z [DigestBriefCard](../../apps/reader/components/digest-brief.tsx) wydzielić widoczny akapit z przypisami i oddzielną analizę. Zachować interakcje przy cytowaniach i dotychczasowy wariant strony za flagą.
2. W [getToday](../../apps/reader/lib/today.ts) udostępnić krótkie zdanie dla każdej pozycji bieżącej strony, także po filtrowaniu i doładowaniu. Pełne teksty pobierać po otwarciu. Ujednolicić wygląd pozycji i sprawdzić, czy generowane podsumowania dodają kontekst. Jeśli nadal wyliczają nagłówki, poprawić instrukcję generowania na przykładach z przypisami.
3. Połączyć [panel pobierania](../../apps/reader/components/digest-run-panel.tsx) z nagłówkiem [strony](../../apps/reader/app/page.tsx). Zachować odświeżanie statusu i ponawianie. Uprościć pasek filtrów i sprawdzić przywracanie pozycji.
4. Porównać widoki przed zmianą i po niej na tych samych danych. Zmierzyć rozmiar odpowiedzi i czas do wyświetlenia trzech tytułów.

## Kryteria odbioru

- [ ] Przy 390 × 844 px i standardowym tekście widać trzy typowe tytuły z opisami. Następny element to podsumowanie. Długie tytuły i powiększony tekst mogą przesunąć treść niżej bez ucinania faktów.
- [ ] Bez kliknięcia można przeczytać cały skrót. Otwarcie analizy nie powtarza wstępu ani listy wyróżnień. Każde wydarzenie ma jeden identyfikator na liście także po „Pokaż więcej”.
- [ ] Filtr znajduje wydarzenie z pierwszej trójki. Wyczyszczenie przywraca podsumowanie i zakładkę. Brak wyników daje prosty powrót do całego dnia.
- [ ] Sprawdzone dla 0, 1, 3 i ponad 15 wydarzeń, opóźnionego AI, awarii, wcześniejszego dnia oraz nadejścia nowego wydania podczas pisania notatki.
- [ ] Sprawdzone przy 320, 390 i 1280 px, w PL i EN, obu motywach, z klawiaturą i powiększonym tekstem.
