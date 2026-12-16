# Marées France

## Présentation

Cette intégration apporte dans Gladys les marées des ports français, calculées sur votre Gladys à partir de données ouvertes (mesures de marégraphes et niveaux de référence) : heures et hauteurs des pleines et basses mers, coefficients et hauteur d’eau à tout moment. Elle couvre 190 ports en métropole et outre-mer.

Chaque port devient un appareil, des scènes se déclenchent avant chaque marée ou lors des grandes marées, et trois widgets montrent la courbe du jour, les prochaines marées et les coefficients.

![Les trois widgets : marée du jour avec sa courbe, prochaines marées, coefficients de marée (illustration générée, pas une capture d’écran)](https://raw.githubusercontent.com/William-De71/gladys-marees-france/main/docs/assets/widgets.fr.png)

**Ce ne sont pas des prédictions officielles : ne les utilisez jamais pour naviguer.** Elles sont en général à 5 à 10 minutes et quelques centimètres des valeurs officielles, et ne tiennent pas compte de la météo. Cette intégration communautaire n’est pas affiliée au SHOM.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- Ni accès à Internet, ni compte, ni clé.

## Configuration

| Champ             | Rôle                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------- |
| Port              | Le port principal, dans la liste. Tapez ses premières lettres pour y aller.                   |
| Autres ports      | Jusqu’à quatre de plus, par leur nom, séparés par des virgules : `Saint-Malo, Roscoff`.       |
| Langue des textes | Langue des noms d’appareils, des états texte et des résumés de scène. Automatique par défaut. |

Le bouton **Rechercher un port** vérifie un nom (accents et majuscules ignorés) et affiche les ports qui correspondent. **Recalculer** calcule à nouveau les marées (c’est fait seul chaque jour). L’état de connexion indique les ports suivis et les noms introuvables.

Le signe **≈** marque un port sans marégraphe : ses marées sont déduites d’un port voisin, donc approximatives (l’écart peut dépasser 20 minutes par endroits).

## Utilisation

### Appareils

Ouvrez l’onglet **Découverte** et ajoutez les appareils « Marée &lt;port&gt; ». Chacun a : la hauteur d’eau (m, par pas de 5 minutes), la marée (montante ou descendante), la prochaine marée en clair (« Pleine mer à 20:22 (6,07 m, coef. 62) »), les minutes avant la prochaine pleine et basse mer et leurs hauteurs, le coefficient de la prochaine pleine mer et le coefficient maximal du lendemain (ports de la Manche et de l’Atlantique). Les hauteurs sont au-dessus du zéro des cartes ; les heures suivent le fuseau horaire de Gladys.

### Widgets du tableau de bord

- **Marée du jour** : hauteur d’eau, tendance, prochaine marée, coefficient et courbe de la journée avec ses pleines et basses mers.
- **Prochaines marées** : les huit suivantes, datées, avec leur coefficient.
- **Coefficients de marée** : deux semaines en barres, le pic et la prochaine grande marée (coefficient ≥ 95).

Chaque widget a un réglage **Port** (un appareil port déjà ajouté) ; vide, il montre le premier port de la configuration.

### Scènes

- **Marée : pleine ou basse mer** : à l’heure de la marée ou de 15 minutes à 6 heures avant. Filtres : port, type de marée.
- **Marée : grande marée** : une pleine mer dont le coefficient atteint un seuil (70 à 115), à son heure ou jusqu’à la veille. L’heure de la basse mer qui suit est fournie.
- Action **Marée : lire la prochaine marée** : heure, hauteur, coefficient, hauteur actuelle et un résumé prêt pour un message.

Exemples : une heure avant la pleine mer, envoyer l’heure et la hauteur sur Telegram ; la veille d’une grande marée de coefficient 95 ou plus, prévenir pour la pêche à pied ; à la basse mer, fermer un volet.

Un événement manqué de plus de 10 minutes (Gladys arrêtée) n’est pas rejoué, et chaque événement n’est envoyé qu’une fois, même après un redémarrage.

### Transport

Tout est calculé dans le conteneur (badge « local ») : rien sur vous ne quitte votre réseau, et les marées fonctionnent sans Internet.

## Dépannage

- **« Port introuvable »** : utilisez le bouton Rechercher un port, puis copiez le nom exact dans « Autres ports ».
- **« Plus disponible »** : jusqu’à la version 0.2.0, les marées venaient du site du SHOM, qui a fermé cet accès. 197 des 387 ports (la plupart des ports étrangers, une partie de l’outre-mer et quelques ports de métropole) n’ont pas de données ouvertes exploitables : choisissez un autre port, et supprimez l’appareil de l’ancien.
- **Pas de coefficient** : ils n’existent que pour les ports de la Manche et de l’Atlantique.
- **Rapport de bug** : cliquez sur **Diagnostic** puis copiez les lignes « Diagnostic: » de l’onglet Journaux, avec les versions de Gladys et de l’intégration (Gladys ne transmet pas `DEBUG` au conteneur).
