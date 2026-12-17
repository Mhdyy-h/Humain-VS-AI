# Comment l'IA de DERIVA a appris à conduire (SAC)

Les chiffres viennent du code et du modèle réellement entraîné. Si tu n'as jamais lu de guide, commence par [celui d'ORBITA](1-PPO.md) : il explique les mots de base.

## 1. L'essentiel

Les autres IA choisissent dans une liste : sauter ou non, gauche ou droite, une colonne sur cinq. Conduire, c'est différent : il faut **doser**. Tourner de combien ? Accélérer de combien ?

SAC (*Soft Actor-Critic*) est fait pour ça. Il est aussi utilisé en robotique.

| | |
|---|---|
| Algorithme | SAC, écrit à la main avec PyTorch |
| Modèle | un pilote de 82 180 paramètres, et deux juges pour l'entraîner |
| Entraînement | 24,6 millions de décisions, soit 455 heures de conduite |
| Temps réel | 15 minutes sur la RTX 3050 Ti |
| Résultat | 2 614 points au maximum, 2 361 en médiane, sur 1 000 routes jamais vues |

## 2. Pourquoi DQN ne marcherait pas ici

DQN donne une note à chaque geste, puis prend la meilleure. Avec 3 gestes, c'est facile. Mais entre « volant à 36 % » et « volant à 37 % », il y a une infinité de gestes : impossible de tous les noter.

SAC tourne le problème autrement. Son réseau répond directement par deux nombres entre -1 et 1 :

| Nombre | -1 | 0 | 1 |
|---|---|---|---|
| **Volant** | à fond à gauche | droit | à fond à droite |
| **Pédale** | freiner à fond | rien | accélérer à fond |

**Exemple réel** : à 136 km/h, à l'entrée d'un virage, l'IA répond « volant 0,91, pédale 0,93 ». Une décision plus tard, « volant 0,36, pédale 0,95 ».

## 3. Le pilote et les deux juges

```
 ce que voit la voiture ──► PILOTE ──► volant, pédale
            │                              │
            └──────────┬───────────────────┘
                       ▼
               JUGE 1     JUGE 2
                  └──── le plus sévère a raison ────► « ce geste vaut tant »
```

- Le **pilote** (*acteur*) conduit.
- Les **juges** (*critiques*) apprennent à prédire les points que rapportera un geste. C'est la même idée que les notes de DQN.
- Le pilote se corrige pour plaire aux juges : « si je tournais un peu plus, est-ce que la note monterait ? »

**Pourquoi deux juges ?** Un juge seul se trompe parfois en étant trop optimiste, et le pilote se précipite sur ses erreurs. Avec deux juges, on croit toujours le plus sévère. Les erreurs trop belles disparaissent.

## 4. Le « S » de SAC : rester souple

*Soft* vient de là. Le pilote ne reçoit pas seulement des points : il reçoit aussi un petit bonus quand ses gestes restent **variés** (c'est l'*entropie*).

```
objectif = points + alpha × variété
```

- Au début, il essaie beaucoup de choses, et découvre le dérapage sans qu'on le lui montre.
- `alpha` est le prix de la variété. **SAC le règle tout seul** : il est passé de 0,10 à 0,01.

Dans DQN, on ajoutait du hasard à la main. Ici, l'envie d'explorer fait partie de l'objectif.

## 5. Ce que voit le pilote

59 nombres, tous mesurés **depuis la voiture** :

| Nombre | Contenu |
|---|---|
| 15 | vitesse vers l'avant et de travers, volant, distance aux deux murs, angle avec la route, dérapage en cours, série, turbo, flaque, contact |
| 16 | 8 points de la route devant, jusqu'à 56 mètres |
| 24 | les flaques des 48 prochains mètres |
| 4 | ses deux dernières décisions |

Tout voir depuis la voiture est important : un virage à droite reste un virage à droite, que la route aille vers le haut ou sur le côté de l'écran. Elle n'apprend donc chaque virage qu'une fois.

