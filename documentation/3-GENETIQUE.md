# Comment l'IA de LIANA a appris à jouer (algorithme génétique)

Les chiffres viennent du code et du modèle réellement entraîné. Si tu n'as jamais lu de guide, commence par [celui d'ORBITA](1-PPO.md) : il explique les mots de base.

## 1. L'essentiel

PPO et DQN corrigent **une** IA, petit à petit. Ici, on fait comme la nature : on part de **240 IA au hasard**, on garde les meilleures, et elles ont des enfants un peu différents. On recommence 150 fois.

Aucune IA n'apprend pendant sa vie. **C'est la population qui progresse.**

| | |
|---|---|
| Algorithme | génétique (*neuroévolution*) |
| Modèle | un minuscule réseau de 205 paramètres |
| Entraînement | 151 générations de 240 IA, soit 217 440 parties |
| Temps réel | 36 minutes sur 10 cœurs du processeur |
| Résultat | 351 points au maximum, 265 en médiane, 79 % des parties terminées sur 1 000 |

L'algorithme entier tient dans un seul fichier, `ai/liana/train.py`, écrit à la main. C'est le plus simple de tous à lire.

## 2. Les mots à connaître

| Mot | Dans LIANA |
|---|---|
| **Individu** | une IA, donc un réseau de neurones |
| **Gènes** | ses 205 nombres (poids et biais) |
| **Population** | les 240 IA d'une génération |
| **Note** (*fitness*) | ce qu'elle a réussi à faire dans ses parties |
| **Élite** | les 12 meilleures, copiées telles quelles |
| **Croisement** | un enfant prend chaque gène au hasard chez l'un de ses deux parents |
| **Mutation** | certains gènes changent un peu, au hasard |

## 3. Une génération, étape par étape

```
   240 IA jouent chacune 6 parties
              │
              ▼
   on les classe par note
              │
     ┌────────┼──────────────────┐
     ▼        ▼                  ▼
 12 élites  48 parents       192 autres
 (copiées)  (ont des enfants) (disparaissent)
     │        │
     └───┬────┘
         ▼
   12 élites + 228 enfants = nouvelle population
```

1. **Jouer.** Les 6 parties changent à chaque génération, sinon les IA apprendraient ces parties par cœur. Mais toute la population joue les mêmes 6, pour que le classement soit juste.
2. **Classer.** On fait la moyenne des notes.
3. **Choisir les parents.** Parmi les 48 premières, on en tire deux au hasard et on garde la mieux classée. Les meilleures ont donc plus d'enfants, sans prendre toute la place.
4. **Croiser.** Chaque gène vient du premier ou du second parent, à pile ou face.
5. **Muter.** Un gène sur quatre reçoit un petit changement au hasard.

Les 12 élites font partie des 48 parents.

## 4. La note

```
note = points + lianes passées + distance ÷ 50
```

Un seul nombre, à la **fin** de la partie. On ne dit jamais à l'IA quel geste était bon. C'est la grande différence avec PPO et DQN, qui reçoivent une récompense après chaque décision.

La distance compte très peu. Elle sert à départager les débutantes : parmi des IA qui tombent toutes à l'eau, celle qui va un peu plus loin mérite d'avoir des enfants.

## 5. Le modèle

```
15 nombres ─► 12 neurones ─► 1 sortie : positive = tenir, négative = lâcher
```

| Couche | Calcul | Gènes |
|---|---|---|
| Entrée → 12 | 15 × 12 + 12 | 192 |
| 12 → sortie | 12 + 1 | 13 |
| **Total** | | **205** |

Il est **50 fois plus petit** que celui d'ORBITA. C'est voulu : les mutations cherchent au hasard, et plus il y a de gènes, plus il est difficile de tomber sur une bonne combinaison.

### Ce qu'elle voit

| N° | Contenu |
|---|---|
| 1 à 3 | Hauteur, vitesse horizontale, vitesse verticale |
| 4 et 5 | Accrochée ou non, dernier geste décidé |
| 6 et 7 | Position de la fleur tenue, ou de la prochaine |
| 8 et 9 | Temps déjà passé sur la liane, liane fragile ou non |
| 10 et 11 | Position de la fleur suivante |
| 12 et 13 | Prochaine plante carnivore : distance, hauteur |
| 14 et 15 | Prochaine luciole : distance, hauteur |

**Exemple réel**, au début d'une partie :

| Moment | Situation | Sortie | Geste |
|---|---|---|---|
| 0,13 s | elle vole, la fleur est devant elle | + 0,83 | tenir |
| 0,60 s | elle a dépassé la fleur et remonte | - 2,17 | lâcher |
| 0,93 s | elle arrive presque en haut de son vol | + 0,61 | tenir |

Lâcher en remontant, juste après la fleur, donne le meilleur élan. Personne ne le lui a expliqué : celles qui le faisaient ont eu plus d'enfants.

### Les règles pour rester juste

Les mêmes que dans ORBITA : 100 ms de réaction, 15 décisions par seconde, et la partie s'arrête à 200 lianes pour elle comme pour toi.

## 6. Les réglages

| Réglage | Valeur | Rôle |
|---|---|---|
| `POPULATION` | 240 | plus grand : plus d'idées, mais plus lent |
| `GENERATIONS` | 150 | durée de l'évolution |
| `GAMES` | 6 | parties par IA : réduit la chance dans la note |
| `ELITE` | 12 | protège les meilleures des mauvaises mutations |
| `PARENTS` | 48 | 1 sur 5 se reproduit : c'est la sélection |
| `MUTATION` | 0,25 | part des gènes modifiés chez un enfant |
| `sigma` | 0,54 → 0,04 | taille des mutations, de plus en plus fines |
| `seed` | 0 | graine du hasard |

