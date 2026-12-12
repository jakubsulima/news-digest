# Dzisiaj · cały dzień na jednym ekranie

Plan wdrożenia · 11 grudnia 2026 · Daily News Digest · stan roboczy develop przy 7059b01

**Cel czytelnika.** Po otwarciu widzę, co jest ważne, co doszło od mojej wizyty i co zmieniło się w znanych sprawach. Mam dostęp do wszystkich opublikowanych dziś wydarzeń z każdego pobrania. Mogę wybrać lepsze źródła i zapisać materiał bez opuszczania „Dzisiaj”.

**Uzgodnione** — podstawowy ekran to „Dzisiaj”. Kolejne pobrania uzupełniają dzień. Dodatkowe źródła dobieramy wspólnie po rozmowie o zainteresowaniach. Priorytet treści to Polska i UE, z większym udziałem polityki. Źródła polskie i zagraniczne powinny dostarczać tekst odpowiedni do streszczenia po polsku. Plan obejmuje błędy i wydajność. Pozostałe wartości liczbowe są propozycjami do sprawdzenia. Plan nie zmienia ustawień, źródeł, kodu ani danych produkcyjnych.

## 1. Jak ma wyglądać korzystanie

| Miejsce | Co widzę | Co mogę zrobić |
|---|---|---|
| Górny pasek | Dzisiaj · 11 grudnia · ostatnia publikacja 15.10 | Pobrać newsy, sprawdzić dostępność źródeł, otworzyć „Moje źródła” |
| Najważniejsze | Do 3 różnych wydarzeń. Krótki tytuł, jedno zdanie o konsekwencji, źródło i poziom potwierdzenia | Rozwinąć w miejscu, przeczytać źródło, zapisać, ocenić |
| Zmiany od wizyty | 7 nowych · 3 aktualizacje · 25 wydarzeń dzisiaj | Dotknięcie licznika filtruje tę samą listę. „Cały dzień” przywraca pełny widok |
| Pełne podsumowanie | Krótki wstęp i przycisk rozwinięcia z godziną, czasem czytania i zakresem | Czytać dotychczasowe sekcje, cytowania, „Co obserwować”, dodać notatkę |
| Wszystkie wydarzenia | Zwięzłe wiersze z godziną i działem. Filtry działów z licznikami, „Najnowsze” i „Najważniejsze” | Przejrzeć poranek po kolejnym pobraniu, doczytać w miejscu, porównać źródła |
| Na końcu | Informacja o brakach, np. „Dwa kanały nie odpowiedziały” | Zobaczyć brakujące źródła. Opcjonalnie zgłosić „Brakuje mi tematu” |

**Przykład odbioru.** Rano opublikowano 18 różnych historii. Po południu przyszło 7 nowych, 3 aktualizacje i 4 powtórki. Wynik to 25 osobnych kart, w tym 3 wyróżnione na górze i 22 pozostałe. Po wybraniu „Nowe” widać dokładnie 7, nawet jeśli część znalazła się w pierwszej trójce. Przyciski filtrów zastępują wyróżnienia pojedynczą listą wyników. Po pustym trzecim pobraniu pozostaje 25. Przeczytanie nie usuwa karty z dnia.

**Zachowanie podczas czytania.** Jeśli użytkownik przewinął listę, gotowa aktualizacja pokazuje „Pokaż 7 nowych i 3 zmiany”. Kliknięcie aktualizuje listę i zachowuje możliwość powrotu do miejsca czytania. Ukończenie AI samo podmienia wyłącznie treść podsumowania. Rozwinięty artykuł, szkic notatki, stan zakładki i przewinięcie pozostają. Na telefonie widoczne akcje ograniczyć do zapisu i menu. Pozostałe akcje mają nazwy, działają dotykiem i klawiaturą, także bez najechania kursorem.

## 2. Gdzie obecnie ubywa wiadomości

| Etap | Ustalenie z repozytorium | Decyzja |
|---|---|---|
| [Pobieranie RSS](../../apps/reader/lib/digest-builder/source-item-intake.ts) | Przyjmowane są daty dzisiejsza i wczorajsza według Warszawy. Brak daty i starsze wpisy są odrzucane. Dalszy filtr domyślnie ma 72 godziny. | Pokazać osobno przyczyny odrzucenia. Uzgodnić okno dat z ustawieniem godzinowym. Zachować rozróżnienie między datą artykułu i dniem publikacji w czytniku. |
| [Pozyskiwanie pełnej treści](../../apps/reader/lib/digest-builder/stage-runners/enrichment.ts) | Na przebieg wybieranych jest do 40 artykułów do pierwszego lub ponownego pobrania, partiami po 4. Kilka artykułów może dotyczyć tego samego wydarzenia. Domyślne ustawienia wymagają czytelnej wersji. | W pierwszej kolejności sprawdzać po jednym obiecującym artykule na różne wydarzenia. Dopiero potem kolejne warianty. |
| [Wybór wydarzeń](../../apps/reader/lib/digest-builder/stage-runners/editorial-scoring.ts) | Domyślny limit 20 na pobranie, do 4 na wydawcę, limity działów 10 + 8 + 2 + 1 + 2 = 23. Oba algorytmy traktują cele jako górne granice. | Najpierw połączyć pobrania. Potem sprawdzić, ile unikalnych historii odpada tylko przez liczbę miejsc. |
| [Publikacja](../../apps/reader/lib/digest-builder/stage-runners/reader-publication.ts) | Jeden rekord wiadomości na grupę artykułów. Ponowny wybór zastępuje m.in. identyfikator przebiegu i treść. | Przechować lekki, trwały zapis przynależności do każdego opublikowanego wydania. |
| [Podsumowanie](../../apps/reader/lib/digest-brief-job.ts) | Dwie ścieżki wejścia do AI mają granice 10 i 20 historii oraz wymagania jakościowe. | Wszystkie karty dnia dostępne niezależnie od AI. Podsumowanie jasno wskazuje zakres. |
| [Ekran główny](../../apps/reader/app/page.tsx) | Pobiera ostatnie podsumowanie oraz ranking ostatniego przebiegu. Przy zapisanym podsumowaniu lista służy głównie do licznika. | Oddzielić listę dnia od tekstu AI i stanu aktualizacji. Wszystkie trzy elementy powiązać z właściwą datą i wydaniem. |

