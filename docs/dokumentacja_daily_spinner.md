# Dokumentacja Techniczna i Produktowa: Daily Spinner

**Daily Spinner** to aplikacja webowa typu SPA (Single Page Application) służąca do sprawiedliwego, zgamifikowanego losowania osoby prowadzącej spotkanie Daily Standup. Aplikacja działa bez dedykowanego serwera (architektura serverless: **GitHub Pages + Firebase**), oferuje synchronizację w czasie rzeczywistym między uczestnikami oraz trzy tryby wizualizacji losowania przełączane z poziomu jednego menu.

---

## 1. Algorytm sprawiedliwego losowania i system wag

Zmniejszanie szansy przez mnożenie wagi przez $0{,}5$ (**wykładniczy spadek wagi**, ang. *Exponential Decay*) jest matematycznie przejrzyste, intuicyjne i samoregulujące.

### Wzór na wagę i prawdopodobieństwo
Każdy uczestnik $i$ posiada licznik wylosowań $c_i$ (domyślnie $0$). Jego aktualna waga $W_i$ wynosi:

$$W_i = d^{c_i}$$

gdzie $d \in (0, 1)$ to współczynnik kary (domyślnie $d = 0{,}5$).

Prawdopodobieństwo wylosowania uczestnika $i$ w kolejnej rundzie wynosi:

$$P_i = \frac{W_i}{\sum_{j=1}^{n} W_j}$$

### Przykład działania (zespół 4-osobowy, $d = 0{,}5$)

| Stan zespołu | Ania ($c_i$ / waga / %) | Bartek ($c_i$ / waga / %) | Celina ($c_i$ / waga / %) | Dawid ($c_i$ / waga / %) |
| :--- | :--- | :--- | :--- | :--- |
| **Start** | $0$ / $1{,}00$ / **25,0%** | $0$ / $1{,}00$ / **25,0%** | $0$ / $1{,}00$ / **25,0%** | $0$ / $1{,}00$ / **25,0%** |
| **Po wylosowaniu Ani** | $1$ / $0{,}50$ / **14,3%** | $0$ / $1{,}00$ / **28,6%** | $0$ / $1{,}00$ / **28,6%** | $0$ / $1{,}00$ / **28,6%** |
| **Po 2. wylosowaniu Ani** | $2$ / $0{,}25$ / **7,7%** | $0$ / $1{,}00$ / **30,8%** | $0$ / $1{,}00$ / **30,8%** | $0$ / $1{,}00$ / **30,8%** |
| **Po wylosowaniu wszystkich po 1 razie** | $1$ / $0{,}50$ / **25,0%** | $1$ / $0{,}50$ / **25,0%** | $1$ / $0{,}50$ / **25,0%** | $1$ / $0{,}50$ / **25,0%** |

### Obsługa przypadków brzegowych
1. **Normalizacja liczników (ochrona przed underflow):** Wraz z upływem miesięcy wartości $0{,}5^{100}$ stałyby się bliskie zeru w arytmetyce zmiennoprzecinkowej. Zamiast przechowywać w bazie samą wagę, przechowujemy całkowity licznik wylosowań `pickCount` oraz licznik roboczy `effectiveCount`. Gdy każdy aktywny uczestnik ma `effectiveCount >= 1`, aplikacja automatycznie odejmuje minimum ze wszystkich liczników:
   $$\text{effectiveCount}_i \leftarrow \text{effectiveCount}_i - \min_j(\text{effectiveCount}_j)$$
   Proporcje prawdopodobieństwa pozostają identyczne, a liczby zawsze są małe i czytelne.
2. **Nieobecność (urlop / L4):** Każdy uczestnik ma przełącznik `isActive` (aktywny na dzisiejszym Daily). Nieaktywne osoby są pomijane w losowaniu, ale ich `effectiveCount` pozostaje zamrożony.
3. **Nowa osoba w zespole:** Domyślnie otrzymuje `effectiveCount` równy aktualnemu minimum lub zaokrąglonej średniej zespołu, aby nie została wylosowana kilka dni pod rząd przy dołączeniu w środku cyklu.
4. **Cofanie losowania (Undo):** Każde losowanie tworzy wpis w historii (stos LIFO). Kliknięcie „Cofnij ostatnie losowanie” (np. gdy wylosowana osoba ma dziś urlop lub ktoś kliknął przez pomyłkę) cofa wpis z historii, zmniejsza `pickCount` i `effectiveCount` zwycięzcy o $1$ oraz przywraca poprzedni stan wag. Jeśli wcześniej zaszła normalizacja, stan jest odtwarzany z migawki (`previousEffectiveCounts`) zapisanej w obiekcie historii.

