# Comment l'IA de PRISMA a appris à jouer (DQN)

Les chiffres viennent du code et du modèle réellement entraîné. Si tu n'as jamais lu de guide, commence par [celui d'ORBITA](1-PPO.md) : il explique les mots de base (agent, observation, récompense, neurone).

## 1. L'essentiel

Dans ORBITA, PPO apprend directement **quoi faire**. DQN prend un autre chemin : il apprend **combien vaut chaque geste**. Pour jouer, il suffit ensuite de prendre le geste qui a la meilleure note.

| | |
|---|---|
| Algorithme | DQN (*Deep Q-Network*) |
| Modèle | un réseau de neurones de 19 331 paramètres |
| Entraînement | 300 000 décisions, soit 5 h 33 de jeu simulé |
| Temps réel | 23 minutes sur processeur, partagé avec d'autres calculs |
| Résultat | 1 643 points au maximum, 1 553 en médiane, aucune fissure sur 1 000 parties |

## 2. L'idée : une note pour chaque geste

Cette note s'appelle **Q**. `Q(situation, geste)` répond à la question : « si je fais ce geste maintenant, puis que je joue bien, combien de récompenses vais-je recevoir ? »

**Exemple réel**, pendant une partie. Un rayon arrive dans 16 pas (0,27 s), et il faut tourner à gauche pour le recevoir :

| Geste | Note Q |
|---|---|
| attendre | 1,00 |
| **tourner à gauche** | **1,10** |
| tourner à droite | -0,10 |

L'IA tourne à gauche. On peut lire ce qu'elle « pense » :

- tourner à droite serait une catastrophe, car elle n'aurait plus le temps de revenir ;
- attendre reste presque aussi bien, car il lui reste une chance juste après.

C'est le grand avantage de DQN : **on voit ses raisons en chiffres.**

Quand le rayon est encore loin, les trois notes sont presque égales (0,78, 0,78 et 0,77). C'est logique : rien ne presse.

## 3. Comment apprendre ces notes

Au début, les notes sont fausses, car le réseau part du hasard. On les corrige avec une règle simple, l'**équation de Bellman** :

```
note correcte = récompense reçue + gamma × meilleure note de la situation suivante
```

Autrement dit : « ce geste vaut ce qu'il vient de rapporter, plus ce que la suite promet ».

À chaque correction, on rapproche un peu la note du réseau de cette note correcte. Le bon résultat se propage ainsi en arrière : d'abord les gestes juste avant le rayon, puis ceux d'avant, et ainsi de suite.

## 4. Les trois astuces de DQN

Appliquée telle quelle, cette règle est instable. DQN ajoute trois idées.

### La mémoire (*replay buffer*)

Chaque décision est rangée dans une mémoire de 200 000 places. Pour apprendre, on y tire au hasard 256 souvenirs.

- Un souvenir sert plusieurs fois, alors que PPO jette ses données après usage.
- Les souvenirs mélangés évitent d'apprendre seulement la dernière minute de jeu.

### Le réseau cible (*target network*)

La note correcte dépend… du réseau qu'on est en train de corriger. C'est comme courir après sa propre ombre. On garde donc une **copie figée** du réseau pour calculer la cible, mise à jour toutes les 2 000 décisions.

### L'exploration (*epsilon*)

Si l'IA prenait toujours la meilleure note, elle n'essaierait jamais rien d'autre. Elle joue donc parfois au hasard :

- au début, 100 % de gestes au hasard ;
- à 120 000 décisions, plus que 2 % ;
- dans le jeu et pendant les mesures, 0 %.

## 5. Ce que l'IA voit : 18 nombres

| N° | Contenu |
|---|---|
| 1 | Rotation en cours |
| 2 à 5 | Prochain rayon : distance, déjà la bonne face ?, faut-il aller à gauche ?, à droite ? |
| 6 à 9 | Deuxième rayon |
| 10 à 13 | Troisième rayon |
| 14 | Fissures |
| 15 | Combo |
| 16 | Temps depuis la dernière rotation |
| 17 | Sort du rayon trop proche pour changer quoi que ce soit : reçu ou raté |
| 18 | A-t-elle le droit de bouger maintenant ? |