To są ustawienia domyślne i zachowanie kodu. Faktyczne limity konta, skuteczność kanałów i liczba brakujących tematów wymagają sprawdzenia na historii pobrań.

## 3. Zakres prac i kryteria odbioru

### Etap A · pomiar i testy przed zmianą

- [ ] Przygotować powtarzalny zestaw z trzema pobraniami z przykładu, dwoma wydawcami opisującymi jeden temat, aktualizacją bez nowego faktu, błędem źródła, pustym wydaniem i powolnym AI. Dodać dzień poprzedni, przejście przez północ i 501. wiadomość z zakładką.
- [ ] Na dostępnej, odczytowej próbce ostatnich 10–14 dni zestawić dla każdego przebiegu liczbę kanałów, sukcesów, wpisów RSS, grup wydarzeń, grup z czytelną treścią, kwalifikujących się, wybranych, opublikowanych oraz uwzględnionych przez AI. Dla dnia liczyć unikalne identyfikatory grup. Wybierać wyłącznie aktywną wersję decyzji, bez podwajania przez ranking porównawczy.
- [ ] Rozdzielić przyczyny braków. Osobno błędy kanałów, brak daty, wiek, wykluczenia, brak pełnego tekstu, niski wynik, duplikaty, limit działu, wydawcy i całego wydania. Przy wielu powodach podać jedną przyczynę główną i dodatkowe etykiety. Przy brakującej historii zaznaczyć luki.
- [ ] Zmierzyć rozmiar odpowiedzi, liczbę odczytanych rekordów, czas do trzech nagłówków i czas od kliknięcia do udostępnienia wiadomości. Włączyć `pnpm test:reader` w [CI](../../.github/workflows/reader-ci.yml). Dodać testy przeglądarkowe dla ścieżki głównej z fikcyjnymi danymi.

**Odbiór** — odtworzone wyniki sprzed zmian, jedna tabela strat według działu i porównywalny scenariusz do pomiarów po wdrożeniu. Dane testowe wystarczą do rozpoczęcia prac nad ekranem.

### Etap B · dzienny zbiór wydarzeń i niezawodna publikacja

- [ ] Ustalić dzień według `digest_runs.report_date` w strefie Europe/Warsaw. Pobranie rozpoczęte przed północą zostaje przy przypisanym dniu. W czasie pierwszej aktualizacji nowego dnia pokazać ostatni dostępny dzień z jawną datą. Jeśli nie ma danych, wyświetlić zachętę do pobrania. Po przerwie można otworzyć poprzedni dzień.
- [ ] Dodać migrację w [infra/supabase/migrations](../../infra/supabase/migrations) i zaktualizować [typy bazy](../../apps/reader/lib/database.types.ts). Proponowana tabela `digest_publications` zawiera identyfikator przebiegu, datę wydania, grupę wydarzenia, identyfikator wiadomości, kolejność, dział, datę artykułu, wynik, skrót wersji treści i niewielki zapis karty wraz z użytymi źródłami. Klucz unikalny to przebieg i grupa. Indeks według daty, grupy i przebiegu. Odczyt techniczny tylko na serwerze. Stany czytelnika pozostają osobne.
- [ ] W [etapie publikacji](../../apps/reader/lib/digest-builder/stage-runners/reader-publication.ts) zapisywać powiązania partią z faktycznie zapisanych wiadomości. W v2 sprawdzać ważność dzierżawy etapu przy zapisie i zatwierdzaniu. W v1 zachować zgodność ze stanem etapu. Widoczność zaczyna się po sukcesie `reader_publication`. Czas publikacji pochodzi z zakończenia tego etapu. Nie uzależniać widoczności kart od późniejszego sukcesu AI ani finalizacji.
- [ ] Ponowienie tego samego etapu zastępuje jego niezatwierdzony zestaw, bez dopisywania duplikatów. Niepełny lub anulowany przed publikacją przebieg pozostaje niewidoczny. Błąd AI po publikacji zachowuje karty. Nie korzystać z samych tymczasowych `story_snapshots`, które podlegają czyszczeniu.
- [ ] Zaprojektować retencję zapisów kart na 7 dni z ochroną bieżącego i ostatniego dostępnego wydania. Sprawdzić zależność od przycinania historii przebiegów. Nie usuwać zapisanych wiadomości, notatek ani ich odniesień. Dla starszych wydań korzystać z udanych publikacji, aktywnych decyzji, `story_updates` i istniejących wiadomości tam, gdzie da się potwierdzić przypisanie. Nie obiecywać pełnej rekonstrukcji brakującej historii.
- [ ] Grupować po `story_cluster_id`. Każde wydarzenie ma pierwsze pojawienie się tego dnia, ostatnią istotną zmianę i najnowszą zatwierdzoną wersję. Ten sam artykuł w kilku źródłach daje jedną kartę z wariantami. Nie scalać na podstawie samego podobieństwa tytułów. Osobno testować przypadki, gdy mechanizm grupowania nadał różne identyfikatory temu samemu wydarzeniu.
- [ ] Porównywać z poprzednią opublikowaną wersją, także z poprzedniego dnia. Zmiana punktów, kolejności lub formatowania nie tworzy aktualizacji. Dodatkowe potwierdzenie pokazać jako „Doszło źródło”. Przy zmianie treści pokazać zmieniony fragment lub obie wersje. Powracający temat bez zmian pozostaje dostępny z oznaczeniem „Wcześniej”, poza licznikiem nowości.