---

## 2. Architektura systemu i stack technologiczny

Aplikacja działa w modelu **static frontend + BaaS (Backend-as-a-Service)**, co zapewnia darmowy hosting na GitHub Pages oraz natychmiastową synchronizację stanu u wszystkich członków zespołu.

### Zalecany stack technologiczny

| Warstwa | Technologia / Biblioteka | Uzasadnienie |
| :--- | :--- | :--- |
| **Framework UI** | **React 18+ (Vite + TypeScript)** | Szybki build pod GitHub Pages, silne typowanie logiki wag i Firestore. |
| **Routing** | **React Router (`HashRouter`)** | GitHub Pages nie obsługuje natywnie przekierowań SPA (zwraca 404 przy odświeżeniu `/room/xyz`). Format URL `https://user.github.io/daily-spinner/#/room/ABC12345` działa bezbłędnie. |
| **Stylowanie i UI** | **Tailwind CSS + Lucide React + Headless UI / Radix UI** | Niebieski motyw Glassmorphism, gotowe i dostępne (a11y) komponenty typu Dropdown Menu dla przełącznika widoków oraz lekkie ikony. |
| **Backend & Sync** | **Firebase (Firestore + Anonymous Auth + App Check)** | Subskrypcje `onSnapshot` zapewniają, że gdy jedna osoba zakręci kołem, animacja uruchamia się równocześnie u wszystkich w pokoju. |
| **Tryb: Koło Fortuny** | **Canvas API / `react-custom-roulette`** lub **GSAP + SVG** | Własny komponent SVG/Canvas z `GSAP` daje pełną kontrolę nad dynamicznymi kątami wycinków (szerokość pola proporcjonalna do wagi $P_i$). |
| **Tryb: Skrzynka CS2** | **CSS Transforms / `framer-motion` lub `GSAP`** | Płynna krzywa beziera (`cubic-bezier(0.1, 0.9, 0.2, 1)`) symulująca tarcie taśmy i efekt „near-miss” (zatrzymanie tuż obok innego nicku). |
| **Tryb: Wyścig Marbles** | **`matter-js`** (silnik fizyki 2D) + **HTML5 Canvas** | Sprawdzona, lekka biblioteka fizyki 2D (grawitacja, odbicia od kołków, kolizje kulek, rampa). Etykiety z nickami renderowane bezpośrednio na Canvasie nad pozycją $(x, y - r - 8)$ każdej kulki. |
| **Dźwięk (opcjonalnie)** | **Web Audio API / `howler.js`** | Dźwięk kliknięć zapadki koła/taśmy CS2, zderzeń kulek oraz fanfary zwycięzcy (z przyciskiem wyciszenia). |

---

## 3. Model danych (Firebase Firestore)

Każdy zespół otrzymuje unikalny pokój identyfikowany przez losowy kod w linku (np. `nanoid(10)` -> `k9X2mP4qL1`).

### Struktura kolekcji

```text
rooms (collection)
 └── {roomId} (document)
      ├── meta: { name, createdAt, decayFactor, pinHash, lastActiveAt }
      ├── participants: { [userId]: Participant }
      ├── currentSpin: SpinState | null
      └── history (subcollection)
           └── {spinId} (document)
```

### Schemat dokumentu `rooms/{roomId}`

