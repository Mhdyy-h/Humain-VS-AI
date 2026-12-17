# Comment l'IA de KORONA a appris à faire la guerre (self-play)

Les chiffres viennent du code et des modèles réellement entraînés. Si tu n'as jamais lu de guide, commence par [celui d'ORBITA](1-PPO.md) : il explique les mots de base et PPO, qui sert aussi ici.

## 1. L'essentiel

Dans les cinq autres jeux, l'IA joue seule et on compare les scores. Ici, il y a un **adversaire**. Et cet adversaire, pour t'attendre, doit s'être entraîné contre quelqu'un. Mais contre qui ?

Le **self-play** répond : contre elle-même. Quand elle progresse, son adversaire progresse aussi. Il est toujours juste à son niveau.

| | |
|---|---|
| Méthode | self-play, corrigé par PPO, écrit à la main avec PyTorch |
| Modèle | un réseau à attention de 81 099 paramètres |
| Entraînement | 266 327 parties, 57,7 millions de décisions |
| Temps réel | 33 minutes sur la RTX 3050 Ti |
| Résultat | 100 % de victoires contre mon robot écrit à la main, sur 512 parties |

**Le self-play n'est pas un algorithme de correction.** Il dit *contre qui* jouer. PPO dit *comment* changer le réseau après la partie. Il faut les deux.

## 2. Une leçon, pas à pas

```
   4 096 parties en même temps, pendant 16 secondes de jeu
                        │
        qui joue en face ?
        ├─ la moitié : elle-même
        ├─ un quart  : une ancienne version d'elle-même
        └─ un quart  : un robot écrit à la main
                        │
        PPO : « ces ordres ont mieux marché que prévu, fais-les plus souvent »
                        │
                 on recommence, 220 fois
```

**Pourquoi d'anciennes versions ?** Comme à pierre-feuille-ciseaux : elle apprend à battre « pierre », puis oublie comment battre « ciseaux ». Rejouer contre son passé l'empêche d'oublier.

**Pourquoi un robot ?** C'est la leçon la plus importante de ce jeu : lis la partie 6.

## 3. Ce qu'elle voit

Pour chacune des 13 îles, 21 nombres :

| Nombre | Contenu |
|---|---|
| 2 | la position |
| 4 | le type : simple, ruche, forteresse, phare |
| 3 | à qui elle est : moi, l'autre, personne |
| 1 | combien de lucioles |
| 6 | les vols qui arrivent, les miens et les siens : bientôt, plus tard, bien plus tard |
| 5 | toute la partie : le temps restant, les forces et le nombre d'îles de chaque camp |

Chaque camp voit la carte comme s'il jouait en bas. Un seul réseau sait donc jouer des deux côtés.

## 4. L'attention : des îles qui se regardent

Les autres IA lisent une liste de nombres, toujours dans le même ordre. Pour une carte, c'est gênant : l'île numéro 4 n'a rien de spécial, ce qui compte, ce sont ses voisines.

L'**attention** règle ça. Chaque île pose une question aux douze autres : « qui me menace ? qui peut m'aider ? ». Elle écoute surtout celles qui répondent bien, et un peu plus celles qui sont proches.

C'est la brique de base des **transformers**, les réseaux derrière les IA qui écrivent, comme Claude. Là-bas, ce sont les mots qui se regardent. Ici, ce sont les îles.

À la fin, le réseau donne une note à chaque ordre possible :

```
13 îles de départ × 13 îles d'arrivée + « ne rien faire » = 170 ordres
```

Les ordres impossibles sont interdits avant de choisir.

### Les règles pour rester juste

- Au plus **2 ordres par seconde**, et 0,2 seconde entre ce qu'elle voit et son ordre.
- Elle ne voit rien de caché : tout est aussi sur ton écran.
- Les cartes sont symétriques : chaque île a sa jumelle dans l'autre camp.

## 5. Les réglages

| Réglage | Valeur | Rôle |
|---|---|---|
| `GAMES` | 4 096 | parties jouées ensemble |
| `ROUNDS` | 220 | nombre de leçons |
| `LENGTH` | 32 | décisions jouées entre deux leçons |
| `GAMMA` | 0,997 | elle pense loin : un gain dans 2 minutes compte encore pour moitié |
| `CLIP` | 0,2 | PPO ne change jamais trop d'un coup |
| `VARIETY` | 0,01 | petit bonus pour rester variée |
| `SNAPSHOT` | 10 | on garde une ancienne version toutes les 10 leçons |

