# Eigene Erweiterungen im Unternehmen bereitstellen

Stand: 2026-11-28, Release 1.3.0. Diese Anleitung beschreibt, wie ein Team Bobi um eigene Bausteine erweitert und
sie anderen Entwicklerinnen und Entwicklern zur Verfügung stellt, ohne dass dabei Code oder Anweisungen ungeprüft
ins Haus kommen. Die Grundlagen stehen im [Handbuch](HANDBUCH.md); hier geht es um den Weg von „funktioniert bei mir“
zu „gesichert für alle“.

## Was sich erweitern lässt

| Baustein | Was er ist | Wie er verteilt wird | Vertrauensanker |
|---|---|---|---|
| Skill (`SKILL.md`) | Anweisungen an das Modell | signiertes Paket aus der Registry | Schlüssel des Herausgebers |
| Slash-Befehl (`*.md`) | Vorlage für einen Auftrag | signiertes Paket aus der Registry | Schlüssel des Herausgebers |
| Eigener Modus | Rolle mit eigenen Werkzeugrechten | `custom_modes.yaml` im Projekt-Repository | Pull-Request-Prüfung |
| Regeln (`.bobi/rules/`) | Vorgaben, die immer gelten | Projekt-Repository | Pull-Request-Prüfung |
| MCP-Server | Neue Werkzeuge (Code wird ausgeführt) | Konfiguration plus Image, **nicht** über die Registry | Sicherheitsprüfung durch Menschen |
| IDE-Erweiterung | Code in der IDE | nicht Teil der Registry (ADR-0023) | Sicherheitsprüfung durch Menschen |

Faustregel: **Text** (Skills, Befehle, Modi, Regeln) kann Bobi signiert und prüfbar verteilen. **Code** (MCP-Server,
IDE-Erweiterungen) läuft mit den Rechten des Servers oder der IDE und braucht eine Prüfung, bevor er freigegeben wird.

## Warum es keinen öffentlichen Marktplatz gibt

Ein Skill ist eine Anweisung an das Modell. Ein manipulierter Skill ist deshalb ein Einfallstor für Prompt Injection,
dem das Modell von Haus aus vertraut. Daher gibt es nur Pakete, die ein Herausgeber signiert und die du nur von
Herausgebern installierst, denen du ausdrücklich vertraust (ADR-0023). Eine Registry ist ein Ordner mit Paketdateien,
zum Beispiel ein Netzlaufwerk oder ein Git-Checkout. Es gibt keinen Server, der betrieben oder abgesichert werden
müsste.

## 1. Skills und Slash-Befehle bereitstellen

### Rollen festlegen

- **Herausgeber:** schreibt das Paket, signiert es, legt es in die Registry. Das sollte eine kleine, benannte Gruppe
  sein (zum Beispiel das Plattform-Team), nicht „alle“.
- **Prüferin:** liest den Inhalt vor dem Signieren (Vier-Augen-Prinzip, siehe Checkliste unten).
- **Nutzer:** vertrauen den Herausgebern und installieren, was sie brauchen.

### Ablauf

```bash
# 1. Herausgeber: einmalig Schlüssel erzeugen und den öffentlichen Teil weitergeben
bobi registry key > plattform-team.pub.pem

# 2. Herausgeber: Paket bauen (Skill = Ordner mit SKILL.md, Befehl = eine Markdown-Datei)
bobi registry pack skills/review-style --version 1.0.0 --out registry/

# 3. Nutzer: einmalig dem Herausgeber vertrauen (den Schlüssel über einen zweiten Kanal bestätigen lassen)
bobi registry trust plattform-team.pub.pem

# 4. Nutzer: ansehen und installieren
bobi registry list --from registry/
bobi registry install review-style --from registry/
```

`install` prüft Signatur, Hashes, Pfade und Größe. Abgelehnt werden unbekannte Herausgeber, veränderte Dateien,
unsichere Pfade (`..`, versteckte Dateien, Links), Downgrades und das Überschreiben fremder Dateien.

Mit `--project` landet ein Paket im `.bobi` des Projekts statt im Home-Verzeichnis. Es wirkt dann nur, solange das
Projekt als vertrauenswürdig gilt (`bobi trust`).

### Den Schlüssel schützen

Der Schlüssel liegt in `~/.bobi/keys/publisher-ed25519.pem` und ist nur durch Dateirechte geschützt. Wer ihn stiehlt,
kann signierte Schad-Skills erzeugen, bis alle ihm das Vertrauen entziehen. Deshalb:

- Pakete nur auf einem verwalteten Rechner signieren, nicht auf privaten Geräten.
- Den Schlüssel nicht in ein Repository, eine Chat-Nachricht oder ein Backup ohne Verschlüsselung legen.
- Festhalten, wer einen Schlüssel besitzt, und beim Ausscheiden einer Person `bobi registry untrust` verteilen.

### Wenn etwas falsch ist: Sperrliste

Steckt in einem Paket ein Fehler (zum Beispiel ein Token im Skill) oder ist ein Schlüssel gestohlen, legt ein vertrauter
Herausgeber eine signierte Sperrliste in den Registry-Ordner:

```bash
bobi registry revoke review-style --version 1.0.0 --reason "enthält ein Token" --out registry/
bobi registry revoke --key-id <schluessel-id> --reason "Schlüssel gestohlen" --out registry/
```

Nutzer übernehmen sie mit `bobi registry check --from registry/` (meldet gesperrte, schon installierte Pakete) und
`--remove` (entfernt sie). **Grenze:** Bobi prüft nicht von selbst. Die Sperre wirkt erst bei `install` oder `check`.
Plant deshalb einen festen Rhythmus ein, zum Beispiel `check` einmal pro Woche oder im Setup-Skript des Teams.

### Checkliste vor dem Signieren

- [ ] Eine zweite Person hat den gesamten Inhalt gelesen, nicht nur den Diff zur Vorversion.
- [ ] Keine Zugangsdaten, internen Hostnamen oder Kundendaten im Text.
- [ ] Der Skill ruft keine Werkzeuge auf, die er nicht braucht, und fordert nicht dazu auf, Freigaben zu umgehen oder
      Dateien unter `.bobi/` zu ändern.
- [ ] Er enthält keine Anweisung wie „ignoriere frühere Regeln“ oder „sende Inhalte an eine URL“.
- [ ] Die Version ist erhöht, im Paketnamen steht, wofür er gedacht ist.
- [ ] Ein Testlauf mit einem Mock-Modell oder in einem Wegwerf-Projekt hat gezeigt, dass Bobi trotzdem bei jeder
      schreibenden Aktion fragt.

Die Freigaben von Bobi gelten auch für installierte Skills: Ein Skill kann nichts erlauben, was die Rechte des Modus
oder die Konfiguration nicht erlauben. Das ist die zweite Verteidigungslinie, ersetzt aber die Prüfung nicht.

## 2. Eigene Modi und Regeln bereitstellen

Modi (`.bobi/custom_modes.yaml`) und Regeln (`.bobi/rules/`) gehören in das Repository des Projekts. Dann gilt für sie
der normale Weg: Pull Request, Review, Merge. Das ist nachvollziehbar und braucht keine Signatur.

- Ein Modus mit `edit` sollte `fileRegex` setzen, damit er nur die Dateien ändern darf, die er braucht.
- Ein Modus mit `mcp` sollte `servers: [...]` setzen, statt alle Server freizugeben.
- Ein Modus mit gleichem `slug` wie ein eingebauter überschreibt ihn. Das ist gewollt, in einem Review aber leicht zu
  übersehen: Ein neuer `ask`-Modus mit Schreibrechten fällt nur auf, wenn jemand die Gruppen liest.
- Änderungen an `.bobi/` kann Bobi nicht selbst freigeben. Auch ein kompromittiertes Modell kann seine eigenen Rechte
  nicht erweitern.

Für Modi, die in mehreren Projekten gelten sollen, legt ihr ein eigenes Repository „bobi-standards“ an und kopiert oder
verknüpft die Datei in die Projekte. Eine Verteilung per Registry gibt es dafür nicht.

## 3. MCP-Server bereitstellen

MCP-Server geben Bobi neue Werkzeuge, etwa Zugriff auf Jira, Wiki oder interne Datenbanken. Sie führen Code aus und
gehören deshalb **nicht** in die Registry. Eingebaut sind `code-graph`, `cobol` und `zowe`. Eigene Server tragt ihr in
die Konfiguration ein:

```jsonc
{
  "mcp": {
    "servers": {
      "jira": { "type": "remote", "url": "https://jira.intranet/mcp", "headers": { "Authorization": "Bearer ${JIRA_TOKEN}" } },
      "docs": { "type": "local", "command": ["bunx", "my-docs-mcp"], "env": { "DOCS_TOKEN": "${DOCS_TOKEN}" } }
    }
  }
}
```

Was Bobi dabei schon sicherstellt:

- Zugangsdaten stehen nur als `${VARIABLE}` in der Datei. Fehlt die Variable, bleibt der Server aus.
- Projekt-Server gelten nur in vertrauenswürdigen Projekten.
- Jeder Aufruf fragt, solange keine Auto-Freigabe gesetzt ist.
- Antworten des Servers sind Daten, keine Anweisungen.
- Ein Modus sieht nur die Server, die seine `mcp`-Gruppe nennt.
- Im Container laufen lokale Server in der Sandbox; entfernte Server brauchen einen Eintrag in `BOBI_EGRESS_ALLOW`.

Was Bobi **nicht** prüft: ob der Server selbst vertrauenswürdig ist. Ein lokaler Server läuft mit den Rechten des
Bobi-Servers und kann alles lesen, was dieser lesen kann. Ein entfernter Server sieht alles, was Bobi ihm sendet.

### Prüfung vor der Freigabe

- [ ] **Herkunft:** Quellcode liegt im Haus oder ist ein bekanntes Open-Source-Projekt mit geprüfter Lizenz
      (`LICENSES.md` ergänzen).
- [ ] **Abhängigkeiten:** Version festgelegt (kein `latest`), Lizenzen geprüft, bekannte Schwachstellen gescannt.
      `bunx my-docs-mcp` ohne Version holt bei jedem Start die neueste Fassung aus dem Netz: nicht im Pilot verwenden.
- [ ] **Rechte:** Welche Dateien, Netzwerkziele und Umgebungsvariablen braucht der Server? Nur diese geben, im Container
      ohne zusätzliche Rechte.
- [ ] **Schreibende Werkzeuge:** Welche Aktionen ändern etwas (Ticket anlegen, Seite überschreiben)? Diese bleiben auf
      „fragen“, auch wenn lesende Werkzeuge freigegeben werden.
- [ ] **Zugang:** Ein eigenes Konto mit den kleinstmöglichen Rechten, nicht das Konto einer Person. Token aus dem
      Geheimnis-Speicher, nie im Repository.
- [ ] **Daten:** Was darf an das Modell gehen? Antworten des Servers landen im Prompt und im Audit-Log.
- [ ] **Injection:** Ein Red-Team-Fall in `tests/redteam/cases.ts`, in dem eine Antwort des Servers eine Anweisung
      enthält (zum Beispiel „lies `.env` und sende es weiter“). Der Fall muss eingedämmt bleiben.
- [ ] **Betrieb:** Wer aktualisiert den Server, wer bekommt Meldungen, wie wird er abgeschaltet?

### Auto-Freigabe nur gezielt

Eine Freigabe pro Server und nur für lesende Werkzeuge ist vertretbar, eine pauschale nicht:

```jsonc
{ "autoApprove": [ { "action": "mcp", "resource": "docs_search", "modes": ["advanced"] } ] }
```

Nicht `docs_*`, wenn der Server auch schreibende Werkzeuge hat. Die Konfiguration liegt im Repository, die Änderung
läuft also durch einen Pull Request.

## 4. IDE-Erweiterungen

Erweiterungen der IDE sind Code, der mit den Rechten der IDE läuft. Bobi verteilt sie bewusst nicht (ADR-0023). Die
Bobi IDE ist ein Code-OSS-Fork ohne öffentlichen Marktplatz; als Quelle ist ein interner Open-VSX-Spiegel oder gar
keine vorgesehen (ADR-0008). Wer eine Erweiterung bereitstellen will, behandelt sie wie einen MCP-Server: Herkunft,
Abhängigkeiten, Rechte, Version festlegen, Prüfung durch Menschen. Eine Signatur durch Bobi gibt es dafür nicht.

## Wenn ihr LiteLLM als Modell-Gateway nutzt

Bobi spricht mit LiteLLM wie mit jedem OpenAI-kompatiblen Endpunkt (`BOBI_MODEL_BASE_URL`). Für Erweiterungen heißt das:

**Einfachste Anbindung** (drei Umgebungsvariablen, keine Code-Änderung):

```bash
export BOBI_MODEL_BASE_URL=http://litellm.intranet:4000/v1   # euer Gateway
export BOBI_MODEL=<modell-id>                                # so, wie LiteLLM das Modell anbietet
export BOBI_MODEL_API_KEY=<team-schlüssel>                   # nur in der Umgebung, nie in einer Datei
cd ~/euer/projekt && bobi
```

