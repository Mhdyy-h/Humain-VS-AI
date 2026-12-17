# Comment l'IA d'ABYSSA a appris à jouer (AlphaZero)

Les chiffres viennent du code et du modèle réellement entraîné. Si tu n'as jamais lu de guide, commence par [celui d'ORBITA](1-PPO.md) : il explique les mots de base.

## 1. L'essentiel

Les IA des trois autres jeux **réagissent** : elles regardent l'écran, et leur réseau répond aussitôt. Celle d'ABYSSA **réfléchit** : avant chaque coup, elle imagine la suite, comme un joueur d'échecs.

C'est l'idée d'AlphaZero, le programme de DeepMind qui a appris seul les échecs et le go.

| | |
|---|---|
| Algorithme | AlphaZero, adapté à un jeu pour un seul joueur |
| Modèle | un réseau de 116 934 paramètres |
| Entraînement | 4 millions de coups, soit 22 178 parties |
| Temps réel | 48 minutes sur processeur |
| Résultat | 1 871 points au maximum, 1 453 en médiane, 95,8 % des parties terminées sur 1 000 |

Tout est écrit à la main, sans bibliothèque d'apprentissage par renforcement : `search.py` pour la réflexion, `train.py` pour l'apprentissage.

## 2. L'idée : l'intuition et la réflexion

| | L'intuition | La réflexion |
|---|---|---|
| C'est quoi ? | un réseau de neurones | une recherche dans les coups possibles |
| Vitesse | immédiate | lente |
| Elle répond à | « quelle colonne me plaît ? combien de points puis-je espérer ? » | « que se passe-t-il vraiment si je joue là ? » |

Chacune aide l'autre, et c'est tout le secret :

```
        l'intuition dit à la réflexion où regarder
     ┌───────────────────────────────────────────┐
     │                                           ▼
 INTUITION                                   RÉFLEXION
     ▲                                           │
     └───────────────────────────────────────────┘
        la réflexion montre à l'intuition le meilleur coup
```

Une intuition un peu meilleure donne une réflexion meilleure, qui donne de meilleurs exemples à l'intuition. Et ainsi de suite.

## 3. La réflexion (MCTS)

Son nom complet est *recherche arborescente Monte-Carlo*. Avant chaque coup, l'IA imagine 48 suites à l'entraînement, 200 pour son record. Chacune se déroule en quatre temps :

1. **Descendre.** Elle part de la vraie grille et joue dans sa tête, en choisissant à chaque fois le coup le plus intéressant.
2. **S'arrêter** dès qu'elle arrive sur une position jamais imaginée.
3. **Demander l'avis du réseau** sur cette position : combien de points espérer d'ici ?
4. **Remonter** cette note à tous les coups qui y ont mené.

Le coup le plus intéressant, c'est une formule :

```
intérêt = note moyenne du coup + curiosité × intuition × (peu essayé ?)
```

Un coup est donc essayé s'il a bien marché, **ou** s'il plaît à l'intuition et qu'on l'a peu regardé. À la fin, l'IA joue le coup qu'elle a le plus essayé.

### Un exemple réel

Coup 19 d'une partie. L'IA tient une **crevette**, et la bulle suivante est un **plancton**.

| Colonne | Contenu, depuis la surface | Points immédiats | Intuition | Essais sur 200 |
|---|---|---|---|---|
| 1 | crevette | **3** | **52 %** | 58 |
| **2** | méduse, hippocampe, étoile | 0 | 41 % | **122** |
| 3 | pieuvre, méduse | 0 | 2 % | 5 |
| 4 | hippocampe | 0 | 3 % | 7 |
| 5 | vide | 0 | 3 % | 8 |

L'intuition veut fusionner les deux crevettes tout de suite. La réflexion dit non : elle pose la crevette sous l'étoile. Avec le plancton juste après, la colonne devient un **escalier** :

```
méduse → hippocampe → étoile → crevette → plancton
```

Un deuxième plancton fait alors tout tomber en chaîne : plancton + plancton = crevette, crevette + crevette = étoile… **70 points d'un coup**, au lieu de 3.

Personne ne lui a parlé d'escalier. Elle l'a trouvé seule.

### Et les bulles qu'elle ne connaît pas ?

Elle voit la bulle à lancer et la suivante, comme toi. Pour les autres, elle **tire au sort** des bulles possibles, différentes à chaque suite imaginée. Elle choisit donc des coups qui marchent bien en moyenne, sans jamais connaître l'avenir.

## 4. L'apprentissage

Neuf joueurs jouent sans arrêt, 32 parties chacun. Pendant ce temps, un élève corrige le réseau. Après chaque partie, il reçoit une leçon par coup joué :

| Question | Bonne réponse à apprendre |
|---|---|
| Où jouer ? | les coups que la **réflexion** a le plus essayés |
| Combien de points espérer ? | les points que la partie a **vraiment** donnés ensuite |

C'est tout. Il n'y a pas d'exemples humains, et aucun conseil de stratégie : seulement les règles du jeu.