**La récompense** : +1 pour une victoire, -1 pour une défaite. Mais la fin est loin, alors elle reçoit aussi un peu de points dès qu'elle prend l'avantage, en îles et en lucioles.

## 6. Le piège : imbattable contre soi, faible contre les autres

Mon premier entraînement complet jouait seulement contre elle-même et ses anciennes versions. Tout semblait parfait : pendant longtemps, chaque version écrasait la précédente. Puis je l'ai mesurée contre mon robot, qui ne change jamais.

| Leçon | Contre sa version d'avant | Contre mon robot |
|---|---|---|
| 20 | 94 % | 50 % |
| 40 | 100 % | **71 %** |
| 70 | 100 % | 68 % |
| 110 | 100 % | 54 % |
| 160 | 88 % | 42 % |
| 250 | **13 %** | 41 % |

Elle devenait **de plus en plus forte contre elle-même, et de plus en plus faible contre le reste du monde**. Elle avait inventé un style parfait pour battre... son propre style. Toi, tu ne joues pas comme elle. À la fin, elle perdait même contre une version plus jeune.

J'ai donc ajouté le robot parmi ses adversaires et tout recommencé :

| Leçon | Parties jouées | Contre sa version d'avant | Contre mon robot | Temps |
|---|---|---|---|---|
| 0 | 0 | – | 0 % | 0 min 26 |
| 5 | 5 779 | 92 % | 2 % | 1 min 29 |
| 20 | 29 261 | 97 % | 62 % | 4 min 13 |
| 40 | 58 431 | 100 % | 72 % | 7 min 15 |
| 70 | 93 194 | 97 % | 79 % | 11 min 45 |
| 110 | 129 455 | 91 % | 80 % | 17 min 39 |
| 160 | 192 109 | 97 % | 98 % | 24 min 51 |
| 220 | 266 327 | 89 % | 100 % | 33 min 13 |

**La leçon à retenir :** battre son passé ne prouve pas qu'on progresse. Il faut toujours un juge extérieur. Les grands projets de self-play font pareil : ils gardent une ligue d'adversaires différents.

**Sois prudent avec ce tableau** : maintenant, elle s'entraîne contre ce robot. Son score contre lui n'est donc plus tout à fait un examen surprise.

## 7. Les cinq niveaux

Chaque niveau est l'IA **à un moment de son apprentissage**. Tu affrontes donc son enfance, puis son âge adulte.

| Niveau | Nom | Leçon | Hasard | Contre mon robot | Contre le niveau d'en dessous |
|---|---|---|---|---|---|
| 1 | Page | 5 | 1 | 0 % | – |
| 2 | Garde | 20 | 1 | 25 % | 99 % |
| 3 | Chevalier | 70 | 1 | 69 % | 100 % |
| 4 | Général | 160 | 1,5 | 89 % | 94 % |
| 5 | Reine | 220 | 0,25 | 100 % | 94 % |

La colonne « Hasard » dit à quel point elle s'écarte de son ordre préféré : près de 0, elle joue presque toujours ce qu'elle croit le meilleur.

Chaque ligne : 100 parties contre le robot, et 100 contre le niveau d'en dessous, sur des cartes jamais vues.

**Je n'ai mesuré ces niveaux que contre des machines.** Leur difficulté contre un humain, c'est toi qui vas la découvrir.

## 8. L'IA joue dans ton navigateur

Dans les autres jeux, tu vois seulement un record. Ici, elle joue en direct. Il a fallu réécrire son cerveau en TypeScript (`src/korona/brain.ts`), avec les mêmes calculs qu'en Python.

`ai/korona/export.py` le vérifie : les deux versions regardent les mêmes 900 situations et doivent donner le même ordre. Résultat : 900 ordres identiques sur 900.

## 9. Ce qui n'a pas marché du premier coup

1. **Le camp du haut gagnait 58 % des parties, celui du bas 19 %.** Quand deux vols arrivaient au même instant, le premier de la liste passait avant. Maintenant, ils arrivent vraiment ensemble. Vérification : les mêmes ordres en miroir donnent toujours une égalité.
2. **Le self-play pur**, raconté dans la partie 6.
3. **La mémoire de la carte graphique.** Elle n'a que 4 Go. J'ai lancé deux entraînements en même temps : ils ont débordé et tout a ralenti. Il a fallu les faire l'un après l'autre.