**Odbiór** — przykład daje 25 kart po każdym odświeżeniu i ponowieniu. Wczorajsza i dzisiejsza wersja mają właściwe źródła. Nieudana próba publikacji nie podmienia porannych treści. Po awarii AI cały dzień jest czytelny.

### Etap C · ekran główny i czas ładowania

- [ ] Dodać jeden serwerowy odczyt dnia w `lib/today.ts`, używany przez [stronę główną](../../apps/reader/app/page.tsx) i kolejne strony. Zwracać datę, wersję zestawu, datę ostatniej udanej publikacji, liczniki, trzy wyróżnienia, pierwsze 12 pozostałych nagłówków i kursor. Wersję oprzeć o ostatnią zatwierdzoną publikację i dzień. Szczegóły, pełne warianty źródeł i historyczne porównania pobierać na żądanie.
- [ ] Najpierw scalać dzień i stosować filtry, potem obliczać liczniki i dzielić na strony. Użyć stałego porządku z identyfikatorem grupy przy remisach. Kursor zawiera dzień, wersję, filtr, sortowanie i pozycję. Przy nowej publikacji przypiąć widok do aktualnie czytanej wersji do czasu odświeżenia. Zweryfikować użytkownika na serwerze. Stany, notatki i oceny pobierać partiami dla zwróconych kart.
- [ ] Na ścieżce startowej usunąć wywołanie pełnego [rankingu historii](../../apps/reader/lib/reader-feed.ts). Korzystać z wyniku i działu utrwalonych przy publikacji. Pierwsze miejsce zajmuje najważniejsza redakcyjnie historia dnia, kolejne dwa uwzględniają preferencje i różnorodność działów. Rezerwować kolejne miejsce dla innego działu tylko przy zbliżonej wadze historii. Nie wymuszać trzech pozycji, gdy brakuje materiału. Dla źródła z ograniczonym materiałem pokazać fakt i zastrzeżenie, bez dopisanej interpretacji.
- [ ] Rozdzielić [podsumowanie](../../apps/reader/components/digest-brief.tsx) na wspólny skrót oraz rozwijaną analizę. W pierwszej wersji podpis „Podsumowanie ostatniego pobrania · 15.10”. Przy braku tekstu AI użyć zwykłych kart. Później przygotować wejście AI z najważniejszych wydarzeń całego dnia, zachowując istniejące limity, walidację, zamrożone źródła i wersje starych zadań. Wtedy podać faktyczny zasięg, np. „Opisano 16 z 25 wydarzeń”. Właściwe odnośniki do wcześniejszych publikacji pobierać z zapisanej wersji. Nie podmieniać źródła tekstu sprzed kilku godzin na najnowszy artykuł.
- [ ] W [panelu aktualizacji](../../apps/reader/components/digest-run-panel.tsx) rozróżnić „Pobieram”, „Wiadomości gotowe, trwa podsumowanie”, „Podsumowanie gotowe”, „Bez AI”, „Część źródeł niedostępna” i „Pobieranie przerwane”. Tylko jeden przycisk ponawiania odpowiedniego etapu. Wyświetlać datę treści niezależnie od wyniku ostatniej próby. Bez zielonego „aktualny” dla wczoraj.
- [ ] Odczytywać krótki status tylko przy widocznej karcie, bez nakładania żądań. Przy zmianie stanu publikacji odświeżyć karty dokładnie raz. W v2 po potwierdzeniu działania mechanizmu wznawiania ograniczyć cykliczne wywołania `POST /advance` z przeglądarki do kontrolowanego odzyskiwania. Pozostawić zgodną ścieżkę v1 i sprawdzić zamknięcie karty podczas pracy.
- [ ] Dodać oddzielny znacznik ostatniej wyświetlonej wersji „Dzisiaj” w `reader_profiles`. Obecny [znacznik wizyty](../../apps/reader/lib/reader-profile.ts) dotyczy listy newsów. Utrzymać granicę poprzedniej wizyty przez całą sesję czytania. Przesunąć znacznik tylko do wersji rzeczywiście pokazanej na widocznym ekranie, monotonicznie między kartami, bez zerowania na odświeżeniu po AI. Pierwsza wizyta pokazuje „Pierwszy przegląd dnia”. Status „Nieprzeczytane” pozostaje niezależny.