```typescript
interface RoomDocument {
  meta: {
    teamName: string;
    decayFactor: number;        // domyślnie 0.5
    createdAt: Timestamp;
    lastActiveAt: Timestamp;
    isLocked: boolean;          // jeśli true, edycja składu/cofanie wymaga PIN-u
    pinHash: string | null;     // opcjonalny hash SHA-256 PIN-u administratora
    activeMode: 'wheel' | 'cs2' | 'marbles';
  };
  participants: Record<string, {
    id: string;
    name: string;               // imię lub ksywka (max 24 znaki)
    color: string;              // kolor HEX przypisany do wycinka/kulki
    isActive: boolean;          // czy bierze udział w dzisiejszym losowaniu
    pickCount: number;          // całkowita liczba wylosowań (statystyki)
    effectiveCount: number;     // znormalizowany licznik do obliczania wagi
  }>;
  currentSpin: {
    spinId: string;
    mode: 'wheel' | 'cs2' | 'marbles';
    winnerId: string;
    seed: number;               // ziarno PRNG dla deterministycznej animacji
    startedAt: Timestamp;
    startedBy: string;          // UID z Firebase Anonymous Auth
    status: 'spinning' | 'completed';
  } | null;
}
```

### Schemat wpisu historii `rooms/{roomId}/history/{spinId}`

```typescript
interface SpinHistoryEntry {
  spinId: string;
  winnerId: string;
  winnerName: string;
  mode: 'wheel' | 'cs2' | 'marbles';
  timestamp: Timestamp;
  isReverted: boolean;
  // Migawka liczników sprzed losowania – gwarantuje bezbłędne działanie Undo
  previousEffectiveCounts: Record<string, number>;
}
```

---

## 4. Interfejs użytkownika (UI/UX) i tryby losowania

### Układ ekranu
* **Górny pasek (Header):** Nazwa zespołu, przycisk kopiowania linku sesji (`Kopiuj link`), przycisk wyciszenia dźwięku oraz **Icon-Button otwierający Dropdown Menu** wyboru trybu losowania.
* **Panel centralny (Arena):** Obszar renderowania wybranego trybu wizualizacji + główny przycisk akcji (`LOSUJ` / `ZAKRĘĆ`) oraz przycisk `Cofnij ostatni wynik` (widoczny po zakończonym losowaniu).
* **Panel boczny (Uczestnicy i Historia):** Lista osób z przełącznikiem obecności, procentową szansą na wylosowanie (aktualizowaną na żywo), przyciskiem dodawania/usuwania oraz zakładką „Historia ostatnich Daily”.

### Wygląd: niebieski Glassmorphism

Domyślnym motywem aplikacji jest ciemny, niebieski styl Glassmorphism. Interfejs powinien wyglądać przejrzyście i „szklano”, zachowując wysoki kontrast oraz czytelność na wszystkich trybach losowania.

#### Paleta kolorów

| Rola | Kolor | Przykład użycia |
| :--- | :--- | :--- |
| **Tło bazowe** | `#081424` | Głęboka granatowo-niebieska podstawa strony. |
| **Tło gradientu** | `#0B2A4A` → `#123E78` → `#0A7AC4` | Lekka poświata i akcenty w tle areny. |
| **Niebieski główny** | `#38BDF8` | Główny przycisk akcji, aktywne stany i fokus. |
| **Niebieski mocny** | `#2563EB` | Paski postępu, aktywne elementy menu i linki. |
| **Niebieski jaśniejszy** | `#7DD3FC` | Ikony, krawędzie i podświetlenia. |
| **Tekst główny** | `#F8FAFC` | Nagłówki i nazwy uczestników. |
| **Tekst pomocniczy** | `#CBD5E1` | Opisy, metadane i dane statystyczne. |
| **Krawędź glass** | `rgba(255, 255, 255, 0.14)` | Delikatne obramowanie szklanych paneli. |
| **Sukces** | `#34D399` | Zakończenie losowania i stan synchronizacji. |
| **Niebezpieczeństwo** | `#FB7185` | Usuwanie, cofnięcie i ostrzeżenia. |

#### Efekt glass