Elle ne reçoit pas les couleurs, mais « gauche, droite ou rien ». Le calcul est donc déjà fait pour elle. **C'est une aide que toi, tu n'as pas** : tu dois d'abord reconnaître la couleur.

## 6. Les règles pour rester juste

| Paramètre | Valeur | Effet |
|---|---|---|
| `REACTION` | 6 pas | son geste part 100 ms après sa décision |
| `ACT_EVERY` | 4 pas | elle décide 15 fois par seconde |
| `TAP` | 8 pas | pas plus de 7 rotations par seconde |
| `SIGHT` | 60 pas | elle voit 1 seconde d'avance, moins que toi |
| `MAX_PASSED` | 300 | la partie s'arrête à 300 rayons, comme pour toi |

Les caméléons montrent leur vraie couleur 60 pas avant l'arrivée : exactement quand l'IA commence à les voir.

## 7. La récompense

| Événement | Récompense |
|---|---|
| Points gagnés | + points ÷ 3 |
| Fissure | - 1 |

## 8. Le modèle

```
18 nombres ─► 128 neurones ─► 128 neurones ─► 3 notes : attendre / gauche / droite
```

| Couche | Calcul | Paramètres |
|---|---|---|
| Entrée → 128 | 18 × 128 + 128 | 2 432 |
| 128 → 128 | 128 × 128 + 128 | 16 512 |
| 128 → 3 notes | 128 × 3 + 3 | 387 |
| **Total** | | **19 331** |

Ici, la sortie est une **note**, pas une probabilité. Et il n'y a pas de critique séparé : le réseau entier est un critique.

## 9. Les réglages

| Réglage | Valeur | Rôle |
|---|---|---|
| `n_envs` | 8 | parties jouées en parallèle |
| `buffer_size` | 200 000 | taille de la mémoire |
| `learning_starts` | 5 000 | décisions récoltées avant la première correction |
| `batch_size` | 256 | souvenirs tirés à chaque correction |
| `train_freq`, `gradient_steps` | 4, 8 | 8 corrections toutes les 32 décisions |
| `target_update_interval` | 2 000 | rythme de mise à jour de la copie figée |
| `learning_rate` | 0,0002 → 0,00001 | taille des corrections |
| `gamma` | 0,95 | importance du futur |
| `exploration_fraction` | 0,4 | part de l'entraînement où le hasard diminue |
| `exploration_final_eps` | 0,02 | hasard restant ensuite |
| `seed` | 0 | graine du hasard |

**`gamma` = 0,95 :** une récompense qui arrive dans 1 seconde compte pour 46 %, dans 2 secondes pour 21 %. L'IA pense donc surtout au prochain rayon, et un peu au suivant.

## 10. Les résultats

Mesurés sur les 100 mêmes parties, différentes de celles de l'entraînement.

| Décisions | Rayons reçus ou ratés (moyenne) | Score médian | Parties finies |
|---|---|---|---|
| 0 | 4 | 2 | 0 % |
| 10 000 | 20 | 22 | 0 % |
| 20 000 | 52 | 91 | 0 % |
| 50 000 | 37 | 85 | 0 % |
| 75 000 | 300 (maximum) | 1 080 | 100 % |
| 100 000 | 300 | 1 167 | 100 % |
| 200 000 | 300 | 1 214 | 100 % |
| 300 000 | 300 | 1 551 | 100 % |

À remarquer :

- **Elle recule avant de réussir** : 52 rayons à 20 000 décisions, 37 à 50 000.
- **Le déclic est brutal** : entre 50 000 et 75 000, elle passe de 0 à 100 % de parties finies.
- **Le score baisse parfois**, puis remonte. DQN est connu pour osciller ainsi.

### L'astuce qu'elle a trouvée seule

Tourner au dernier moment double les points (« Pile ! »). Mais un rayon sur quatre arrive déjà sur la bonne face : sans rien faire, pas de bonus. On plafonne donc à 75 % de « Pile ! ».

L'IA en fait **78 %**. Son secret : parfois, elle se détourne **exprès** de la bonne face, puis y revient juste à temps. Personne ne le lui a montré. Tu peux le faire aussi.