**Odbiór** — ekran 390 × 844 pokazuje trzy typowe nagłówki przed długim tekstem. Wszystkie wiadomości dostępne bez przejścia do „Newsów”. Brak pobierania 500 pełnych rekordów na wejściu. Po publikacji treści są dostępne przy najbliższym odczycie statusu. Testy obejmują 320, 390 i 1280 px, PL i EN, jasny i ciemny motyw, duży tekst, obsługę klawiaturą i zachowanie szkicu.

### Etap D · wspólne dobieranie źródeł i opinie na ekranie głównym

**Pierwszy wybór robimy w rozmowie.** Ustalamy brakujące tematy, języki, przykładowe firmy lub regiony, oczekiwaną głębokość i akceptację płatnych artykułów. Dla każdej luki wskazujemy kilka konkretnych źródeł z uzasadnieniem. Dopiero po wyborze sprawdzamy kanał w aplikacji, pokazujemy przykładowe nagłówki i zatwierdzamy zmiany. Nie potrzeba do tego osobnego czatu AI w czytniku.

| Dział | Kanały w katalogu startowym | Włączone w pliku |
|---|---:|---:|
| Geopolityka | 34 | 31 |
| Biznes | 25 | 21 |
| Bezpieczeństwo | 18 | 3 |
| AI | 8 | 0 |
| Oprogramowanie | 27 | 0 |
| **Razem** | **112** | **55** |

Wyliczenie z [katalogu](../../config/rss-sources.json) za pomocą [obecnego mapowania](../../apps/reader/lib/feed-categories.ts). Aplikacja korzysta przede wszystkim z tabeli `reader_sources`. Te liczby nie opisują aktualnych subskrypcji użytkownika. Przy porównaniu rozróżnić kanał przypięty, aktywny, zablokowany, oczekujący na ocenę i nieobecny w katalogu.

#### D1 · pilotaż Polska i Unia Europejska

**Pierwszy wybór do sprawdzenia.** Zacząć od krótkich wiadomości krajowych, jednego źródła instytucjonalnego i zagranicznej redakcji zajmującej się UE. Dołożyć drugą perspektywę z Polski i testować kolejne kanały tylko tam, gdzie brakuje tematów. Przed dodaniem sprawdzić w bazie, czy źródło już istnieje, także pod innym adresem.