* Główne panele (Header, Arena, lista uczestników i historia) mają półprzezroczyste niebieskie tło, np. `rgba(15, 76, 129, 0.38)`.
* Warstwy glass używają `backdrop-filter: blur(18px)` oraz fallbacku `-webkit-backdrop-filter: blur(18px)`.
* Zaokrąglenia wynoszą `16px` dla dużych paneli i `12px` dla przycisków oraz kafelków.
* Cień bazowy: `0 20px 50px rgba(2, 12, 27, 0.42)`.
* Dolna lub górna krawędź panelu jest delikatnie jaśniejsza (`rgba(125, 211, 252, 0.22)`), aby podkreślić efekt szkła.
* Tło strony powinno mieć gradientowe rozmazane „bubbles” lub radialne poświaty w odcieniach niebieskiego, bez zakłócania czytelności areny.

Przykład bazowego stylu panelu:

```css
.glass-panel {
  background: rgba(15, 76, 129, 0.38);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  box-shadow: 0 20px 50px rgba(2, 12, 27, 0.42);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
}
```

#### Komponenty i stany

* **Główny przycisk losowania:** Gradient `#38BDF8` → `#2563EB`, biały tekst, subtelna wewnętrzna poświata i większa intensywność w stanie hover.
* **Przyciski pomocnicze:** Półprzezroczyste niebieskie wypełnienie, jasna krawędź oraz brak ciężkich czarnych cieni.
* **Przełącznik trybu i menu:** To samo szkło co pozostałe panele, z widocznym zaznaczeniem aktywnego trybu poprzez `#7DD3FC` i ikonę zaznaczenia.
* **Lista uczestników:** Osoby aktywne mają jaśniejszą ramkę i status obecności; nieaktywne są wyciszone, ale pozostają czytelne.
* **Procent szans:** Wyświetlany jako mały badge w kolorze `#7DD3FC`, z widocznym paskiem proporcjonalnym do wagi.
* **Modal zwycięzcy:** Mocniejsze rozmycie, np. `blur(24px)`, centralna niebieska poświata i animacja wejścia o czasie 250–350 ms.
* **Hover i focus:** Hover może zwiększyć jasność tła o około 8%, a focus musi mieć wyraźną zewnętrzną obwódkę `3px solid #38BDF8`.
* **Ograniczenia ruchu:** Wszystkie animacje przejścia i poświaty muszą respektować `prefers-reduced-motion`.

#### Dostępność kontrastu

Główna treść musi być zawsze renderowana kolorem `#F8FAFC` lub `#CBD5E1` na ciemnym niebieskim tle. Akcenty nie mogą być jedynym nośnikiem stanu — aktywny tryb, obecność i zwycięzca mają dodatkowo tekstową etykietę lub ikonę. Przy pomarańczowym lub czerwonym tle uczestników używa się białej ramki i tekstu, aby zachować czytelność niezależnie od przypisanego koloru.

### Przełącznik trybów (Icon-Button + Dropdown Menu)
Kliknięcie ikony aktualnego trybu w prawym górnym rogu areny wysuwa menu wyboru:

1. **Koło Fortuny** *(ikona koła/tarczy)*
   * Każdy aktywny uczestnik otrzymuje wycinek o kącie proporcjonalnym do jego prawdopodobieństwa: $\theta_i = 360^\circ \cdot P_i$.
   * Wizualnie od razu widać, kto dawno nie prowadził (szerokie pole), a kto prowadził wczoraj (wąski pasek).
   * Animacja obraca koło o $5$–$8$ pełnych obrotów + precyzyjny kąt lądujący wewnątrz wycinka `winnerId` (z losowym przesunięciem z użyciem `seed`, aby strzałka nie zatrzymywała się zawsze w idealnym środku).

2. **Skrzynka CS 2** *(ikona skrzynki / taśmy)*
   * Poziomy pasek ok. 60–80 kafelków przesuwających się z dużą prędkością i stopniowo zwalniających pod centralną czerwoną linią.
   * Kafelki na taśmie generowane są zgodnie z rozkładem prawdopodobieństwa $P_i$ (z użyciem deterministycznego generatora PRNG bazującego na `seed`), przy czym kafelek na docelowej pozycji (np. indeks 55) ma sztywno przypisanego `winnerId`.
   * Kafelki mogą mieć wizualne „rzadkości” (kolorowe paski u dołu jak w CS2) odpowiadające aktualnej szansie uczestnika (np. osoba z bardzo małą szansą po serii wylosowań dostaje złoty/czerwony pasek „Rare Special Item”).