## 11. Les problèmes rencontrés

| Problème | Cause | Solution |
|---|---|---|
| Bloquée entre 3 et 10 rayons, même après 100 000 décisions | un rayon trop proche disparaissait de sa vue, mais la récompense arrivait 0,15 s plus tard : une récompense « sans cause » | ajouter les nombres 17 et 18 |
| Encore lente avec les premiers réglages | corrections trop fortes, futur trop lointain | `learning_rate` 0,0005 → 0,0002 et `gamma` 0,97 → 0,95 |

Sur la première ligne, avec les mêmes réglages et la même graine, deux nombres de plus ont fait passer de 3 à 22 rayons à 10 000 décisions. Pour que Bellman marche, **l'observation doit contenir tout ce qui explique la prochaine récompense.** Ce principe porte un nom : la propriété de Markov.

Avant de relancer l'entraînement, j'ai vérifié qu'une règle toute simple, avec les mêmes yeux que l'IA, gagnait : 1 531 points. Le problème ne venait donc pas du jeu.

## 12. Les limites

- **Deux graines essayées, deux réussites.** C'est encourageant, mais deux essais restent peu.
- **DQN ne marche qu'avec une liste de gestes possibles.** Il lui faut une note par geste. Pour un volant ou un joystick, il faut un autre algorithme.
- **Elle ne connaît que PRISMA.**

## Les formules, pour aller plus loin

**1. La cible.** Pour un souvenir $(s, a, r, s')$, la note correcte est :

$$y = r + \gamma \max_{a'} Q_{\text{cible}}(s', a')$$

avec $\gamma = 0{,}95$. Si la partie s'est arrêtée là, il n'y a pas de suite : $y = r$. $Q_{\text{cible}}$ est la copie figée du réseau, renouvelée toutes les 2 000 décisions.

**2. L'erreur.** On compare avec la note actuelle, $e = Q(s, a) - y$, puis on applique la perte de Huber :

$$\text{perte}(e) = \begin{cases} \tfrac{1}{2}e^2 & \text{si } |e| < 1 \\ |e| - \tfrac{1}{2} & \text{sinon}\end{cases}$$

Pour les petites erreurs, c'est un carré, donc précis. Pour les grosses, c'est une droite : un souvenir bizarre ne peut pas tout casser.

**3. L'exploration.** À la décision $t$, l'IA joue au hasard avec la probabilité :

$$\varepsilon(t) = \max\Big(0{,}02,\ 1 - 0{,}98\,\frac{t}{120\,000}\Big)$$

**4. Un défaut connu.** Le $\max$ choisit toujours la note la plus haute, y compris quand elle est haute par erreur. DQN a donc tendance à être trop optimiste. Deux corrections existent : *Double DQN*, non utilisé ici, et les deux juges de [SAC](5-SAC.md).

## 13. Les fichiers

| Fichier | Rôle |
|---|---|
| `ai/prisma/sim.py` | les règles du jeu en Python |
| `ai/prisma/env.py` | observation, gestes et récompense |
| `ai/prisma/train.py` | l'entraînement et ses réglages |
| `ai/prisma/record.py` | mesure du record affiché dans le jeu |
| `ai/prisma/test_parity.py` | vérifie que Python et TypeScript sont identiques |
| `ai/prisma/test_env.py` | vérifie l'équité et l'observation |
| `ai/prisma/models/` | les modèles sauvegardés et la courbe |

## 14. Essayer toi-même

Refaire l'entraînement (**remplace les modèles actuels** : copie d'abord `ai/prisma/models`) :

```powershell
& "$HOME\.venvs\orbita\Scripts\python.exe" ai/prisma/train.py
```

Trois expériences, une par une, dans `train.py` :

1. **Presque pas de mémoire :** `buffer_size=1_000`. L'IA oublie vite : apprend-elle encore ?
2. **Presque pas d'exploration :** `exploration_fraction=0.01`. Trouve-t-elle quand même la bonne stratégie ?
3. **Vivre dans l'instant :** `gamma=0.5`. Garde-t-elle l'astuce du détour ?
