# Marées France

## Überblick

Diese Integration bringt die Gezeiten französischer Häfen in Gladys, auf Ihrem Gladys aus offenen Daten berechnet (Pegelmessungen und Referenzhöhen): Zeiten und Höhen von Hoch- und Niedrigwasser, Koeffizienten und die Wasserhöhe zu jedem Zeitpunkt. Sie deckt 190 Häfen in Frankreich und Übersee ab.

Jeder Hafen wird ein Gerät, Szenen lösen vor jeder Gezeit oder bei Springtiden aus, und drei Widgets zeigen die Tageskurve, die nächsten Gezeiten und die Koeffizienten.

![Die drei Widgets: Gezeit des Tages mit Kurve, nächste Gezeiten, Gezeitenkoeffizienten (generierte Illustration, kein Screenshot)](https://raw.githubusercontent.com/William-De71/gladys-marees-france/main/docs/assets/widgets.de.png)

**Dies sind keine amtlichen Vorhersagen: nie zur Navigation verwenden.** Sie weichen meist 5 bis 10 Minuten und wenige Zentimeter von den amtlichen Werten ab und berücksichtigen das Wetter nicht. Diese Community-Integration ist nicht mit dem SHOM verbunden.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Kein Internetzugang, kein Konto, kein Schlüssel.

## Konfiguration

| Feld              | Rolle                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Hafen             | Der Haupthafen aus der Liste. Anfangsbuchstaben tippen, um hinzuspringen.                  |
| Weitere Häfen     | Bis zu vier weitere, nach Namen, durch Kommas getrennt: `Saint-Malo, Roscoff`.             |
| Sprache der Texte | Sprache der Gerätenamen, Textzustände und Szenen-Zusammenfassungen. Standard: automatisch. |

Die Schaltfläche **Hafen suchen** prüft einen Namen (Akzente und Groß-/Kleinschreibung egal) und zeigt die passenden Häfen. **Neu berechnen** berechnet die Gezeiten erneut (geschieht sonst täglich von selbst). Der Verbindungsstatus nennt die verfolgten Häfen und nicht gefundene Namen.

Das Zeichen **≈** steht für einen Hafen ohne Pegel: Seine Gezeiten werden aus einem Nachbarhafen abgeleitet und sind daher ungefähr (die Abweichung kann stellenweise 20 Minuten überschreiten).

## Verwendung

### Geräte

Den Reiter **Entdecken** öffnen und die Geräte „Gezeiten &lt;Hafen&gt;“ hinzufügen. Jedes hat: die Wasserhöhe (m, in 5-Minuten-Schritten), die Gezeit (steigend oder fallend), die nächste Gezeit im Klartext („Hochwasser um 20:22 (6,07 m, Koeff. 62)“), die Minuten bis zum nächsten Hoch- und Niedrigwasser und deren Höhen, den Koeffizienten des nächsten Hochwassers und den höchsten Koeffizienten von morgen (Häfen am Ärmelkanal und am Atlantik). Höhen über Seekartennull; die Zeiten folgen der Zeitzone von Gladys.

### Dashboard-Widgets

- **Gezeit des Tages**: Wasserhöhe, Tendenz, nächste Gezeit, Koeffizient und Tageskurve mit Hoch- und Niedrigwasser.
- **Nächste Gezeiten**: die nächsten acht, datiert, mit Koeffizient.
- **Gezeitenkoeffizienten**: zwei Wochen als Balken, Spitze und nächste Springtide (Koeffizient ≥ 95).

Jedes Widget hat eine Einstellung **Hafen** (ein bereits hinzugefügtes Hafengerät); leer zeigt es den ersten Hafen der Konfiguration.

### Szenen

- **Gezeiten: Hoch- oder Niedrigwasser**: zur Zeit der Gezeit oder 15 Minuten bis 6 Stunden vorher. Filter: Hafen, Gezeitentyp.
- **Gezeiten: Springtide**: ein Hochwasser, dessen Koeffizient eine Schwelle erreicht (70 bis 115), zu seiner Zeit oder bis zum Vortag. Die Zeit des folgenden Niedrigwassers wird geliefert.
- Aktion **Gezeiten: nächste Gezeit lesen**: Zeit, Höhe, Koeffizient, aktuelle Höhe und eine Zusammenfassung für eine Nachricht.

Beispiele: eine Stunde vor Hochwasser Zeit und Höhe per Telegram senden; am Vortag einer Springtide mit Koeffizient 95 oder mehr ans Wattfischen erinnern; bei Niedrigwasser einen Rollladen schließen.

Ein um mehr als 10 Minuten verpasstes Ereignis (Gladys gestoppt) wird nicht nachgeholt, und jedes Ereignis wird nur einmal gesendet, auch nach einem Neustart.

### Transport

Alles wird im Container berechnet (Badge „Lokal“): Nichts über Sie verlässt Ihr Netzwerk, und die Gezeiten funktionieren ohne Internet.

## Fehlerbehebung

- **„Hafen nicht gefunden“**: die Schaltfläche Hafen suchen nutzen und den genauen Namen in „Weitere Häfen“ kopieren.
- **„Nicht mehr verfügbar“**: Bis 0.2.0 kamen die Gezeiten von der Website des SHOM, die diesen Zugang geschlossen hat. Für 197 der 387 Häfen (die meisten ausländischen, ein Teil der Überseehäfen und einige in Frankreich) gibt es keine nutzbaren offenen Daten: Wählen Sie einen anderen Hafen und löschen Sie das alte Gerät.
- **Kein Koeffizient**: Es gibt sie nur für die Häfen am Ärmelkanal und am Atlantik.
- **Fehlerbericht**: auf **Diagnose** klicken und die Zeilen „Diagnostic:“ aus dem Reiter Protokolle kopieren, mit den Versionen von Gladys und der Integration (Gladys übergibt `DEBUG` nicht an den Container).
