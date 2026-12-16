# Gladys Marées France

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-marees-france?sort=semver)](https://github.com/William-De71/gladys-marees-france/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-marees-france/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-marees-france/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Marées France pour Gladys Assistant](cover.jpg)

Intégration externe [Gladys Assistant](https://gladysassistant.com) pour les **marées des ports français** : heures et hauteurs des pleines et basses mers, coefficients et hauteur d’eau en continu, calculés en local à partir de données ouvertes : les constantes de marégraphes de [TICON-4](https://www.seanoe.org/data/00980/109129/) et les niveaux de référence publiés par le [SHOM](https://www.data.gouv.fr/datasets/references-altimetriques-maritimes) (métropole et outre-mer). Des scènes se déclenchent avant chaque marée ou lors des grandes marées, et trois widgets montrent la courbe du jour, les prochaines marées et les coefficients.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Intégration communautaire, ni affiliée au SHOM ni approuvée par lui. Ce ne sont pas des prédictions officielles : ne les utilisez jamais pour naviguer.

## Fonctionnalités

- Jusqu’à **5 ports** parmi 190 : choix dans une liste déroulante, ou par leur nom (recherche sans accents ni majuscules), jamais de JSON. 82 ont leur propre marégraphe ; les 108 autres, marqués **≈**, sont déduits d’un port voisin.
- Un **appareil par port** : hauteur d’eau actuelle, marée montante ou descendante, prochaine marée en clair, minutes avant la prochaine pleine et basse mer et leurs hauteurs, coefficient de la prochaine pleine mer et coefficient maximal du lendemain.
- **2 déclencheurs de scène** (pleine ou basse mer dans N minutes ou à l’heure ; grande marée de coefficient ≥ N), **1 action de scène** (lire la prochaine marée) et **3 widgets** (ci-dessous).
- **Ni réseau ni compte** : les marées sont calculées dans le conteneur, chaque jour, et les états chaque minute.
- Quatre langues partout : anglais, français, allemand, espagnol.

## Fonctionnement

![Architecture : Gladys dialogue avec le conteneur de l’intégration, qui calcule les marées avec les données qu’il embarque (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[conteneur gladys-marees-france]
  I -- "appareils, états, événements de scène, widgets" --> G
  T["TICON-4 : constantes de 80 marégraphes"] --> I
  L["SHOM : niveaux de référence des ports"] --> I
  I --> D[("/data : événements déjà déclenchés")]
```

De la recherche à un état :

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  U->>G: choisit « Brest » dans la configuration
  G->>I: configuration mise à jour
  I->>I: calcule marées, hauteurs, coefficients
  I->>G: appareil « Marée Brest » découvert
  U->>G: Découvrir, puis ajoute l’appareil
  G->>I: appareil créé
  I->>G: tous ses états
  loop chaque minute
    I->>G: compte à rebours, hauteur (pas de 5 min)
    I->>G: événements de scène atteints (une seule fois)
  end
```

Le calcul est une prédiction harmonique ([neaps](https://github.com/openwatersio/neaps), MIT) sur les constantes des marégraphes (TICON-4, CC BY 4.0, via la [base slackwater](https://github.com/openwatersio/slackwater-database)). Les hauteurs sont calées sur le zéro des cartes grâce au niveau moyen que le SHOM publie en Licence Ouverte 2.0. Les coefficients suivent leur définition, à partir de la marée semi-diurne de Brest. Un port sans marégraphe (≈) reprend la marée d’un voisin, décalée dans le temps et mise à l’échelle entre leurs niveaux de référence.

Précision, face à 8 jours de prédictions officielles : 5 minutes (13 au plus) et 3 cm à Brest, coefficients à 2 points près ; 10 minutes (26 au plus) et 1 cm à Fort-de-France. Pour les ports approximatifs, des essais entre marégraphes donnent une médiane de 4 minutes et 5 cm, avec des écarts qui peuvent dépasser 20 minutes par endroits. La météo (vent, pression) n’est jamais prise en compte.

### Transport

`transports: ["local"]` : l’intégration n’utilise jamais le réseau, toutes ses données sont dans l’image.

## Appareils et fonctionnalités

| Fonctionnalité                         | Catégorie / type             | Unité   |
| -------------------------------------- | ---------------------------- | ------- |
| Hauteur d’eau                          | `level-sensor` / `decimal`   | m       |
| Marée (montante / descendante)         | `text` / `text`              | —       |
| Prochaine marée (en clair)             | `text` / `text`              | —       |
| Pleine mer dans / Basse mer dans       | `duration` / `integer`       | minutes |
| Hauteur de la prochaine pleine / basse | `level-sensor` / `decimal`   | m       |
| Coefficient, coefficient max demain    | `counter-sensor` / `integer` | —       |

Un appareil « Marée &lt;port&gt; » par port, identifiant externe construit sur le code SHOM du port (`BREST`, `FORT-DE-FRANCE`). Les coefficients n’existent que pour les ports de la Manche et de l’Atlantique. Les hauteurs sont au-dessus du zéro des cartes (zéro hydrographique).

## Déclencheurs, actions de scène et widgets

![Les trois widgets : marée du jour avec sa courbe, prochaines marées, coefficients (illustration générée, pas une capture d’écran)](docs/assets/widgets.fr.png)

**Widgets** : Marée du jour (hauteur d’eau, tendance, prochaine marée, coefficient, courbe de la journée avec ses pleines et basses mers), Prochaines marées (les huit suivantes, datées, avec leur coefficient), Coefficients de marée (deux semaines en barres, pic et prochaine grande marée). Réglage commun : le port (vide = le premier de la configuration).

**Déclencheurs** :

- **Marée : pleine ou basse mer** — à l’heure de la marée ou 15 min à 6 h avant ; filtres port et type de marée.
- **Marée : grande marée** — une pleine mer de coefficient ≥ 70 à 115, à son heure ou jusqu’à la veille ; la basse mer qui suit est fournie (pêche à pied).

**Action** : lire la prochaine marée (pleine, basse ou la prochaine) d’un port, avec un résumé prêt pour un message.

Exemples :

- 1 h avant la pleine mer à Saint-Malo → envoyer « Pleine mer à 10:40 (10,49 m, coef. 56) » sur Telegram.
- La veille d’une grande marée de coefficient ≥ 95 → prévenir la famille avec l’heure de la basse mer, pour la pêche à pied.
- À la basse mer → fermer le volet roulant du ponton (ou tout autre appareil).

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (mots-clés et pays du catalogue de Gladys 5.3, widgets et scènes) : les instances plus anciennes ne peuvent pas installer l’intégration.
- Ni accès à Internet, ni compte, ni clé.

## Installation

- **Depuis le store** : Intégrations → Marées France → Installer.
- **Depuis l’URL du dépôt** : Intégrations → intégration externe → `https://github.com/William-De71/gladys-marees-france`.
- **Mode développeur** : lancez `npm start` avec les variables fournies par Gladys (voir Développement).

## Configuration

| Champ             | Par défaut  | Rôle                                                                                   |
| ----------------- | ----------- | -------------------------------------------------------------------------------------- |
| Port              | —           | Le port principal, dans la liste (tapez ses premières lettres pour y aller)            |
| Autres ports      | —           | Jusqu’à quatre de plus, par leur nom, séparés par des virgules (`Saint-Malo, Roscoff`) |
| Langue des textes | automatique | Noms des appareils, états texte et résumés des scènes                                  |

Boutons : **Rechercher un port** (vérifie un nom), **Recalculer**, **Diagnostic** (écrit l’état de l’intégration dans l’onglet Journaux, à joindre à un rapport de bug : Gladys ne transmet pas `DEBUG` au conteneur).

## Utilisation

1. Choisissez un port, et éventuellement d’autres par leur nom.
2. **Découvrez**, puis ajoutez les appareils « Marée … ».
3. Ajoutez les widgets à un tableau de bord, et créez des scènes avec les déclencheurs et l’action.

## Développement

```bash
npm install
npm test                       # node --test, ne touche jamais le réseau
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
node scripts/build-ports.mjs  # données des ports, depuis les données ouvertes (voir le script)
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<langue>.png
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` (fournis par Gladys en mode développeur) ; `TZ` fixe le fuseau. `DEBUG=gladys-integration-sdk` affiche les journaux du SDK.

Les tests comparent le calcul local aux prédictions officielles enregistrées pour Brest et Fort-de-France, et couvrent les 190 ports, jours locaux et changement d’heure, appareils (les champs exigés par l’écran de découverte), événements de scène (une seule fois, délai de grâce de 10 min), widgets (`validateWidgetContent`), manifeste, quatre langues, script de release, et l’intégration complète face au faux Gladys du SDK. `test/structure.test.js` fige toutes les clés stockées chez les utilisateurs, codes de port compris.

## Processus de release

![Pipeline de release (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version d’après les [Conventional Commits](https://www.conventionalcommits.org/fr/) depuis le dernier tag : `feat` → mineure, `fix` / `perf` → correctif, `!` ou `BREAKING CHANGE` → majeure (une mineure tant qu’on est sous 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l’image multi-architecture construite, puis `main` reçoit le commit de release, la GitHub Release est créée et un dernier job vérifie l’image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit squash, puis la ligne du changelog : écrivez-le en anglais, pour l’utilisateur (`pr-title.yml` le vérifie). N’éditez jamais `CHANGELOG.md` à la main.
- 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` affiche la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l’environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l’obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l’image) pour terminer une release.
- Après la première release, rendez public le package `ghcr.io` (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez les problèmes avec les versions de Gladys et de l’intégration, le port concerné et la sortie du bouton **Diagnostic** (onglet Journaux).

## Contribuer

Issues et pull requests bienvenues. Lancez `npm run format:check && npm run lint && npm test` avant d’ouvrir une pull request, et gardez inchangés tous les identifiants externes et clés stockées (voir [CLAUDE.md](CLAUDE.md)).

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les vulnérabilités en privé. L’intégration n’a ni secret ni compte ; elle n’écrit que dans `/data`.

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures d’écran. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licence

[Licence Apache 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). Constantes de marée : TICON-4 (Hart-Davis, Dettmering, Seitz), CC BY 4.0. Niveaux de référence : SHOM, Références Altimétriques Maritimes, Licence Ouverte 2.0. Merci à la documentation et au SDK de Gladys, et au projet neaps / slackwater.