### Les règles pour rester juste

- 15 décisions par seconde, et 100 ms entre ce qu'elle voit et l'effet de son geste.
- Son volant tourne à la même vitesse maximale que le tien.
- Elle ne voit pas plus loin que 56 mètres.

### Et pour toi, sur téléphone

Conduire au doigt sur un petit écran est bien plus dur qu'au clavier. Sur un écran tactile, la voiture t'aide donc un peu : elle suit en partie la route, et elle freine seule avant les virages. La caméra tourne aussi avec la route. Sur ordinateur, rien de tout cela. L'IA, elle, n'a aucune aide.

## 6. La carte graphique

Une carte graphique n'est pas plus rapide pour **une** voiture. Elle l'est pour des milliers : elle fait le même calcul partout en même temps.

| Voitures simulées ensemble | Temps pour une décision de toutes |
|---|---|
| 1 024 | 18 ms |
| 8 192 | 16 ms |

Huit fois plus de voitures, pour le même temps. J'ai donc écrit le jeu Python pour conduire **4 096 voitures à la fois**, sur 8 192 routes différentes.

## 7. Les réglages

| Réglage | Valeur | Rôle |
|---|---|---|
| `CARS` | 4 096 | voitures simulées ensemble |
| `MEMORY` | 500 par voiture | 2 millions de souvenirs, relus au hasard comme dans DQN |
| `BATCH` | 2 048 | souvenirs étudiés à chaque correction |
| `UPDATES` | 8 | corrections après chaque décision |
| `GAMMA` | 0,985 | un point dans 3 secondes vaut moitié moins qu'un point tout de suite |
| `TAU` | 0,005 | les juges de référence changent très lentement, pour rester stables |
| `LR` | 0,0003 | taille des corrections |

## 8. Les résultats

Score médian sur les 200 mêmes routes.

| Décisions | Temps | Score | Points de style | Temps passé en dérapage |
|---|---|---|---|---|
| 0 | 0 min 00 | 83 | 0 | 0 % |
| 409 600 | 0 min 26 | 13 | 0 | 0 % |
| 2 048 000 | 1 min 45 | 392 | 5 | 5 % |
| 4 096 000 | 3 min 19 | 1 161 | 52 | 14 % |
| 6 144 000 | 4 min 46 | 1 813 | 550 | 38 % |
| 8 192 000 | 6 min 12 | 2 055 | 798 | 51 % |
| 12 288 000 | 9 min 09 | 2 182 | 913 | 55 % |
| 16 384 000 | 11 min 28 | 2 301 | 1 029 | 58 % |
| 24 576 000 | 15 min 07 | 2 364 | 1 100 | 60 % |

À remarquer :

- **Elle commence par freiner.** Au bout de 100 étapes, elle reste presque arrêtée : 13 points. Ne pas bouger, c'est ne pas se tromper. Puis elle découvre qu'avancer rapporte.
- **Elle apprend d'abord à rouler, ensuite à déraper.** Le style n'arrive qu'après 4 millions de décisions, quand elle tient déjà la route.
- Pour comparer : mon robot prudent fait 872 points, mon robot nerveux 1 778.

### Son style, et son point faible

Mesuré sur 1 000 routes :

- elle passe 60 % du temps en dérapage, et 84 % du temps presque pied au plancher ;
- elle ne freine **presque jamais** (moins de 1 % du temps) ;
- elle cogne un mur **12 fois** par partie.

Chaque choc lui fait perdre sa série. Elle ne profite donc presque jamais des séries x2 et x3 (0,6 % du temps) : elle préfère la vitesse brute.

**C'est là que tu peux la battre :** 4 dérapages propres de suite doublent tes points, 10 les triplent.

## 9. Ce qui n'a pas marché du premier coup

