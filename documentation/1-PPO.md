# Comment l'IA d'ORBITA a appris à jouer (PPO)

Ce guide part de zéro. Les chiffres viennent du code et du modèle réellement entraîné.

Les autres guides : [PRISMA et DQN](2-DQN.md), [LIANA et l'algorithme génétique](3-GENETIQUE.md), [ABYSSA et AlphaZero](4-ALPHAZERO.md), [DERIVA et SAC](5-SAC.md), [KORONA et le self-play](6-SELF-PLAY.md). Pour les comparer : [les six algorithmes](COMPARAISON.md).

## 1. L'essentiel

Personne n'a expliqué à l'IA comment jouer. Elle a essayé au hasard, reçu des points quand elle jouait bien et une punition quand elle mourait, puis ajusté son comportement. C'est l'**apprentissage par renforcement**.

| | |
|---|---|
| Algorithme | PPO |
| Modèle | un petit réseau de neurones, 10 563 paramètres |
| Entraînement | 1 million de décisions, soit 18 h 30 de jeu simulé |
| Temps réel | moins de 4 minutes, sur processeur, sans carte graphique |
| Résultat | 632 points au maximum, 487 en médiane, aucune mort sur 1 000 parties |

## 2. La boucle d'apprentissage

```
        observation (15 nombres)
   ┌────────────────────────────────┐
   │                                ▼
  JEU                        RÉSEAU DE NEURONES
   ▲                                │
   └────────────────────────────────┘
        action (sauter ou non)

  Après chaque action, le jeu renvoie aussi une récompense.
```

Le vocabulaire à connaître :

| Mot | Dans ORBITA |
|---|---|
| **Agent** | l'IA qui joue |
| **Environnement** | le jeu, sans image ni son |
| **Observation** | ce que l'IA voit : 15 nombres |
| **Action** | 0 = ne rien faire, 1 = sauter |
| **Récompense** | un nombre qui dit si c'était bien ou mal |
| **Épisode** | une partie complète |
| **Politique** (*policy*) | la stratégie : quelle action choisir selon l'observation |

Le jeu existe en double : en TypeScript pour le navigateur, en Python pour l'entraînement. Un test vérifie que les deux donnent exactement les mêmes nombres. Sans cela, l'IA apprendrait un autre jeu que le tien.

## 3. Ce que l'IA voit : 15 nombres

Elle ne voit pas l'image. Elle reçoit 15 nombres, tous ramenés entre -1 et 1, car un réseau apprend mieux avec des valeurs de même taille.

| N° | Contenu | Valeurs |
|---|---|---|
| 1 | Orbite visée | -1 intérieure, 1 extérieure |
| 2 | Position réelle (utile en plein saut) | de -1 à 1 |
| 3 | Vitesse de la comète | -1 au départ, 1 au maximum |
| 4 à 6 | Prochain obstacle : distance, orbite, type | distance 1 = trop loin pour être vu |
| 7 à 9 | Deuxième obstacle | pareil |
| 10 à 12 | Troisième obstacle | pareil |
| 13 et 14 | Prochaine poussière d'étoile : distance, orbite | pareil |
| 15 | Poussières attrapées à la suite (combo) | -1 = aucune, 1 = huit |

**Exemple réel**, au début d'une partie :

- orbite visée = 1 (extérieure) ;
- prochain obstacle : distance 0,52, orbite 1 (la même !), type -1 (astéroïde) ;
- réponse du réseau : **sauter, à 99,99 %**.

## 4. Les règles pour rester juste

Un ordinateur pourrait réagir instantanément. On lui impose donc des limites (dans `ai/orbita/env.py`) :

| Paramètre | Valeur | Effet |
|---|---|---|
| `REACTION` | 6 pas | son saut part 100 ms après sa décision |
| `ACT_EVERY` | 4 pas | elle décide 15 fois par seconde |
| `LANDING` | 8 pas | elle doit atterrir avant de sauter de nouveau |
| `SIGHT` | 1,2 radian | elle voit environ 0,8 s devant elle, moins loin que toi |
| `MAX_PASSED` | 300 | la partie s'arrête à 300 obstacles |

Un pas vaut 1/60 de seconde.

## 5. La récompense

C'est la partie la plus importante : **l'IA fait ce qu'on récompense, pas ce qu'on espère.**

| Événement | Récompense |
|---|---|
| Points gagnés | + points ÷ 2 |
| Rester en vie | + 0,01 par décision |
| Mourir | - 1 |

**La leçon du projet :** au début, la récompense était « +1 par obstacle passé ». L'IA est devenue immortelle, mais elle marquait peu, car rien ne la poussait à attraper la poussière d'étoile. En récompensant les points, elle est passée de 36 à 82 points environ sur les 30 premiers obstacles.

## 6. Le modèle : deux petits réseaux

```
                 ┌─► 64 neurones ─► 64 neurones ─► 2 sorties : attendre / sauter
15 nombres ──────┤          (l'ACTEUR : il joue)
                 │
                 └─► 64 neurones ─► 64 neurones ─► 1 sortie : « cette situation vaut X »
                            (le CRITIQUE : il juge)
```

- **L'acteur** choisit l'action. Ses deux sorties deviennent deux probabilités.
- **Le critique** estime les récompenses à venir. Il sert seulement pendant l'entraînement, comme un coach.

### Ce qu'est un paramètre

Un neurone fait un calcul simple :

```
sortie = tanh(poids1 × entrée1 + poids2 × entrée2 + ... + biais)
```

Les **poids** et les **biais** sont les paramètres. Ils commencent au hasard, et apprendre consiste à les ajuster. La fonction `tanh` ramène le résultat entre -1 et 1. Sans elle, empiler des couches ne servirait à rien.

### Compter les paramètres

| Couche | Calcul | Acteur | Critique |
|---|---|---|---|
| Entrée → 64 | 15 × 64 + 64 | 1 024 | 1 024 |
| 64 → 64 | 64 × 64 + 64 | 4 160 | 4 160 |
| 64 → sortie | 64 × 2 + 2, ou 64 × 1 + 1 | 130 | 65 |
| **Total** | | **5 314** | **5 249** |

Soit **10 563** au total. Les grands modèles de langage en ont des milliards : ici, le problème est simple, donc un petit réseau suffit.

## 7. PPO : comment il apprend

PPO signifie *Proximal Policy Optimization*. Il répète ce cycle environ 244 fois :

1. **Jouer.** 16 parties en parallèle, 256 décisions chacune : 4 096 décisions récoltées.
2. **Juger.** Pour chaque action, on compare le résultat à ce que le critique attendait. Cette différence s'appelle l'**avantage**. Positif : c'était mieux que prévu.
3. **Corriger.** On rend les bonnes actions plus probables et les mauvaises moins probables.
4. **Jeter les données et recommencer** avec la stratégie améliorée.

Le point fort de PPO est sa **prudence** : il limite l'ampleur de chaque changement. Une seule mauvaise série de parties risque donc moins de détruire ce qui a été appris.

Pendant l'entraînement, l'IA **tire au sort** selon ses probabilités, ce qui lui fait essayer des choses nouvelles. Pendant l'évaluation, elle prend toujours l'action **la plus probable**.

## 8. Les réglages (hyperparamètres)

Les paramètres sont appris par l'IA. Les **hyperparamètres** sont choisis par nous avant l'entraînement.

| Réglage | Valeur | Rôle |
|---|---|---|
| `n_envs` | 16 | parties jouées en parallèle |
| `n_steps` | 256 | décisions par partie avant chaque correction |
| `batch_size` | 256 | exemples regardés à la fois : 4 096 ÷ 256 = 16 paquets |
| `n_epochs` | 10 * | nombre de relectures des mêmes données |
| `learning_rate` | 0,0003 → 0 | taille des corrections, de plus en plus petites |
| `gamma` | 0,98 | importance du futur |
| `gae_lambda` | 0,95 * | façon de calculer l'avantage, entre stable et précis |
| `clip_range` | 0,2 * | limite de prudence de PPO |
| `ent_coef` | 0 * | bonus d'exploration, désactivé ici |
| `vf_coef` | 0,5 * | poids du critique dans la correction |
| `max_grad_norm` | 0,5 * | plafond sur la taille d'une correction |
| `seed` | 2 | graine du hasard, pour refaire le même entraînement |

\* Valeur par défaut de Stable-Baselines3.

**Comprendre `gamma` :** une récompense reçue dans *n* décisions est multipliée par 0,98ⁿ. Dans 50 décisions, soit 3,3 secondes, elle ne compte plus que pour 36 %. L'IA prévoit donc surtout les prochaines secondes, ce qui suffit dans ce jeu.

**Comprendre `learning_rate` :** trop grand, l'IA saute d'une stratégie à l'autre. Trop petit, elle n'apprend presque rien. On commence donc plus fort et on finit en douceur.

## 9. Les résultats

Chaque ligne est mesurée sur les 200 mêmes parties, différentes de celles de l'entraînement.

| Décisions | Temps de jeu vécu | Obstacles passés (moyenne) | Score médian |
|---|---|---|---|
| 0 | 0 | 0 | 0 |
| 50 000 | 56 min | 5 | 6 |
| 75 000 | 1 h 23 | 2 | 2 |
| 100 000 | 1 h 51 | 12 | 24 |
| 120 000 | 2 h 13 | 25 | 47 |
| 150 000 | 2 h 47 | 51 | 85 |
| 200 000 | 3 h 42 | 122 | 181 |
| 350 000 | 6 h 29 | 300 (maximum) | 445 |
| 1 000 000 | 18 h 31 | 300 (maximum) | 489 |

Trois choses à remarquer :

- **Le début est lent.** Elle progresse peu, puis tout s'accélère après 100 000 décisions.
- **Elle recule parfois**, comme à 75 000. C'est courant en apprentissage par renforcement.
- **Après 350 000, elle ne meurt plus**, mais elle apprend encore à marquer davantage.

### Comparaison avec DQN

DQN est un autre algorithme : il apprend la valeur de chaque action et garde ses anciennes parties en mémoire pour les revoir.

| | PPO | DQN |
|---|---|---|
| Meilleur score médian | 489 | 29 |
| Score médian final | 489 | 15 |

PPO gagne nettement **ici**. DQN a été peu réglé, donc cela ne prouve pas qu'il est moins bon en général. D'ailleurs, dans PRISMA, c'est DQN qui joue, et il finit toutes ses parties.

## 10. Les problèmes rencontrés

Ce sont eux qui apprennent le plus.

| Problème | Cause | Solution |
|---|---|---|
| Bloquée vers 54 obstacles | on lui montrait d'abord l'obstacle déjà en train d'être croisé | montrer seulement ceux qu'elle peut encore éviter |
| Apprentissage lent | une vue trop large rendait les petits écarts de distance presque invisibles | réduire la vue à la zone proche |
| Parfaite, puis nulle | elle hésitait à chaque occasion ; en prenant l'action la plus probable, elle ne sautait jamais | retirer le bonus d'exploration, évaluer chaque étape |
| Immortelle mais peu de points | on récompensait la survie | récompenser les points |

Sur la première ligne, rallonger l'entraînement n'aurait rien changé. **Quand une IA bloque, il faut d'abord vérifier ce qu'elle voit et ce qu'on récompense.**

## 11. Les limites

- **La chance compte.** Avec les réglages finaux, une seule graine sur trois a réussi. Les deux autres se sont coincées dans une tactique facile : sauter en rythme sans regarder.
- **Elle ne connaît que ce jeu.** Si une règle change, il faut la réentraîner.
- **Elle n'est pas parfaite.** Elle ne meurt pas dans mes mesures, mais rien ne prouve que 632 soit le score maximum possible.

## Les formules, pour aller plus loin

Les calculs sont faits par Stable-Baselines3. Les voici, avec les réglages de ce projet.

**1. L'avantage.** D'abord l'erreur du critique à chaque décision : ce qui est arrivé, moins ce qu'il attendait.

$$\delta_t = r_t + \gamma V(s_{t+1}) - V(s_t)$$

Puis on additionne les erreurs suivantes, de moins en moins fort. C'est la méthode GAE, avec $\gamma = 0{,}98$ et $\lambda = 0{,}95$ :

$$A_t = \delta_t + (\gamma\lambda)\,\delta_{t+1} + (\gamma\lambda)^2\,\delta_{t+2} + \dots$$

Avec $\lambda = 0$, on ne regarde que l'instant suivant : stable, mais myope. Avec $\lambda = 1$, on regarde toute la suite : juste, mais très bruité.

**2. Le rapport.** À quel point la nouvelle politique choisit-elle plus souvent cette action que l'ancienne ?

$$\rho_t = \frac{\pi_{\text{nouvelle}}(a_t \mid s_t)}{\pi_{\text{ancienne}}(a_t \mid s_t)}$$

**3. L'objectif de PPO.** C'est la ligne qui a rendu l'algorithme célèbre, avec $\varepsilon = 0{,}2$ :

$$L = \text{moyenne}\Big[\min\big(\rho_t A_t,\ \text{clip}(\rho_t,\,1-\varepsilon,\,1+\varepsilon)\,A_t\big)\Big]$$

Une bonne action ($A_t > 0$) pousse $\rho_t$ vers le haut. Mais au-delà de 1,2, le gain n'augmente plus : il n'y a plus de raison de pousser. Le `min` garde toujours la version la plus pessimiste.

**4. La perte totale.** On ajoute l'erreur du critique, qui doit prédire les vraies récompenses $R_t$ :

$$\text{perte} = -L + 0{,}5 \cdot \text{moyenne}\big[(V(s_t) - R_t)^2\big]$$

Un troisième terme, le bonus d'entropie, existe dans PPO. Ici son coefficient vaut 0. La même formule est écrite à la main, ligne par ligne, dans `ai/korona/train.py`.

## 12. Les fichiers

| Fichier | Rôle |
|---|---|
| `ai/orbita/sim.py` | les règles du jeu en Python |
| `ai/orbita/env.py` | observation, action et récompense |
| `ai/orbita/train.py` | l'entraînement et ses réglages |
| `ai/orbita/record.py` | mesure du record affiché dans le jeu |
| `ai/orbita/test_parity.py` | vérifie que Python et TypeScript sont identiques |
| `ai/orbita/test_env.py` | vérifie les règles d'équité |
| `ai/orbita/models/` | les modèles sauvegardés et les courbes |
| `archive/orbita-fantome/` | faisait jouer l'IA dans le navigateur ; le jeu ne s'en sert plus |

## 13. Essayer toi-même

Refaire l'entraînement (environ 4 minutes, **remplace les modèles PPO actuels** : copie d'abord `ai/orbita/models`) :

```powershell
& "$HOME\.venvs\orbita\Scripts\python.exe" ai/orbita/train.py
```

Mesurer le record :

```powershell
& "$HOME\.venvs\orbita\Scripts\python.exe" ai/orbita/record.py
```

Trois expériences pour comprendre, à faire une par une :

1. **Changer la graine :** `seed=0` au lieu de `seed=2` dans `main`. Tu verras un entraînement qui se coince.
2. **Changer la récompense :** mets `-10` au lieu de `-1` pour la mort. Devient-elle plus prudente ?
3. **Changer le futur :** mets `gamma=0.5`. Elle ne prévoit presque plus rien : que se passe-t-il ?