| Kolejność | Kandydat | Co ma wnosić | Co udało się potwierdzić i co pozostało |
|---|---|---|---|
| 1 | [Interia Wydarzenia · Kraj](https://wydarzenia.interia.pl/kraj) | Bieżące decyzje Sejmu, rządu i prezydenta. W ogólnym dziale wybrać sprawy publiczne. | Dostępna była [treść przykładowego artykułu o ustawach](https://wydarzenia.interia.pl/kraj/news-prezydent-zdecydowal-w-sprawie-glosnych-ustaw-wiekszosc-podp,nId,23586469). Potwierdzić kanał i odrzucanie materiałów lokalnych bez znaczenia ogólnopolskiego. |
| 1 | [Rada UE · komunikaty po polsku](https://www.consilium.europa.eu/pl/about-site/rss/) | Etap prac nad przepisami, stanowiska państw i porozumienia. Oznaczyć źródło jako instytucjonalne. | Oficjalna strona wskazuje [kanał RSS](https://www.consilium.europa.eu/pl/rss/pressreleases.ashx). Dostępna była [treść komunikatu](https://www.consilium.europa.eu/pl/press/press-releases/2026/03/26/eu-customs-council-and-parliament-agree-on-landmark-reform/). Nie udało się odczytać samego XML narzędziem przeglądowym. |
| 1 | [Eunews · wydanie angielskie](https://www.eunews.it/en/) | Zagraniczna relacja z Brukseli, negocjacje i głosowania. | Dostępna była [treść relacji z Parlamentu Europejskiego](https://www.eunews.it/en/2026/03/26/parliament-backs-tighter-migration-rules-despite-divisions-approving-the-controversial-returns-regulation/). Sprawdzić dostępność kanału dla wydania EN. |
| 2 | [Notes from Poland · Politics](https://notesfrompoland.com/category/politics/) | Polska polityka po angielsku, szersze tło instytucjonalne i relacje z UE. | Dostępny był [obszerny artykuł o wecie](https://notesfrompoland.com/2026/12/01/polands-president-vetoes-government-bill-to-resolve-status-of-illegitimately-appointed-judges/). Odczyt kanału niepotwierdzony. Sprawdzić, czy polska i angielska wersja tego samego wydarzenia łączą się w jeden temat. |
| 2 | [OKO.press](https://oko.press/) | Pogłębione teksty o instytucjach i polityce krajowej. Oddzielić analizy od informacji. | Dostępny był [przykład tekstu o Trybunale Konstytucyjnym](https://oko.press/jak-naprawic-trybunal-konstytucyjny-w-podzielonej-polsce). Sprawdzić RSS, odsiać zapowiedzi i materiały wyłącznie audio. |
| Rezerwa | [Parlament Europejski · kanały PL](https://www.europarl.europa.eu/at-your-service/pl/stay-informed/rss-feeds), [Polskie Radio · National](https://www.polskieradio.pl/395/7808) | Komunikaty parlamentarne i dodatkowe wiadomości o Polsce. | Parlament publikuje wykaz RSS, lecz przy otwarciu strony narzędzie napotkało weryfikację przeglądarki. Polskie Radio wskazuje kanał National i publikuje [artykuły tekstowe](https://www.polskieradio.pl/395/7784/Artykul/3729148,nawrockis-constitutional-panel-weighs-stronger-presidency-in-poland). Sprawdzić, czy wpisy prowadzą do tekstu. |

W istniejącym katalogu sprawdzić najpierw **EU Commission Press Corner, Euronews World, OSW, Bankier Wiadomości i 300Gospodarka**. Zweryfikować faktyczny udział przydatnych artykułów o Polsce i UE w dziennym zestawie. W przypadku Komisji Europejskiej oraz Rady rozróżniać komunikat instytucji od niezależnego potwierdzenia. Kilka redakcji powielających tę samą depeszę nie powinno podbijać wiarygodności wydarzenia.

**Warunek przyjęcia źródła.** Widoczność przykładowego tekstu w przeglądarce nie przesądza o wyniku w czytniku. W pilotażu użyć zwykłego mechanizmu pobierania w środowisku testowym i sprawdzić zasady wykorzystania materiałów wydawcy. Nie obchodzić logowania, paywalla ani ograniczeń dostępu.

1. Wykryć i zweryfikować kanał RSS/Atom, adresy artykułów, daty i język. Brak działającego kanału oznaczyć jako osobną blokadę. Sam adres działu nie wystarcza. Przed testem nowego kanału uzyskać akceptację wyboru.
2. Dla każdego kandydata zebrać do 20 kolejnych różnych artykułów tekstowych, także nieudane pobrania. Po minimum 10 próbach proponowany próg to 80% przydatnych tekstów. Kanał o mniejszej próbie pozostaje w ocenie. Rejestrować osobno awarie, materiał płatny, za krótki, audio/wideo oraz przypadki bez tekstu.
3. [Analizator](../../apps/reader/lib/readable-content.ts) musi zwrócić `readable`, a zapisany `enriched_text` faktycznie zawierać treść artykułu. Ręcznie sprawdzić co najmniej trzy losowe wyniki na kanał pod kątem menu, reklam, urwanego tekstu i odnośników. Odróżnić brak próby pobrania przez limit 40 od błędu wydawcy. Przy niskiej skuteczności najpierw rozważyć inne źródło tego samego wydarzenia.
4. Sprawdzić, czy [pakiet materiałów](../../apps/reader/lib/brief-source-material.ts) zawiera właściwe akapity z pełnego tekstu. W trzech przykładach porównać polski opis z materiałem źródłowym. Wymagać poprawnego wskazania aktora, decyzji, etapu prac, daty i liczb oraz działającego linku. Rażąca niezgodność wstrzymuje automatyczne użycie opisu. Nie przypisywać korzystnej oceny kanałowi, gdy streszczenie powstało z tekstu innego wydawcy.
5. Oceniać przydatność dla dnia. Pokazać odsetek czytelnych tekstów, liczbę nowych wydarzeń, trafnych aktualizacji i wartościowych potwierdzeń oraz koszt czasowy. Kanał z samymi tytułami lub zajawkami nie jest podstawą polskich podsumowań.

#### D2 · więcej polityki bez utraty ważnych tematów

- [ ] Dodać przecinające się filtry „Polska”, „UE” i „Polityka” ponad pięcioma obecnymi działami. Decyzja UE wpływająca na polską energetykę może mieć wszystkie trzy oznaczenia i pozostawać w biznesie. Łączna liczba wydarzeń jest liczbą unikalnych grup. Rozpoznawać temat na podstawie treści i instytucji, bez automatycznego przypisywania każdego tekstu z polskiej domeny do Polski.
- [ ] Rozszerzyć [ocenę materiału](../../apps/reader/lib/digest-builder/stage-runners/editorial-scoring.ts) oraz wstępny wybór tekstów do pobrania o polskie i angielskie warianty nazw instytucji i czynności, m.in. Sejm, Senat, rząd, weto, ustawa, wybory, Komisja Europejska, Rada UE, PE i TSUE. Rozróżniać skróty w kontekście. Obecna korekta dla geopolityki wynosi +10 albo −12 za dopasowanie do głównie angielskiej listy. Znieść automatyczną karę dla zidentyfikowanych decyzji krajowych i europejskich. Zmiana ma działać przy wyborze, zanim materiał trafi do AI.
- [ ] Próbnie wyróżnić w pierwszych 12 różnych wydarzeniach do trzech ważnych tematów polskich i dwóch unijnych, w tym politykę. To cel przy wystarczającej liczbie wartościowych historii. Temat wspólny może spełniać oba cele i zajmuje jedno miejsce. Pierwsze miejsce pozostaje dla najważniejszego wydarzenia dnia bez względu na kraj. Priorytet mają decyzje, projekty, głosowania, zmiany personalne w instytucjach i ich skutki. Komentarze i sondaże wyraźnie oznaczać. Nie mnożyć kart o kolejnych wypowiedziach dotyczących jednej sprawy.
- [ ] Testy porównawcze obejmują polski i angielski opis tego samego głosowania, dwie odrębne ustawy procedowane tego samego dnia, odróżnienie wniosku od przyjęcia prawa oraz źródła o sprzecznych twierdzeniach. Zachować przypisanie wypowiedzi, nie rozstrzygać sporu na podstawie liczby kopii depeszy.

#### D3 · opisy po polsku także poza długim podsumowaniem

- [ ] Dla każdej karty z dostatecznym tekstem zapewnić polski nagłówek i 1–2 zdania „Co się stało” oraz tam, gdzie źródło to uzasadnia, „Co to zmienia dla Polski lub UE”. Zachować oryginalny tytuł, język i link. Oddzielić propozycję ustawy, przyjęcie przez izbę, podpis i wejście w życie. Nie dopowiadać skutków.
- [ ] Wykorzystać zweryfikowane fragmenty istniejącego podsumowania tylko przy jednoznacznym powiązaniu z daną wersją wydarzenia. Dla pozostałych zagranicznych historii generować krótkie opisy po publikacji w małych paczkach z pełnotekstowych fragmentów. Klucz zapisu obejmuje grupę, skrót materiału, język i wersję instrukcji. Bez powtórnego generowania dla identycznego tekstu, odświeżenia strony lub zmiany samej punktacji.
- [ ] Zadania opisów muszą mieć limit kosztu na dzień, ograniczone ponowienia, niezależny stan i kontrolę poprawności podanych faktów. W pilotażu zmierzyć dodatkowe koszty przed szerszym włączeniem. Przy niedostępnym AI pokazać oryginał z etykietą „Polski opis w przygotowaniu” lub „Opis niedostępny”. Dostarczenie opisu nie tworzy nowego wydarzenia. Nie zastępować zaakceptowanej treści po błędzie.

#### D4 · wybór i oceny bez wychodzenia z „Dzisiaj”

- [ ] **„Moje źródła” na ekranie głównym.** Panel ładowany po otwarciu, z filtrami działów, wyszukiwaniem nazwy i polem na adres strony lub artykułu. Pokazać, ile unikalnych tematów wniósł kanał, ile razy dostarczył dodatkowe potwierdzenie, kiedy ostatnio działał i jakie ma przykładowe publikacje. Przy małej próbie napisać „Zbieram dane”. Nie sumować wkładów kilku kanałów jako liczby unikalnych historii dnia.
- [ ] **Przegląd przed zastosowaniem.** Dla nowego kanału użyć [wykrywania RSS/Atom](../../apps/reader/lib/source-discovery/repository.ts), sprawdzenia duplikatów, ponownej walidacji przy zapisie i podglądu. Dla istniejącego zaproponować włączenie lub zmianę trybu. Zamiast pełnego zestawu ustawień przesyłać tylko wskazane zmiany. Pokazać zakres wspólny dla operatorów, wymagać uprawnienia operatora na serwerze i umożliwić cofnięcie. Nowy kanał zapisany jako wyłączony ma wymagać świadomego włączenia. Nie zamieniać zablokowanych kanałów w automatyczne bez decyzji.
- [ ] **Zmiana od następnego pobrania.** Zachować zamrożony zestaw na ponowienie bieżącego pobrania. Przed zatwierdzeniem sugestii sprawdzić, czy źródło nadal ma oczekiwany stan. Obsłużyć „Zastosuj”, „Pomiń”, „Nie proponuj ponownie” oraz cofnięcie. Przy awarii doboru nie przywracać zablokowanych źródeł ze starego zestawu. Odróżnić świadomie pustą listę od braku konfiguracji. Nie przełączać trybu automatycznego samym oddaniem głosu.
- [ ] **Ocena pod wiadomością.** Obecna akcja na głównej ma tryb `likeOnly`. Pozostawić szybkie „Więcej takich” i dodać „Mniej” oraz wybór powodu. Oddzielić temat, konkretne źródło, powtórkę i jakość. Dla wielu źródeł pozwolić wskazać oceniany kanał po nazwie. Przykład „Więcej o energetyce, mniej od tego wydawcy” tworzy dwie niezależne preferencje. Cofnięcie jednej pozostawia drugą.
- [ ] **Spójność zapisu.** Rozszerzyć [API ocen](../../apps/reader/app/api/news-items/%5Bid%5D/feedback/route.ts) o wybrany cel. Serwer sprawdza jego przynależność do pokazanej historii. Użyć `reader_source_id` jako trwałej tożsamości przy zapisie i odczycie, niezależnie od kolejności wariantów lub zmiany nazwy. W [sygnałach](../../apps/reader/lib/preference-signals.ts) uwzględnić migrację kluczy opartych na nazwie, zgodność starszych ocen i spójny zapis. Interfejs odczytuje wszystkie aktywne oceny. Usunięcie opinii nie może dawać dodatniej premii w [ocenie źródeł](../../apps/reader/lib/source-quality.ts). Jedna opinia ma jeden skutek także po ponowieniu żądania.
- [ ] **Uzasadnienie.** Wyjaśnić zmianę po polsku, np. „Będziemy częściej wybierać podobne tematy od następnego pobrania”. Wagi działów do podsumowania pobierać po ujednoliconym identyfikatorze, np. `software` dla „Software / IT”. Zachować oryginalną etykietę do wyświetlenia. Rozróżnić ocenę treści od zgody na zmianę subskrypcji. Preferencje użytkownika są prywatne. Nie traktować braku kliknięcia, notatki ani zbiorczego odczytu jako głosu.
- [ ] **Ocena próby po kilku wydaniach.** Porównać liczbę nowych tematów, dodatkowych potwierdzeń, błędów i powtórek na kanał. Pokazywać maksymalnie trzy sugestie jednocześnie, wraz z przyczyną. Przy zmianach w doborze tekstu zachować wersję algorytmu, dotychczasowe progi jakości i jednoznaczne źródła. Nie wyłączać wartościowego kanału tylko dlatego, że często potwierdza inne publikacje.

**Odbiór** — można wybrać źródło, ocenić konkretny wariant i cofnąć ocenę na „Dzisiaj”. Ocena B nie trafia do A po zmianie kolejności źródeł. Testy obejmują zmianę nazwy, dwa konta, niedostępny kanał, podwójne kliknięcie, odrzuconą sugestię i ponowienie trwającego pobrania.

### Etap E · zwiększenie liczby różnych wydarzeń

1. **Najpierw wykorzystać dotychczasowe pobrania.** Dzienny zbiór nie ma limitu 20. Nie zmieniać ustawień konta bez wyboru użytkownika. Jeśli użytkownik pobiera wiadomości tylko raz dziennie, samo łączenie wydań niczego nie doda. Dla tego przypadku potrzebny jest kolejny krok.
2. **Zwiększyć odsetek nowych historii w kolejnym pobraniu.** Oddzielić kolejne potwierdzenie istniejącej historii od nowego wydarzenia. Przy wyborze najpierw obsłużyć nowe i istotnie zmienione tematy. Nowe potwierdzenie dołączyć do istniejącej karty. Niezmienione powtórki nie powinny zużywać puli nowych miejsc. Porównać obie wersje algorytmu na tych samych wejściach.
3. **Zaproponować profil „Szeroki dzień”.** Testować 30 miejsc na pobranie. Dla włączonych działów proporcjonalnie rozdzielić 30 miejsc według obecnych ustawień, a niewykorzystane oddać najwyżej ocenionym pozostałym działom. Działy ustawione na zero pozostają wyłączone. Zachować limity wydawcy, reguły wiarygodności, świeżość, wykluczenia i ochronę przed powtórkami. W trybie ręcznych twardych limitów pokazywać ostrzeżenie o zbyt niskiej sumie. Nie obniżać progów, żeby zapełnić listę.
4. **Jeśli po pomiarze nadal brakuje pełnych tekstów**, porównać 40 i 60 kandydatów przy tym samym czasie pracy. Najpierw po jednym wariancie na grupę, następnie alternatywny wydawca, jeśli pierwszy wariant jest nieczytelny. Zachować listę kandydatów i postęp na ponowienie. Ograniczyć współbieżność RSS i połączenia do jednego wydawcy. Zmierzyć wpływ na całkowity czas. Przed podnoszeniem limitów podzielić duże zapytania po identyfikatorach także w publikacji.
5. **Opcjonalne uzupełnianie w ciągu dnia.** Najpierw pozostawić ręczne pobieranie. Po osobnym włączeniu przez użytkownika można zaproponować poranek, południe i wieczór według Warszawy. Obecny harmonogram tylko wznawia rozpoczęty proces. Automatyczny start wymaga operatora, jego ustawień, jednego uruchomienia na przedział oraz ochrony przed równoległym pobraniem i powtórnym naliczeniem kosztu AI. Bez automatycznego uruchamiania na każde otwarcie strony.

**Odbiór** — profil szeroki dostarcza więcej unikalnych wydarzeń tam, gdzie obecnie blokują je limity. Pokazać różnicę w liczbach dla każdego dnia próbki. Porównać jakość ręcznie, wykluczyć niedozwolone tematy i wzrost udziału duplikatów. Sam szerszy wybór nie zwiększa liczby wywołań długiego podsumowania. Dodatkowe polskie opisy z D3 mają odrębny budżet. Gdy braki wynikają z awarii kanałów, wrócić do etapu D.

## 4. Naprawy z audytu i wydajność

Poniższe usterki odtworzono wcześniej na danych testowych lub wykryto w kodzie. Naprawy wspólnych mechanizmów wykonać przed ponownym użyciem ich na stronie głównej. Zmiany dotyczące wyłącznie „Newsów” mogą wejść osobno, bez blokowania dziennego zestawu.

| Priorytet | Zadanie i miejsce zmiany | Test odbioru |
|---|---|---|
| Wysoki | [Pamięć listy](../../apps/reader/components/news-feed.tsx) przechowuje pełne dane. Zapisywać filtry i punkt powrotu w obrębie konta, przywracać kolejne strony według świeżej wersji. Czyścić przy wylogowaniu. | Nowy tytuł po odświeżeniu pozostaje widoczny. Powrót zachowuje pozycję i zakładkę. Zmiana konta nie przywraca poprzedniej listy. |
| Wysoki | [API listy](../../apps/reader/app/api/news-feed/route.ts) zamienia brak limitu na 0, potem 5. Uzgodnić domyślną wielkość strony dla pierwszego wejścia i filtrów. Oddzielić ją od limitu publikacji. Jeden licznik „Pokazano X z Y” aktualizuje się po każdej zmianie. | Przy 20 wynikach i stronie 20 przełączenie sortowania daje 20. Sprawdzić pustą listę, ostatnią stronę, szybkie zmiany filtrów i anulowanie żądania. |
| Wysoki | [Wersja podstawowa](../../apps/reader/lib/reader-feed-ranking.ts) i [v2](../../apps/reader/lib/recommendation-policy/reader-ranking.ts) mają sortować „Najnowsze” po dacie artykułu, następnie pierwszym pojawieniu się i stabilnym ID. Bez daty użyć jawnie oznaczonego czasu pierwszego pojawienia. Wyłączyć przemieszczanie między grupami przy tej opcji. | Przy wspólnym czasie wyboru godzina 13.00 wyprzedza 09.00. Brak luk i powtórek po doładowaniu. |
| Wysoki | Zbiorczy odczyt obejmuje wyłącznie jawny zakres rozwiniętych sekcji. [Zapis stanu](../../apps/reader/lib/reader-item-states.ts) dzielić na partie do 100, zwracać potwierdzone ID. Jedna zmiana stanu UI na partię. Zdarzenia wysyłać paczkami, oznaczyć jako zbiorcze. | 15 rozwiniętych i 5 zwiniętych daje 15 zapisów i jedną paczkę zdarzeń. Przy 101 pozycjach sprawdzić błąd drugiej partii i cofnięcie tylko zmienionych pozycji. |
| Wysoki | [Odczyt wiadomości](../../apps/reader/lib/news.ts) ogranicza pulę do 500 przed filtrowaniem. Dla zapisanych zacząć od stanów użytkownika. Dla historii zastosować filtrowanie i stabilny kursor przed pobraniem pełnych treści. Zachować globalny porządek personalizacji. | Zakładka na pozycji 501 jest dostępna. Po oznaczeniu ostatniej karty strony jako przeczytanej kursor nie zaczyna od początku. |
| Średni | Ograniczyć zapytania. Pobierać tylko potrzebne kolumny. Grupować zapisy tagów i statystyk źródeł wykonywane obecnie osobno. Obserwacje źródeł agregować poza pierwszym renderowaniem. Mierzyć liczbę żądań i wielkość danych. | Dla 20, 100 i 500 elementów historii stała liczba odczytów pierwszego widoku o tej samej zawartości. Brak dodatkowego zapytania na każdą kartę. |
| Średni | [Notatnik](../../apps/reader/app/notebook/page.tsx) otrzymuje nawigację desktopową. Szczegóły zachowują dozwolony lokalny powrót do „Dzisiaj”, notatnika i listy. Uprościć panel filtrów mobilnych i udostępnić zakładkę jednym dotknięciem. | Powrót do właściwej sekcji i filtrów. Pusty wynik wyszukiwania odróżniony od pustego notatnika. |

## 5. Wydanie i decyzja o rozszerzeniu

| Kolejność | Zakres | Warunek przejścia dalej |
|---|---|---|
| 1 | A oraz testy usterek | Scenariusze odtwarzalne bez zewnętrznych usług. |
| 2 | B i zapis dzienny w tle | Liczba unikalnych tematów zgadza się z sumą zbiorów udanych publikacji. Jedna historia nie pojawia się dwukrotnie. |
| 3 | C, świeżość i najważniejsze poprawki | Przegląd całego dnia działa bez AI. Zmiana wydania nie gubi miejsca ani działań użytkownika. |
| 4 | D1–D2 i D4, pilotaż źródeł PL/UE | Czytelnik widzi wkład źródeł, potrafi zmienić decyzję i otrzymuje oczekiwane tematy. |
| 5 | D3 i E, polskie opisy i szerszy wybór | Porównanie pojedynczych zmian na tych samych wejściach wykazuje poprawę pokrycia. Utrzymane limity jakości, kosztów i czasu. |

**Proponowane miary sukcesu.** Wszystkie opublikowane historie dostępne po rozwinięciu dnia. Zero duplikatów tej samej grupy. Po 15 sekundach użytkownik potrafi wskazać dwa ważne wydarzenia i jedną konsekwencję. Porównać medianę oraz 95. percentyl czasu do trzech nagłówków i publikacji przy tym samym profilu urządzenia i sieci, minimum 30 powtórzeń wariantu na danych testowych. Pierwszy widok powinien pobierać mniej danych niż dotychczas i nie spowalniać przy rosnącej historii. Wzrost czasu do publikacji o ponad 10% w próbie szerszego wyboru wymaga ponownej oceny przed włączeniem.

**Testy przed wdrożeniem.** Uruchomić `pnpm test:reader`, `pnpm typecheck:reader`, `pnpm knip` i `pnpm build:reader` w Node 22. Lokalny test przeglądarkowy pod `http://127.0.0.1:3000/`. Na jednorazowej bazie sprawdzić migrację, ograniczenia dostępu, wyścig dwóch procesów, wygaśnięcie dzierżawy, ponowienia, retencję i przejście czasu letniego. W CI użyć odpowiedzi testowych AI. W poprzednim audycie przeszło 286 testów, typy i Knip. Lokalny build przez Webpack działał, domyślny Turbopack zatrzymało ograniczenie portów.

**Wycofanie.** Osobne przełączniki dla widoku dnia, szerszego wyboru i zmian podsumowania. Najpierw uruchomić zapis w tle, potem podgląd dla operatora. W razie błędu wrócić do widoku ostatniej publikacji, pozostawić zapisane dane i dokończyć aktywne zadania według ich wersji. Zmiany kanałów cofać osobno na podstawie poprzedniego stanu. Aktualizować dokumentację po potwierdzeniu zachowania.