## 10. Les limites

- **Un seul entraînement complet** avec cette dernière recette, une seule graine. Un autre donnerait une IA un peu différente.
- **Elle n'apprend plus** quand tu joues contre elle. Son cerveau est figé.
- Elle connaît surtout deux styles, le sien et celui du robot. Si tu inventes autre chose, tu peux la surprendre.

## Les formules, pour aller plus loin

**1. La correction** est celle de [PPO](1-PPO.md), avec $\gamma = 0{,}997$, $\lambda = 0{,}95$, $\varepsilon = 0{,}2$ et un bonus d'entropie de 0,01. Ici, elle est écrite à la main dans `ai/korona/train.py`, sans bibliothèque.

**2. La récompense.** L'avance $d$ d'un camp mélange les îles et les lucioles :

$$d = \frac{1}{2}\cdot\frac{\text{îles} - \text{îles adverses}}{13} + \frac{1}{2}\cdot\frac{\text{lucioles} - \text{lucioles adverses}}{\text{total} + 1}$$

À chaque décision, l'IA reçoit la variation $d_{t+1} - d_t$. À la fin, l'avance est remplacée par le résultat : +1, 0 ou -1. Si on additionne tout, les variations s'annulent et il ne reste que le résultat final. La boussole guide donc l'IA presque sans changer le but. C'est l'idée des récompenses *façonnées par un potentiel*.

Ce que gagne un camp, l'autre le perd : le jeu est *à somme nulle*. Une seule partie donne donc deux leçons.

**3. L'attention.** Chaque île $i$ produit une question $q_i$, une étiquette $k_i$ et un contenu $v_i$. L'importance que l'île $i$ donne à l'île $j$ est :

$$w_{ij} = \text{softmax}_j\Big(\frac{q_i \cdot k_j}{\sqrt{16}} + f \cdot \text{trajet}_{ij}\Big) \qquad \text{sortie}_i = \sum_j w_{ij}\,v_j$$

La partie $q \cdot k / \sqrt{d}$ est celle des transformers. Le terme $f \cdot \text{trajet}$ est ajouté ici : $f$ est appris, et il permet à une tête de regarder surtout les îles proches. Il y a 4 têtes par bloc, et 2 blocs.

**4. La note d'un ordre**, de l'île $i$ vers l'île $j$ :

$$\text{note}_{ij} = \frac{\text{départ}(h_i) \cdot \text{arrivée}(h_j)}{8} + f' \cdot \text{trajet}_{ij}$$

Le même calcul sert pour toutes les paires : le réseau n'apprend pas 169 ordres séparés, mais une seule façon d'évaluer « partir d'ici pour aller là ». Voir `Block` et `Net` dans `ai/korona/env.py`.

## 11. Les fichiers

| Fichier | Rôle |
|---|---|
| `ai/korona/sim.py` | les règles, pour des milliers de parties à la fois |
| `ai/korona/env.py` | ce que l'IA voit, le réseau à attention, le robot |
| `ai/korona/train.py` | le self-play et PPO |
| `ai/korona/export.py` | prépare les cinq niveaux pour le navigateur |
| `ai/korona/record.py` | mesure la force des niveaux |
| `ai/korona/test_parity.py`, `test_env.py` | les vérifications |
| `src/korona/brain.ts` | le cerveau, dans le navigateur |

## 12. Essayer toi-même

Un entraînement court dans un autre dossier (environ 10 minutes) :

```powershell
& "$HOME\.venvs\arene-gpu\Scripts\python.exe" ai/korona/train.py ai/korona/essai 40
```

Trois expériences, une par une :

1. **Retrouver le piège :** dans `train.py`, supprime la ligne qui contient `robot(sim, 1)[bot1]`, puis fais 160 leçons. Regarde `vs_robot` monter puis redescendre.
2. **Sans boussole :** remplace `lead(sim) - was` par `torch.zeros_like(was)`, et `final - was` par `final`. Apprend-elle encore, avec seulement victoire ou défaite ?
3. **Sans mémoire du passé :** remplace `random.choice(past)` par `net`.