3. **Wyścig Marbles** *(ikona kulki / toru)*
   * Pionowy tor przeszkód (piny jak w maszynie Plinko, obrotowe wiatraki, zwężenia) napędzany silnikiem fizyki `matter-js`.
   * **Etykiety:** Nad każdą kulką w czasie rzeczywistym rysowana jest pływająca etykieta (pill badge) z ksywką uczestnika, obrócona zawsze poziomo (niezależnie od rotacji kulki).
   * **Odwzorowanie wag w fizyce (2 opcje do wyboru w implementacji):**
     * *Wariant A (Rekomendowany – „Multi-Marble”):* Każdy uczestnik dostaje liczbę kulek proporcjonalną do swojej wagi (np. osoba z wagą $1{,}0$ ma 4 kulki, z wagą $0{,}5$ ma 2 kulki, z wagą $0{,}25$ ma 1 kulkę). Wygrywa właściciel pierwszej kulki na mecie. Zapewnia to w 100% autentyczną fizykę bez „oszukiwania” toru lotu, przy zachowaniu sprawiedliwych szans.
     * *Wariant B (1 kulka = 1 osoba):* Aby zachować identyczny wynik u wszystkich widzów na ekranie, silnik używa deterministycznego kroku czasowego (`fixed timestep`) i wspólnego `seed` dla pozycji startowych. Waga wpływa na minimalną przewagę startową (wysokość startu / rozmiar). *Uwaga:* W wariancie A wynik jest ustalany fizycznie na kliencie inicjującym i zapisywany do Firestore dopiero w momencie przekroczenia mety lub pre-symulowany w tle w 50 ms przed startem animacji, aby wszyscy widzieli ten sam wyścig.

### Synchronizacja w czasie rzeczywistym
Aby wszyscy członkowie zespołu otwierający link widzieli dokładnie to samo losowanie:
1. Dowolny uczestnik klika **LOSUJ**.
2. Klient uruchamia **transakcję Firestore**, która losuje `winnerId` (dla Koła i CS2) oraz generuje `seed`, zapisując obiekt `currentSpin` ze statusem `'spinning'`.
3. Wszyscy podłączeni klienci odbierają zmianę przez `onSnapshot` i natychmiast startują animację na podstawie tego samego `winnerId` i `seed`.
4. Po zakończeniu animacji (ok. 5–7 sekund) wyświetlany jest modal ze zwycięzcą oraz aktualizacja statystyk.

---

## 5. Bezpieczeństwo i ochrona przed nadużyciami

Ponieważ aplikacja jest wystawiona publicznie bez klasycznego logowania (dostęp przez link), kluczowe jest zabezpieczenie bazy Firebase przed nadużyciami, spamem i przypadkowym psuciem stanu.

### 1. Brak możliwości przeglądania cudzych pokoi
* Kody pokoi generowane są kryptograficznie bezpiecznym generatorem (`nanoid` o długości min. 10 znaków, ok. $64^{10}$ kombinacji), co uniemożliwia ich zgadywanie (brute-force).
* W **Firestore Security Rules** blokujemy operację `list` na kolekcji `rooms` – nikt nie może pobrać listy istniejących zespołów, musi znać dokładny `roomId`.

### 2. Firebase Anonymous Auth + App Check
* Każdy użytkownik wchodzący na stronę otrzymuje w tle anonimową sesję (`signInAnonymously()`). Pozwala to identyfikować autorów losowań i nakładać reguły bezpieczeństwa.
* **Firebase App Check (reCAPTCHA v3):** Chroni projekt przed botami i skryptami, które mogłyby wyczerpać darmowy limit zapytań Firestore (Spark Plan).