1. **Trop de goût pour le hasard.** Avec un `alpha` de départ à 1, la variété rapportait plus que la conduite : après un million de décisions, elle n'avait fait que 111 mètres. Partir de 0,1 a tout débloqué.
2. **J'ai voulu la rendre plus propre.** J'ai refait un entraînement qui voit plus loin (`GAMMA` 0,995), pour qu'elle protège ses séries. Résultat : 2 281 points au lieu de 2 364, et toujours autant de chocs. J'ai gardé le premier.

## 10. Les limites

- **Deux entraînements complets** ont été faits, avec des réglages différents et la même graine. Les deux ont appris à déraper.
- **Elle n'a pas trouvé la meilleure tactique possible** : les séries restent presque inutilisées.

## Les formules, pour aller plus loin

**1. Le geste.** Pour chaque commande, le pilote donne un centre $\mu$ et une largeur $\sigma$. On tire au sort autour du centre, puis on ramène entre -1 et 1 :

$$a = \tanh(\mu + \sigma\,\xi) \qquad \xi \sim \mathcal{N}(0, 1)$$

Écrire le hasard à part, dans $\xi$, permet de calculer le gradient à travers le tirage. C'est l'astuce de *reparamétrisation*. En partie, on prend simplement $a = \tanh(\mu)$.

**2. Ce que les juges apprennent.** C'est la cible de DQN, avec deux changements : le plus sévère des deux juges, et un bonus de variété.

$$y = r + \gamma\Big(\min_{i=1,2} Q_i^{\text{réf}}(s', a') - \alpha \log \pi(a' \mid s')\Big)$$

$$\text{perte des juges} = (Q_1(s,a) - y)^2 + (Q_2(s,a) - y)^2$$

**3. Ce que le pilote apprend.** Trouver les gestes que les juges notent bien, sans devenir trop prévisible :

$$\text{perte du pilote} = \alpha \log \pi(a \mid s) - \min_i Q_i(s, a)$$

**4. Le prix de la variété.** $\alpha$ monte si le pilote devient trop prévisible, et descend sinon. La variété visée, $\bar{H}$, vaut -2, soit l'opposé du nombre de commandes :

$$\text{perte de } \alpha = -\log\alpha \cdot \big(\log \pi(a \mid s) + \bar{H}\big)$$

**5. Les juges de référence.** Au lieu d'une copie figée comme dans DQN, une copie qui suit tout doucement :

$$\theta^{\text{réf}} \leftarrow 0{,}995\,\theta^{\text{réf}} + 0{,}005\,\theta$$

Les cinq étapes sont dans la boucle `for _ in range(UPDATES)` de `ai/deriva/train.py`, dans cet ordre.

## 11. Les fichiers

| Fichier | Rôle |
|---|---|
| `ai/deriva/sim.py` | la voiture et la route, pour des milliers de parties à la fois |
| `ai/deriva/env.py` | ce que l'IA voit et peut faire |
| `ai/deriva/train.py` | SAC complet |
| `ai/deriva/record.py` | mesure du record affiché dans le jeu |
| `ai/deriva/test_parity.py` | vérifie que Python et TypeScript sont identiques |
| `ai/deriva/test_env.py` | vérifie l'équité et les observations |
| `ai/deriva/models/` | le pilote de chaque étape et la courbe |

## 12. Essayer toi-même

Refaire un entraînement court dans un autre dossier (environ 5 minutes) :

```powershell
& "$HOME\.venvs\arene-gpu\Scripts\python.exe" ai/deriva/train.py ai/deriva/essai 2000
```

Trois expériences, une par une, dans `train.py` :

1. **Un seul juge :** remplace les deux `torch.min(*…)` par `(…)[0]`. Le pilote devient-il trop confiant ?
2. **Sans variété :** mets `alpha = 0` juste après son calcul. Découvre-t-il encore le dérapage ?
3. **Une IA pressée :** `GAMMA = 0.9`. Sait-elle encore préparer un virage ?