**Comprendre `sigma` :** au début, de grandes mutations explorent des styles de jeu très différents. À la fin, de petites mutations polissent le meilleur style. C'est le même rôle que `learning_rate` dans PPO.

## 7. Les résultats

La meilleure IA de chaque génération, mesurée sur les 100 mêmes parties.

| Génération | Lianes passées (moyenne) | Score médian | Parties finies |
|---|---|---|---|
| 0 | 20 | 26 | 0 % |
| 10 | 41 | 54 | 0 % |
| 35 | 43 | 54 | 0 % |
| 50 | 72 | 79 | 0 % |
| 80 | 137 | 158 | 37 % |
| 100 | 138 | 161 | 28 % |
| 120 | 188 | 238 | 82 % |
| 135 | 197 | 253 | 93 % |
| 150 | 182 | 266 | 77 % |

À remarquer :

- **Le hasard part de loin, mais pas de zéro.** Sur 240 IA au hasard, la meilleure passe déjà 20 lianes. C'est l'avantage de commencer à plusieurs.
- **Presque rien ne bouge entre 10 et 35**, puis la progression repart. Une évolution avance souvent par paliers.
- **La dernière marque plus, mais tombe plus** que celle de la génération 135. La note récompense les points : elle prend sans doute plus de risques pour en gagner.

### Son style

Passer une fleur sans s'y accrocher (« Vol libre ! ») double les points. L'IA ne le fait presque jamais : 1 % du temps. Elle préfère s'accrocher partout. **C'est peut-être là que tu peux la battre.**

## 8. Pourquoi cet algorithme ici ?

Les points viennent longtemps après le geste qui les a permis. Un mauvais lâcher se paie parfois deux lianes plus loin. Pour PPO et DQN, retrouver le geste responsable est difficile. L'algorithme génétique évite la question : il juge la partie entière.

Je n'ai pas entraîné PPO ni DQN sur LIANA. Je ne peux donc pas dire lequel serait le meilleur.

## 9. Les limites

- **C'est un grand gaspillage.** 217 440 parties jouées, et presque tout ce qu'elles contiennent est jeté : on ne garde qu'une note.
- **Il supporte mal les gros réseaux.** Avec des millions de gènes, changer des nombres au hasard n'aboutit presque jamais.
- **Elle n'est pas parfaite.** Elle tombe dans 1 partie sur 5. C'est la plus fragile des IA de l'arène.
- **Un seul entraînement complet** a été fait, avec une seule graine.

## Les formules, pour aller plus loin

Une IA est un vecteur de 205 gènes, $g = (g_1, \dots, g_{205})$.

**1. Jouer.** Avec $x$ les 15 observations, $W_1, b_1, W_2, b_2$ les gènes rangés en tableaux :

$$\text{tenir si}\quad W_2 \tanh(W_1 x + b_1) + b_2 > 0$$

**2. Choisir un parent.** On tire deux rangs au hasard parmi les 48 premiers et on garde le meilleur. La probabilité que le parent soit au rang $k$ (0 pour le premier) est donc :

$$P(k) = \frac{2(48 - k) - 1}{48^2}$$

Le premier a environ 4 % de chances à chaque tirage, le dernier 0,04 %.

**3. Croiser.** Chaque gène vient de l'un ou l'autre parent, à pile ou face :

$$e_i = \begin{cases} m_i & \text{avec probabilité } 1/2 \\ p_i & \text{sinon}\end{cases}$$

**4. Muter.** Avec une probabilité de 1/4, on ajoute un nombre tiré d'une courbe en cloche :

$$e_i \leftarrow e_i + \mathcal{N}(0, \sigma^2) \qquad \sigma = 0{,}5\,\Big(1 - \frac{\text{génération}}{150}\Big) + 0{,}04$$

Nulle part on ne calcule de gradient. L'algorithme n'a besoin que de la note finale : il marche même si le jeu est une boîte noire, ou si le réseau n'est pas dérivable. En échange, il gaspille beaucoup de parties.

Tout est dans les fonctions `decide` et `breed` de `ai/liana/train.py`.

## 10. Les fichiers

| Fichier | Rôle |
|---|---|
| `ai/liana/sim.py` | les règles du jeu en Python |
| `ai/liana/env.py` | ce que l'IA voit et peut faire |
| `ai/liana/train.py` | l'algorithme génétique complet |
| `ai/liana/record.py` | mesure du record affiché dans le jeu |
| `ai/liana/test_parity.py` | vérifie que Python et TypeScript sont identiques |
| `ai/liana/test_env.py` | vérifie l'équité, le réseau et l'évolution |
| `ai/liana/models/` | la championne de chaque étape et la courbe |

## 11. Essayer toi-même

Refaire l'évolution (**remplace les modèles actuels** : copie d'abord `ai/liana/models`) :

```powershell
& "$HOME\.venvs\orbita\Scripts\python.exe" ai/liana/train.py
```

Trois expériences, une par une, en haut de `train.py` :

1. **Sans mutation :** `MUTATION = 0`. Les enfants ne font que mélanger leurs parents. Jusqu'où vont-ils ?
2. **Sans élite :** `ELITE = 0`. La meilleure IA peut disparaître : la courbe devient-elle plus agitée ?
3. **Une seule partie par note :** `GAMES = 1`. La chance décide davantage : qui se reproduit vraiment ?
