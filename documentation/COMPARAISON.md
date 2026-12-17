# PPO, DQN, génétique, AlphaZero, SAC, self-play : les six façons d'apprendre

Les guides détaillés : [ORBITA et PPO](1-PPO.md), [PRISMA et DQN](2-DQN.md), [LIANA et l'algorithme génétique](3-GENETIQUE.md), [ABYSSA et AlphaZero](4-ALPHAZERO.md), [DERIVA et SAC](5-SAC.md), [KORONA et le self-play](6-SELF-PLAY.md).

## 1. L'idée de chacun en une phrase

- **PPO** : « ce geste a mieux marché que prévu, je le ferai plus souvent. »
- **DQN** : « je donne une note à chaque geste, et je prends le meilleur. »
- **Génétique** : « les meilleures IA ont des enfants, les autres disparaissent. »
- **AlphaZero** : « j'imagine la suite avant de jouer, et j'apprends de ce que j'ai imaginé. »
- **SAC** : « je dose mes gestes, et je garde plusieurs bonnes façons de faire. »
- **Self-play** : « mon adversaire, c'est moi : il progresse en même temps que moi. »

Une image : apprendre à cuisiner.

- PPO goûte son plat et ajuste un peu la recette, sans jamais tout changer d'un coup.
- DQN tient un carnet où chaque ingrédient a une note selon la situation.
- Le génétique engage 240 cuisiniers, garde les meilleurs, et mélange leurs recettes.
- AlphaZero imagine le goût de chaque recette avant d'allumer le feu, et son palais s'améliore à force d'imaginer.
- SAC ne choisit pas « du sel ou pas », mais « combien de sel », et deux critiques sévères goûtent chaque plat.
- Le self-play organise chaque jour un concours contre le cuisinier de la veille.

## 2. Les différences

| | PPO | DQN | Génétique | AlphaZero | SAC |
|---|---|---|---|---|---|
| Ce qu'il apprend | quoi faire | combien vaut chaque geste | rien : il sélectionne | quoi faire, et combien espérer | quoi faire, et combien vaut chaque geste |
| Réfléchit avant de jouer ? | non | non | non | **oui** | non |
| Doit connaître les règles ? | non | non | non | **oui**, pour imaginer la suite | non |
| Combien d'IA | une | une | une population | une | un pilote et deux juges |
| Quand il juge | après chaque décision | après chaque décision | à la fin des parties | à la fin des parties | après chaque décision |
| Anciennes parties | jetées | gardées et relues | jetées | gardées et relues | gardées et relues |
| Comment il change les poids | calcul précis (gradient) | calcul précis (gradient) | au hasard, puis tri | calcul précis (gradient) | calcul précis (gradient) |
| Comment il explore | il tire au sort selon ses probabilités | gestes au hasard, de moins en moins | mutations | il essaie dans sa tête | il est récompensé quand il reste varié |
| Gestes possibles | tous types | une liste seulement | tous types | une liste, dans sa version de base | des gestes à doser, dans sa version de base |

**Et le self-play ?** Ce n'est pas un concurrent des cinq autres. C'est une réponse à une autre question : **contre qui s'entraîner ?** Il a toujours besoin d'un algorithme pour corriger le réseau. Dans KORONA, c'est PPO. AlphaZero l'utilise aussi pour les échecs et le go ; pas dans ABYSSA, qui se joue seul.

PPO, DQN, AlphaZero et SAC sont de l'**apprentissage par renforcement**. L'algorithme génétique appartient à une autre famille : l'**optimisation évolutionnaire**. Tous entraînent ici un réseau de neurones.

## 3. Ce qui s'est passé dans ce projet

| | ORBITA (PPO) | PRISMA (DQN) | LIANA (génétique) | ABYSSA (AlphaZero) | DERIVA (SAC) | KORONA (self-play) |
|---|---|---|---|---|---|---|
| Paramètres | 10 563 | 19 331 | 205 | 116 934 | 82 180 *** | 81 099 |
| Expérience | 1 million de décisions | 300 000 décisions | 217 440 parties | 4 millions de coups | 24,6 millions de décisions | 266 327 parties |
| Durée | 4 min | 23 min * | 36 min * | 48 min ** | 15 min (carte graphique) | 33 min (carte graphique) |
| Record | 632 | 1 643 | 351 | 1 871 | 2 614 | 5 niveaux |
| Score médian | 487 | 1 553 | 265 | 1 453 | 2 361 | – |
| Parties perdues sur 1 000 | 0 | 0 | 206 | 42 | on ne perd pas | – |
| Entraînements complets réussis | 1 sur 3 | 2 sur 2 | 1 sur 1 | 1 sur 1 | 2 sur 2 | 1 sur 2 |

\* Les deux entraînements tournaient en même temps : seuls, ils iraient plus vite.

\*\* Avec la pleine vitesse du processeur demandée à Windows, ce que les trois premiers ne faisaient pas.

\*\*\* Le pilote seul. Ses deux juges ne servent qu'à l'entraînement.

**Attention :** ce sont six jeux différents. Ce tableau ne dit donc **pas** quel algorithme est le meilleur. Pour le savoir, il faudrait les essayer tous sur le même jeu, avec plusieurs graines.

## 4. Lequel choisir ?

| Ta situation | Bon premier choix |
|---|---|
| Tu ne sais pas lequel prendre | PPO : il marche souvent sans trop de réglages |
| Peu de gestes possibles, et chaque partie coûte cher à jouer | DQN : il réutilise ses souvenirs |
| Gestes à doser, comme un volant ou un bras de robot | SAC, ou PPO |
| Tu peux seulement noter le résultat final | génétique |
| Petit réseau, beaucoup de processeurs | génétique |
| Les règles sont connues et il y a du temps pour réfléchir (échecs, puzzles) | AlphaZero |
| Il y a un adversaire | self-play, avec PPO ou AlphaZero |
| Tu veux comprendre pourquoi l'IA agit | DQN : ses notes se lisent. AlphaZero : on voit ce qu'elle a imaginé |

## 5. Processeur ou carte graphique ?

| | Processeur | Carte graphique |
|---|---|---|
| Elle est forte pour | quelques parties, un petit réseau | des milliers de parties en même temps |
| Jeux | ORBITA, PRISMA, LIANA, ABYSSA | DERIVA, KORONA |

La carte graphique n'accélère rien toute seule. Il a fallu écrire DERIVA et KORONA autrement, pour jouer 4 096 parties d'un coup.

## 6. Les leçons valables pour tous

1. **Vérifier d'abord que le jeu est faisable.** Une règle simple, avec les mêmes yeux que l'IA, doit déjà bien jouer. Sinon, le problème n'est pas l'algorithme.
2. **Quand l'IA bloque, regarder ce qu'elle voit.** Dans ORBITA comme dans PRISMA, il ne fallait pas plus d'entraînement, mais une meilleure observation.
3. **Elle fait ce qu'on récompense, pas ce qu'on espère.** La première version d'ORBITA survivait sans marquer, parce qu'on récompensait la survie.
4. **Mesurer sur des parties jamais vues, et contre un adversaire extérieur.** Dans KORONA, chaque version battait la précédente, et pourtant l'IA devenait plus faible contre un simple robot.
5. **La chance compte.** Une réussite ne prouve pas grand-chose, plusieurs oui.
6. **Les courbes ne montent pas tout droit.** Presque toutes les IA ont reculé à un moment avant de progresser.

## 7. Dans quel ordre lire le code ?

1. `ai/liana/train.py` : tout l'algorithme est visible, sans bibliothèque d'IA.
2. `ai/prisma/env.py` puis `ai/prisma/train.py` : observation, gestes, récompense, DQN.
3. `ai/deriva/train.py` : SAC complet, écrit à la main.
4. `ai/korona/train.py` : PPO écrit à la main, et le self-play. À lire avant ORBITA pour voir les calculs.
5. `ai/abyssa/search.py` puis `ai/abyssa/train.py` : la réflexion, puis l'apprentissage.
6. `ai/orbita/train.py` : PPO avec une bibliothèque.

Dans ORBITA et PRISMA, PPO et DQN viennent de la bibliothèque Stable-Baselines3 : leurs calculs internes ne sont pas dans ce projet.
