# Daily News Digest — model produktu

Prywatny czytnik grupuje wiadomości z wielu źródeł w tematy, ustala kolejność
i przygotowuje podsumowanie. Produkcja działa na Vercel i Supabase niezależnie od lokalnego n8n.

## Przebieg i ponowienia

- **Operator** to uprawniony użytkownik. **Run Trigger** rozpoczyna przebieg.
  Jednocześnie może trwać tylko jeden. Vercel Cron przesuwa istniejący przebieg.
- **Digest Builder** wykonuje zapisane, ponawialne etapy (**Pipeline Stage**).
  **Stage Executor** wykonuje ograniczoną porcję pracy. Każdy zapis wymaga
  aktualnego uprawnienia do etapu (**Stage Lease**).
- Przed pobraniem danych zamroź **Source Portfolio** z wyborem źródeł,
  eksploracją, próbami i pominięciami. Ponowienia korzystają z tego samego wyboru.
  Automatyczne zmiany źródeł wymagają zgody i wystarczającej historii.
- Supabase przechowuje stan przebiegu (**Digest State**). W v2 mechanizm
  nadzorczy w bazie wznawia porzucone zadania także po zamknięciu czytnika.

## Od źródła do czytnika

- **Source Item** to surowy wpis RSS/Atom z danego przebiegu. Po normalizacji
  artykuły opisujące tę samą historię łączy trwały **Story Cluster**.
  **Pipeline Memory** pomaga wykryć powtórzenia i aktualizacje między przebiegami.
- **Reader Item** reprezentuje historię w czytniku. W widoku „Dzisiaj”
  usuwaj duplikaty przed ustaleniem kolejności i podziałem na strony.
- **Recommendation Decision** zapisuje wersję reguł i powody kwalifikacji,
  wyboru, pozycji lub eksploracji. Pozwala porównywać reguły w trybie obserwacji.
- **Exposure** licz dopiero po odpowiednio długiej widoczności karty na ekranie.
  **Preference Signal** opisuje reakcję na temat, podmiot, źródło, powtarzalność lub jakość.
- **Reader Note** jest prywatną notatką powiązaną z historią. Zachowuje kopię
  źródeł po usunięciu wpisu i nie wpływa na preferencje.

## Publikacja i retencja

- W v2 najpierw opublikuj wiadomości i podsumowanie regułowe. Osobne zadanie
  **Brief Job** ma własną dzierżawę, utrwalone dane wejściowe, ich skrót i stan ponowień.
  „Retry AI” powtarza podsumowanie i finalizację na tych samych danych.
- Po 90 dniach od ostatniego wyboru można usunąć niezapisane historie bez notatek.
  Zachowaj zapisane historie, notatki i zamrożone dane podsumowań. Pamięć procesu
  i dane tymczasowe mają [osobne zasady retencji](README.md#data-retention).
- [Decyzje architektoniczne](docs/adr/) opisują tożsamość historii, rekomendacje,
  notatki i obsługę AI. [Instrukcja uruchomienia v2](README.md#enable-and-operate-pipeline-v2)
  zawiera wymagania wdrożenia i wycofania zmian.
