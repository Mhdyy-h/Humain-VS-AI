# Documentation

Un fichier par algorithme. Chacun part du jeu, explique l'idée sans formule, puis montre le réseau, les réglages, la courbe d'apprentissage, les ratés et les formules exactes, avec l'endroit du code où les trouver.

| | Algorithme | Jeu | À lire pour comprendre |
|---|---|---|---|
| 1 | [PPO](1-PPO.md) | ORBITA | les bases : observation, récompense, acteur et critique |
| 2 | [DQN](2-DQN.md) | PRISMA | donner une note à chaque geste, rejouer ses souvenirs |
| 3 | [Algorithme génétique](3-GENETIQUE.md) | LIANA | apprendre sans gradient, par sélection |
| 4 | [AlphaZero](4-ALPHAZERO.md) | ABYSSA | réfléchir avant de jouer |
| 5 | [SAC](5-SAC.md) | DERIVA | doser un geste au lieu de choisir un bouton |
| 6 | [Self-play](6-SELF-PLAY.md) | KORONA | s'entraîner contre soi-même, et le mécanisme d'attention |

Ensuite, [la comparaison des six](COMPARAISON.md) : leurs différences, lequel choisir, et ce qui a servi partout.

L'ordre conseillé est celui du tableau. Le premier fichier explique tous les mots de base ; les suivants les supposent connus.

## Les mots qui reviennent partout

| Mot | Sens |
|---|---|
| **Observation** (ou état) | les nombres que l'IA reçoit à un instant : positions, vitesses, distances |
| **Action** | ce qu'elle décide : sauter, tourner, envoyer des troupes |
| **Récompense** | le nombre qui lui dit si c'était bien |
| **Épisode** | une partie, du début à la fin |
| **Politique** | sa façon de jouer : la règle qui passe de l'observation à l'action |
| **Valeur** | le total de récompenses qu'elle peut encore espérer depuis une situation |
| **Paramètres** (ou poids) | les nombres du réseau, ceux que l'entraînement modifie |
| **Hyperparamètres** | les réglages choisis à la main avant l'entraînement |
| **Gradient** | dans quel sens pousser chaque poids pour réduire l'erreur |
| **Graine** | le nombre qui fixe le hasard, pour pouvoir refaire la même partie |

## Les lettres des formules

| Signe | Sens |
|---|---|
| $s$, $a$, $r$, $s'$ | situation, action, récompense, situation suivante |
| $\theta$ | les poids du réseau |
| $\pi(a \mid s)$ | probabilité de faire $a$ dans la situation $s$ |
| $V(s)$ | valeur de la situation |
| $Q(s, a)$ | valeur du geste $a$ dans cette situation |
| $\gamma$ | importance du futur, entre 0 et 1 |

Les formules s'affichent correctement sur GitHub et dans l'aperçu Markdown de VS Code.

## Comment les chiffres ont été obtenus

Toutes les mesures viennent de parties que l'IA n'a jamais vues pendant son entraînement. Le détail est dans le fichier `record.py` de chaque jeu. Les jeux existent en deux versions, TypeScript pour jouer et Python pour entraîner : les fichiers `test_parity.py` vérifient que les deux donnent exactement les mêmes parties.