Une astuce en plus : gauche et droite jouent le même rôle. La moitié des leçons sont donc retournées comme dans un miroir, ce qui en donne deux pour le prix d'une.

## 5. Le modèle

```
                                                  ┌─► 5 notes : où jouer
grille 5 × 5 ─► 32 filtres ─► 32 filtres ─► 128 ──┤
                  ▲                               └─► 1 nombre : points espérés
     bulle en main, suivante, palier
```

Ce réseau est **convolutif**, comme ceux qui reconnaissent des images. Un filtre est une petite loupe de 3 × 3 cases qui se promène sur la grille. Ce qu'il apprend dans un coin (« deux étoiles côte à côte ») lui sert donc partout.

| Couche | Calcul | Paramètres |
|---|---|---|
| Premiers filtres | 12 × 32 × 9 + 32 | 3 488 |
| Bulles et palier | (12 + 12 + 4) × 32 | 896 |
| Seconds filtres | 32 × 32 × 9 + 32 | 9 248 |
| Couche de 128 | 800 × 128 + 128 | 102 528 |
| Où jouer | 128 × 5 + 5 | 645 |
| Points espérés | 128 + 1 | 129 |
| **Total** | | **116 934** |

### Les règles pour rester juste

- Elle voit la même chose que toi : la grille, deux bulles, le palier.
- Elle ne connaît ni les bulles d'après, ni le moment où la partie s'arrête.
- La partie s'arrête à 200 bulles, pour elle comme pour toi.
- Elle n'a pas de temps de réaction, car toi non plus tu n'en as pas besoin : ce jeu n'a pas de chronomètre.

## 6. Les réglages

| Réglage | Valeur | Rôle |
|---|---|---|
| `SIMS` | 48, puis 200 pour le record | suites imaginées avant chaque coup |
| `CURIOSITY` | 1,5 | plus grand : elle essaie davantage de coups différents |
| `GAMMA` | 0,99 | un point dans 70 coups vaut moitié moins qu'un point tout de suite |
| `MEMORY` | 400 000 | leçons gardées ; les plus vieilles sont oubliées |
| `BATCH` | 1 024 | leçons étudiées à chaque correction |
| `REPLAY` | 4 | chaque leçon est étudiée 4 fois en moyenne |
| taux d'apprentissage | 0,001 → 0,0001 | corrections de plus en plus fines |
| `noise` | 25 % | hasard ajouté à l'intuition, à l'entraînement seulement |

**Pourquoi ajouter du hasard ?** Sans lui, l'IA rejouerait toujours ses coups préférés et n'en découvrirait jamais de meilleurs. Pendant l'entraînement, elle joue donc un peu moins bien que son vrai niveau, exprès.

## 7. Les résultats

Score médian sur les 100 mêmes parties, à chaque étape.

| Coups joués | Temps | Intuition seule | Avec réflexion (48 suites) |
|---|---|---|---|
| 0 | 0 | 172 | 1 002 |
| 100 000 | 1 min | 160 | 1 178 |
| 200 000 | 2 min | 330 | 1 247 |
| 400 000 | 4 min | 743 | 1 295 |
| 700 000 | 7 min | 1 084 | 1 304 |
| 1 000 000 | 11 min | 1 173 | 1 308 |
| 2 000 000 | 22 min | 1 279 | 1 370 |
| 4 000 000 | 48 min | **1 386** | **1 436** |

À remarquer :

- **La réflexion seule joue déjà bien.** À 0 coup, le réseau ne sait rien, et pourtant l'IA marque 1 002 points : elle voit au moins les fusions proches.
- **L'intuition rattrape la réflexion.** À la fin, d'un simple coup d'œil, elle fait mieux (1 386) que la réflexion du début (1 002). Elle a appris à deviner ce qu'il fallait autrefois calculer.
- **La réflexion reste utile jusqu'au bout**, mais de moins en moins : elle ajoutait 830 points au début, 50 à la fin.
- Pour comparer : un robot écrit à la main, qui essaie tous les enchaînements de deux coups, marque 1 205 points en médiane.

### Son style

Mesuré sur 60 parties :

- **Elle vit de réactions en chaîne.** Seulement 8 % de ses coups déclenchent une chaîne de 3 fusions ou plus, mais ils rapportent 63 % de ses points. Sa plus longue : 9 fusions.
- **Elle range en escalier.** Dans ses colonnes, une bulle sur trois (32 %) est suivie de la créature juste en dessous. Au hasard, c'est 17 %.
- **Elle sait attendre.** Dans 8 % des coups, elle refuse des points immédiats pour mieux faire ensuite.

**Si tu veux la battre, copie-la :** range tes colonnes de la plus grande créature, près de la surface, à la plus petite.

## 8. Ce qui n'a pas marché du premier coup

