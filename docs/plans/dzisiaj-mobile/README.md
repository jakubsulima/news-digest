# Dzisiaj na telefonie po zmianach

[Plan i kryteria odbioru](../2026-12-13-dzisiaj-mobile.md) · 13 grudnia 2026

Wszystkie zrzuty pokazują to samo polskie wydanie z 06:07, 30 wydarzeń, filtr „Cały dzień”, bez nowych wiadomości i aktualizacji. Wykorzystano odczyt danych wydania z domyślnymi wagami kategorii, bez osobistych zakładek i ocen. Pomiary w Chrome dotyczą pikseli CSS przy domyślnej wielkości tekstu.

| Ekran | Przed | Nagłówek i wiadomości | Po wszystkich zmianach |
| --- | --- | --- | --- |
| 360 × 740 | [Zrzut](przed-360.png) · artykuły od 153 do 693 px | [Zrzut](naglowek-360.png) · 94–561 px | [Zrzut](po-360.png) · 94–561 px, pasek od 671 px |
| 390 × 844 | [Zrzut](przed-390.png) · artykuły od 153 do 693 px | [Zrzut](naglowek-390.png) · 94–538 px | [Zrzut](po-390.png) · 94–538 px, pasek od 775 px |

Zwinięte podsumowanie zajmuje 52 px na obu ekranach. Wcześniej sekcja zajmowała odpowiednio 503 i 477 px bez marginesów. Na większym ekranie „Pozostałe wydarzenia” zaczynają się na 612 px, wcześniej na 1196 px. Wszystkie trzy kryteria wymiarowe spełnione.

## Sprawdzone scenariusze

- Widoki 320, 360, 390 i 430 px oraz desktop 1280 px. Jasny i ciemny motyw oraz interfejs PL i EN. Przy powiększeniu tekstu do 200% na 320, 360 i 430 px rozwinięta analiza nie powodowała przewijania w poziomie. Interfejs EN sprawdzono na tej samej próbce treści.
- Zakładka pozostawia artykuł zwinięty. Rozwinięcie usuwa ograniczenie dwóch linii. Działają filtry, aktywne „Nowe 0”, powrót do całego dnia i doładowanie listy.
- Przy opóźnionym podsumowaniu przesunięcie obserwowanej wiadomości wyniosło poniżej 1 px. Po „Pokaż nowe” i „Wróć do lektury” wiadomość wróciła na tę samą wysokość. Ponowne wybranie „Dzisiaj” przewija do początku.
- Sprawdzono archiwum, pusty dzień, brak analizy, błąd pobierania z opcją ponowienia, błąd podsumowania i skuteczne ponowienie. Starsza strona zachowuje markę i cztery linki na dole. W pozostałych zakładkach zweryfikowano użycie wspólnej nawigacji w kodzie.
- Klawisz Tab przechodzi od odświeżania przez źródła do pierwszego artykułu i zakładki. Enter rozwija sekcje, Escape przywraca fokus w obu menu. W drzewie dostępności sprawdzono odczyt czasu wydania i nazwy przycisków. Najniższy zmierzony kontrast dla tytułu, czasu i nagłówka podsumowania wyniósł 6,54 do 1 w jasnym motywie i 7,89 do 1 w ciemnym.

## Weryfikacja i ograniczenia

| Polecenie z katalogu projektu, Node 22.21.1 | Wynik |
| --- | --- |
| `pnpm lint:reader` | OK |
| `pnpm typecheck:reader` | OK |
| `pnpm test:reader` | 323 zaliczone, 3 pominięte, 0 błędów |
| `pnpm build:reader --webpack` | OK |

Testy przeglądarkowe uruchomiono na lokalnej kopii czytnika z symulowanymi odpowiedziami API i zapisami. W Chrome zasymulowano dolny bezpieczny obszar 34 px. Na 360 × 740 pasek zaczynał się wtedy na 637 px. Pozostaje weryfikacja na fizycznym telefonie z włączonym czytnikiem ekranu.