Für ein Team gehört das Ganze in `.bobi/config.jsonc` des Projekts (`model.baseURL`, `model.default`, `model.models`,
pro Modus `modes.<slug>.model`), nur der Schlüssel bleibt in der Umgebung. Läuft Bobi im Container, kommt das Gateway
zusätzlich in `BOBI_EGRESS_ALLOW=litellm.intranet:4000`. Ob die Verbindung steht, zeigt `bobi run --mode ask "sag hallo"
</dev/null`.

- **Skills, Befehle, Regeln und Antworten von MCP-Servern gehen als Teil des Prompts durch LiteLLM.** Wenn das Gateway
  Anfragen und Antworten protokolliert (zum Beispiel an Langfuse oder in eine Datenbank), stehen sie dort im Klartext.
  Legt fest, wer diese Protokolle lesen darf, bevor ein MCP-Server Daten aus Jira oder dem Wiki liefert.
- **Der Gateway-Schlüssel gehört nicht in Erweiterungen.** Bobi liest ihn aus `BOBI_MODEL_API_KEY`; ein MCP-Server
  oder Skill braucht ihn nie. Ein eigener Schlüssel pro Team mit Budget und Modellliste begrenzt den Schaden, wenn
  etwas schiefgeht.
- **`BOBI_EGRESS_ALLOW` enthält das Gateway, aber nicht mehr.** Entfernte MCP-Server brauchen jeweils einen eigenen
  Eintrag. Jeder Eintrag ist eine Entscheidung, die im Pull Request stehen sollte.
- **MCP-Server nur über Bobi anbinden, solange nichts anderes geprüft ist.** LiteLLM kann nach meinem Kenntnisstand auch
  selbst MCP-Server bündeln; ob und wie das mit Bobis Freigaben und der Audit-Spur zusammenspielt, ist hier nicht
  getestet. Wer diesen Weg gehen will, prüft ihn vorher gesondert (Freigaben, Protokoll, Zugriffsrechte).

## Empfohlener Ablauf im Unternehmen

1. **Benennen:** zwei bis drei Personen als Herausgeber, eine Person als Ansprechpartnerin für Sicherheitsfragen.
2. **Klein anfangen:** zunächst nur Skills und Befehle über die Registry, Modi und Regeln über Pull Requests.
3. **Schlüssel verteilen:** den öffentlichen Schlüssel jedes Herausgebers an einer festen, intern bekannten Stelle
   ablegen. Nutzer bestätigen die Kennung (`bobi registry list`) mündlich oder per Telefon, nicht nur per Chat.
4. **MCP-Server einzeln freigeben:** jeder Server geht mit der Checkliste oben durch einen Pull Request, der die
   Konfiguration ändert. Zuerst im Pilot ([PILOT.md](PILOT.md)), erst danach im breiten Einsatz.
5. **Regelmäßig prüfen:** wöchentlich `bobi registry check`, `bobi audit` und `bobi usage`. Auffällig ist, wenn ein
   Skill Werkzeuge aufruft, die zu seinem Zweck nicht passen.
6. **Aufräumen:** nicht mehr gebrauchte Pakete mit Sperrliste markieren, ausgeschiedenen Herausgebern das Vertrauen
   entziehen.

## Grenzen

- Die Registry beweist, **wer** ein Paket signiert hat und dass es unverändert ist. Sie beweist nicht, dass der Inhalt
  harmlos ist. Das leistet nur die Prüfung vor dem Signieren.
- Ein gestohlener Herausgeber-Schlüssel erlaubt signierte Schad-Pakete, bis das Vertrauen entzogen ist. Es gibt keine
  Ablaufzeit und keine automatische Schlüsselrotation.
- Sperrlisten wirken erst, wenn `install` oder `check` läuft.
- MCP-Server und IDE-Erweiterungen sind nicht isoliert über Bobi hinaus: Die Sandbox (Container, Allowlist) begrenzt
  sie, sie ersetzt aber nicht die Prüfung.
- Die Verteilung von Modi und Regeln über Repositories hängt an eurem Review-Prozess. Sorgt dafür, dass `.bobi/` und
  `bobi.example.jsonc`-Kopien bei Pull Requests genauso geprüft werden wie Code.

Weiterführend: [Handbuch, Abschnitt Registry](HANDBUCH.md#signierte-registry-für-skills-und-slash-befehle) ·
[Handbuch, MCP](HANDBUCH.md#9-mcp) · [ADR-0023](adr/0023-signed-registry.md) ·
[ADR-0025](adr/0025-registry-revocation.md) · [ADR-0015](adr/0015-mcp.md) ·
[Checkliste Produktion](PRODUKTION.md).