### 3. Reguły bezpieczeństwa Firestore (przykładowa konfiguracja)

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /rooms/{roomId} {
      // Zablokuj listowanie wszystkich pokoi, pozwól na odczyt znając ID
      allow get: if request.auth != null;
      allow list: if false;

      // Tworzenie pokoju z walidacją rozmiaru i schematu
      allow create: if request.auth != null
                    && request.resource.data.meta.teamName is string
                    && request.resource.data.meta.teamName.size() <= 50
                    && request.resource.data.participants.size() <= 50;

      // Aktualizacja pokoju: limit uczestników, ochrona przed nadpisaniem wielkim payloadem
      allow update: if request.auth != null
                    && request.resource.data.participants.size() <= 50
                    // Cooldown: nie można uruchomić nowego losowania częściej niż co 5 sekund
                    && (
                      resource.data.currentSpin == null ||
                      request.time > resource.data.currentSpin.startedAt + duration.value(5, 's')
                    );

      // Brak możliwości usunięcia całego pokoju z poziomu klienta
      allow delete: if false;

      match /history/{spinId} {
        allow read, create, update: if request.auth != null;
        allow delete: if false;
      }
    }
  }
}
```

### 4. Ochrona przed podwójnym losowaniem (Race Condition)
Jeśli dwie osoby z zespołu klikną „LOSUJ” w tej samej sekundzie, użycie **`runTransaction()`** w Firestore gwarantuje, że tylko pierwsze żądanie przejdzie. Transakcja sprawdza, czy `currentSpin.status !== 'spinning'` oraz czy minął czas cooldownu (np. 6 sekund). Drugie kliknięcie zostaje bezpiecznie zignorowane.

### 5. Opcjonalny PIN moderatora
Dla zespołów obawiających się żartów (np. dopisywania fałszywych osób lub ciągłego klikania „Cofnij”), właściciel pokoju może ustawić opcjonalny 4-cyfrowy PIN. W trybie zablokowanym (`isLocked: true`) każdy może oglądać i kręcić kołem, ale edycja listy uczestników, zmiana wag oraz funkcja Undo wymagają podania PIN-u (weryfikowanego po hashu SHA-256).

---

## 6. Wdrożenie (Deployment na GitHub Pages)

Aplikacja budowana jest automatycznie przez **GitHub Actions** przy każdym pushu na gałąź `main`.

### Konfiguracja kluczowych elementów
1. **Zmienne środowiskowe:** Klucze konfiguracyjne Firebase (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID` itp.) są jawne z natury w aplikacjach klienckich (bezpieczeństwo zapewniają reguły Firestore i App Check, nie ukrywanie klucza API). Warto jednak przekazywać je przez GitHub Repository Secrets podczas budowania.
2. **Konfiguracja `vite.config.ts`:** Należy ustawić ścieżkę bazową odpowiadającą nazwie repozytorium:
   ```typescript
   export default defineConfig({
     base: '/daily-spinner/',
     plugins: [react()],
   });
   ```
3. **Przepływ sesji przez URL:**
   * Wejście na stronę główną (`/#/`) pokazuje formularz: „Stwórz nowy zespół” lub „Wpisz kod sesji”.
   * Po utworzeniu zespołu aplikacja przekierowuje na `/#/room/k9X2mP4qL1`.
   * Ostatnio odwiedzane pokoje zapisywane są w `localStorage` przeglądarki użytkownika, aby następnego dnia nie musiał szukać linku na Slacku/Teamsach.

---

## 7. Plan realizacji (Milestones)

1. **Etap 1 – Fundament i Logika (MVP):** Konfiguracja Vite + React + Firebase, implementacja algorytmu wag z normalizacją i historią Undo, routing po kodzie sesji, podstawowe zarządzanie listą osób.
2. **Etap 2 – Koło Fortuny i Synchronizacja:** Implementacja transakcyjnego losowania w czasie rzeczywistym, komponentu Koła Fortuny z dynamicznymi kątami oraz reguł bezpieczeństwa Firestore.
3. **Etap 3 – Przełącznik widoków i dodatkowe tryby:** Budowa Icon-Buttona z Dropdown Menu, implementacja trybu Skrzynki CS2 oraz silnika fizycznego `matter-js` dla wyścigów Marbles z nickami nad kulkami.
4. **Etap 4 – Szlif i Deployment:** Dodanie opcjonalnych efektów dźwiękowych, trybu PIN, konfiguracja App Check oraz automatycznego wdrożenia na GitHub Pages przez GitHub Actions.