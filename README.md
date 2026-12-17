# Humain vs IA

**Jouer : [humain-vs-ia.vercel.app](https://humain-vs-ia.vercel.app)**

![Les six jeux](public/apercu.jpg)

Six petits jeux d'arcade, et pour chacun une IA qui a appris à y jouer toute seule. Tu joues, tu compares ton score au sien, et la page d'accueil compte combien d'IA tu as battues.

Au départ, je voulais surtout comprendre comment une machine apprend. J'ai donc pris un algorithme différent à chaque jeu, pour les voir travailler sur quelque chose de concret plutôt que dans un cours.

| Jeu | Il faut… | Algorithme | À battre |
|---|---|---|---|
| ORBITA | changer d'orbite avant de toucher une pointe | [PPO](documentation/1-PPO.md) | 632 |
| PRISMA | tourner un cristal pour recevoir chaque rayon sur sa couleur | [DQN](documentation/2-DQN.md) | 1 643 |
| LIANA | se balancer de liane en liane | [génétique](documentation/3-GENETIQUE.md) | 351 |
| ABYSSA | fusionner des bulles, du plancton à la baleine | [AlphaZero](documentation/4-ALPHAZERO.md) | 1 871 |
| DERIVA | déraper au ras des murs sans les toucher | [SAC](documentation/5-SAC.md) | 2 614 |
| KORONA | prendre les îles de l'IA, qui joue en face de toi | [self-play](documentation/6-SELF-PLAY.md) | 5 niveaux |

Les nombres sont les meilleurs scores de chaque IA sur 1 000 parties qu'elle n'avait jamais vues.

Ça se joue au doigt sur téléphone, au clavier ou à la souris sur ordinateur.

![Sur téléphone](documentation/telephone.png)

## Est-ce que l'IA triche ?

Non, et c'est la partie qui m'a demandé le plus de soin. Une IA qui réagit en une milliseconde gagne toujours, et ça n'apprend rien à personne.

Dans les jeux de réflexes, elle voit donc avec 100 ms de retard et prend 15 décisions par seconde. Elle voit à peu près la même chose que toi, pas la suite de la partie. Dans KORONA, elle donne au plus deux ordres par seconde. À l'inverse, c'est toi qui reçois un coup de main dans DERIVA sur téléphone, parce que conduire au doigt est vraiment plus dur. Les réglages exacts sont dans la documentation, y compris les endroits où elle garde un petit avantage.

## Ce qui a raté

Les échecs m'ont plus appris que les réussites. Trois exemples :

**Elle fait ce qu'on récompense.** La première IA d'ORBITA gagnait un point par obstacle évité. Elle est devenue immortelle et ennuyeuse : elle survivait sans s'intéresser aux étoiles. J'ai récompensé les points à la place, et son score sur les trente premiers obstacles est passé de 36 à 82.

**S'entraîner contre soi-même ne suffit pas.** Dans KORONA, chaque nouvelle version écrasait la précédente. Je pensais que tout allait bien, jusqu'à ce que je la mette face à un robot de vingt lignes : elle perdait six parties sur dix. Elle avait appris à battre son propre style, et rien d'autre.

**La chance compte.** Sur ORBITA, j'ai lancé trois entraînements identiques en changeant seulement le tirage au sort du départ. Un seul a marché.

## Lancer le projet

Il faut [Node.js](https://nodejs.org) 24 ou plus récent.

```
npm install
npm run dev
```

`npm test` vérifie les règles des six jeux, `npm run build` prépare le site dans `dist/`.

Pas de moteur de jeu, pas d'images, pas de fichiers audio : tout est dessiné dans un canvas et les sons sont calculés en direct. Chaque jeu tient dans trois fichiers, `sim.ts` pour les règles, `main.ts` pour le dessin et `sound.ts` pour la musique.

## Entraîner une IA

Les IA s'entraînent en Python, dans une copie exacte des jeux. Les modèles déjà entraînés sont dans `ai/<jeu>/models/`.

```
pip install -r ai/requirements.txt
python ai/orbita/train.py
python ai/orbita/test_parity.py
```

Le premier script prend environ quatre minutes. Le second rejoue des parties dans les deux langages et s'arrête à la moindre différence : si le jeu Python et le jeu du navigateur ne donnent pas les mêmes nombres, l'IA apprend un autre jeu que le tien.

DERIVA et KORONA simulent 4 096 parties à la fois et demandent une carte graphique NVIDIA (une RTX 3050 Ti de 4 Go suffit), avec la version de PyTorch qui va avec :

```
pip install torch==2.15.0+cu132 numpy --index-url https://download.pytorch.org/whl/cu132
```

## Où trouver quoi

```
src/<jeu>/         les jeux, en TypeScript
src/shared/        ce qu'ils ont en commun : écran, entrées, son, records
src/arena/         la page d'accueil
ai/<jeu>/          les mêmes règles en Python, l'entraînement, les modèles
documentation/     un cours par algorithme
```

Pour comprendre les algorithmes, commence par [la documentation](documentation/README.md). Elle part de zéro, avec les vrais chiffres de ce projet.

## Les limites

Ce sont six jeux différents, donc les scores ne disent pas quel algorithme est le meilleur. Plusieurs IA n'ont eu qu'un seul entraînement complet. Et celle de DERIVA cogne encore les murs une douzaine de fois par partie : si tu enchaînes les dérapages proprement, elle est prenable.