1. **L'IA apprenait de son propre avis.** Dans ma première version, la note à apprendre venait surtout de l'opinion du réseau, qui ne savait encore rien. Pendant l'entraînement, le score moyen est passé de 851 à 630. Avec les points vraiment marqués, il monte.
2. **Windows ralentissait tout.** Il rangeait le calcul, lancé en arrière-plan, sur les cœurs économes du processeur. Une fonction de quelques lignes (`full_speed`) demande la pleine vitesse : 4 fois plus rapide.
3. **J'ai essayé cinq variantes courtes** (400 000 coups chacune). Avec la réflexion, aucune ne battait clairement les autres. J'ai gardé celle dont l'intuition était parmi les meilleures, sans rendre le réseau plus gros.

## 9. Pourquoi cet algorithme ici ?

AlphaZero a besoin de deux choses, et ABYSSA a les deux :

- **un simulateur parfait** : pour imaginer la suite, il faut connaître les règles exactes ;
- **du temps pour réfléchir** : ici, rien ne presse.

Dans ORBITA ou LIANA, il faut décider plusieurs fois par seconde. Réfléchir longtemps avant chaque geste y serait bien plus difficile.

## 10. Les limites

- **C'est une adaptation.** Le vrai AlphaZero joue à deux, contre lui-même. Ici, il n'y a pas d'adversaire : l'IA cherche seulement à marquer plus.
- **Elle perd encore** dans environ 4 parties sur 100.
- **Elle travaille beaucoup.** 4 millions de coups avec 48 suites chacun, cela fait 192 millions de suites imaginées.
- **Un seul entraînement complet** a été fait. Les essais courts ont tous progressé, mais je ne peux pas dire à quel point le score final dépend de la chance.

## Les formules, pour aller plus loin

**1. Choisir un coup pendant la réflexion.** Dans une position de l'arbre, pour chaque colonne $a$ :

$$\text{intérêt}(a) = \hat{Q}(a) + c \cdot \big(P(a) + 0{,}01\big) \cdot \frac{\sqrt{N}}{1 + n(a)}$$

| Signe | Sens |
|---|---|
| $\hat{Q}(a)$ | note moyenne du coup, ramenée entre 0 et 1 avec la plus petite et la plus grande note de l'arbre |
| $P(a)$ | intuition du réseau pour cette colonne |
| $N$ | nombre de passages dans la position |
| $n(a)$ | nombre d'essais de ce coup |
| $c = 1{,}5$ | curiosité |

C'est la formule PUCT d'AlphaZero. Ramener $Q$ entre 0 et 1 vient de MuZero : dans les échecs, une note est déjà entre -1 et 1, mais ici un score n'a pas de limite. Le 0,01 ajouté à l'intuition évite d'oublier complètement une colonne.

**2. Remonter la note.** Du bas de l'arbre vers le haut, avec les points $r$ gagnés à chaque coup :

$$v \leftarrow \frac{r}{100} + 0{,}99\,v$$

**3. Apprendre.** Le réseau donne des probabilités $p$ et une valeur $v$. La réflexion donne le nombre d'essais $n(a)$, la partie donne le vrai total $z$ :

$$\text{perte} = -\sum_a w(a) \log p(a) + \text{Huber}(v - z) \qquad w(a) = \frac{n(a)^2}{\sum_b n(b)^2}$$

Le carré accentue les coups préférés. Sans lui, le réseau copierait simplement la répartition des essais, y compris ceux faits par curiosité.

**4. Garder de la surprise.** Pendant l'entraînement, on mélange l'intuition de départ avec du hasard, pour que l'IA essaie aussi ce qu'elle croit mauvais :

$$P'(a) = 0{,}75\,P(a) + 0{,}25\,\eta_a \qquad \eta \sim \text{Dirichlet}(1)$$

La recherche est dans `ai/abyssa/search.py` (`dive`, `climb`, `think`), l'apprentissage dans `ai/abyssa/train.py`.

## 11. Les fichiers

| Fichier | Rôle |
|---|---|
| `ai/abyssa/sim.py` | les règles du jeu en Python |
| `ai/abyssa/env.py` | ce que l'IA voit, et son réseau (l'intuition) |
| `ai/abyssa/search.py` | la réflexion |
| `ai/abyssa/train.py` | l'apprentissage |
| `ai/abyssa/record.py` | mesure du record et de la courbe |
| `ai/abyssa/test_parity.py` | vérifie que Python et TypeScript sont identiques |
| `ai/abyssa/test_env.py` | vérifie l'équité et la réflexion |
| `ai/abyssa/models/` | le réseau de chaque étape et la courbe |

## 12. Essayer toi-même

Refaire l'entraînement dans un autre dossier, sans toucher au modèle actuel (compte environ 5 minutes pour 400 000 coups) :

```powershell
& "$HOME\.venvs\orbita\Scripts\python.exe" ai/abyssa/train.py ai/abyssa/essai 400000
```

Trois expériences, une par une :

1. **Presque sans réflexion :** `SIMS = 8` dans `train.py`. L'intuition apprend-elle encore, avec un professeur aussi pressé ?
2. **Sans curiosité :** `CURIOSITY = 0.1` dans `search.py`. L'IA découvre-t-elle toujours les escaliers ?
3. **Une IA qui vit dans l'instant :** `GAMMA = 0.5` dans `env.py`. Que devient son style ?
