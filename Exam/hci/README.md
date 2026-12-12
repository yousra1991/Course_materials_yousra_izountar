# Examen IHM avec correction automatique

Prof. Izountar Yousra · L3 ISIL · Université d'Alger 1

Les étudiants passent l'examen sur leur téléphone ou un PC. Le serveur corrige chaque copie
à l'envoi. Après l'examen, vous publiez les corrections : chaque étudiant voit **sa vraie copie**,
question par question, avec ses réponses, la bonne réponse, les points et l'explication.

L'examen fait 20 points :

| Partie | Contenu | Points |
| --- | --- | --- |
| 1 | Inspection ergonomique (Bastien et Scapin) : 10 défauts sur 3 écrans. Pour chaque défaut, le critère élémentaire (0,5) et la bonne correction (0,5) | 10 |
| 2 | 5 affirmations vrai/faux. Si c'est faux : la partie fausse (a–d) et le mot juste | 5 |
| 3 | 5 questions à réponses multiples (une ou plusieurs bonnes réponses) | 5 |

Les parties 2 et 3 portent sur les maquettes, les types de tâches, les types de dialogue
et le Double Diamond (Discover, Define, Develop, Deliver).

## Ce qui est sur GitHub et ce qui ne l'est pas

Le dépôt est **public**. Il ne contient que des pages sans secret :

| Fichier | Rôle |
| --- | --- |
| `hci.html` | la page des étudiants |
| `hci-prof.html` | votre tableau de bord (clé enseignant) |
| `hci-copy.js` | l'affichage des copies corrigées |
| `hci-config.js` | l'adresse du serveur |

Vous avez reçu à part, **à ne jamais mettre sur GitHub** :

| Fichier | Rôle |
| --- | --- |
| `Code.gs` | le serveur (Apps Script) ; la clé enseignant est en haut |
| `exam_HCI_L3ISIL_A.json` | le sujet A avec le corrigé |
| `HCI_L3ISIL_Exam_A_subject.pdf` | le sujet papier |
| `HCI_L3ISIL_Exam_A_answer_sheet.pdf` | la feuille de réponses (1 page) |
| `HCI_L3ISIL_Exam_A_corrige.pdf` | le corrigé commenté |

Les questions et le corrigé restent dans la Google Sheet. La page étudiant reçoit les questions
sans les réponses. Rien n'est envoyé aux étudiants avant que vous publiiez les corrections.

Liens, une fois les pages sur la branche `main` (GitHub Pages) :

- Étudiants : `https://yousra1991.github.io/Course_materials_yousra_izountar/Exam/hci/hci.html`
- Vous : `https://yousra1991.github.io/Course_materials_yousra_izountar/Exam/hci/hci-prof.html`

## Mise en place (une fois, environ 10 minutes)

1. Créez une nouvelle Google Sheet, par exemple **Examen IHM L3 ISIL 2026-2027**.
2. **Extensions → Apps Script**. Effacez le code d'exemple, collez tout `Code.gs`, enregistrez.
   La clé enseignant est déjà en haut (`TEACHER_KEY`). Vous pouvez la changer.
3. Choisissez la fonction `setupSheets` dans la liste et cliquez sur **Exécuter**.
   Acceptez l'autorisation (Paramètres avancés → Accéder au projet).
   Les onglets **Settings, Students, Log, Banks** apparaissent.
4. **Déployer → Nouveau déploiement → Application Web**. Exécuter en tant que : **Moi**.
   Qui peut accéder : **Tout le monde**. Déployez et copiez le lien qui finit par `/exec`.
5. Collez ce lien dans `hci-config.js` : `window.HCI_API = 'https://script.google.com/.../exec';`
   puis commit et push. Si vous changez ce lien plus tard, changez aussi `?v=1` en `?v=2`
   dans les deux pages (ligne `hci-config.js?v=1`).
6. Ouvrez le tableau de bord et tapez votre clé. Onglet **Exam content** : choisissez
   `exam_HCI_L3ISIL_A.json`, cliquez **Load it on the server**, puis **Give this content to the students**.
7. Faites un essai avec deux téléphones : rejoindre, accepter, commencer, répondre, envoyer.
   Ensuite **New sitting…** efface l'essai (il est gardé dans un onglet d'archive).

Après une modification de `Code.gs` : **Gérer les déploiements → crayon → Version : Nouvelle version → Déployer**.
Le lien `/exec` ne change pas.

## Le jour de l'examen

1. Onglet **Settings** : vérifiez **Groups** (`G1,G2,G3`), **Minutes** (60),
   **Warnings before sending** (3 avertissements avant l'envoi automatique) et
   **Show the mark when the copy is sent** (`no` par défaut : l'étudiant ne voit pas sa note à l'envoi).
2. **1 · Open the waiting room**. Les étudiants ouvrent `hci.html`, tapent leur matricule,
   leur nom et choisissent leur groupe. Ils apparaissent dans l'onglet **Students**.
3. Acceptez-les un par un (**Accept**), ou par groupe avec **Accept all waiting**.
   Refusez un nom inconnu (**Refuse**).
4. **2 · Start the exam**. Chaque étudiant passe en plein écran et son temps commence.
5. Pendant l'examen :
   - **+ add / − remove** des minutes, ou **end at … set** une heure de fin : pour tout le monde,
     un groupe ou un seul étudiant (liste **for**, juste à droite).
   - Un retardataire accepté pendant l'examen commence tout de suite avec la durée complète.
     Pour qu'il finisse avec les autres, choisissez-le dans la liste **for** et fixez l'heure de fin.
   - **Live log** montre chaque incident : sortie du plein écran, autre onglet ou autre
     application, page fermée ou rechargée. Au 3e avertissement, la copie part toute seule.
   - Téléphone déchargé : l'étudiant rejoint depuis un autre appareil avec le même matricule,
     vous cliquez **Allow the other device**, il reprend avec ses réponses enregistrées.
   - Une copie envoyée par erreur : **Reopen…** lui redonne quelques minutes.
6. **3 · Stop and collect** : toutes les copies en cours sont envoyées et corrigées.

Pour le groupe suivant : **1 · Open the waiting room** de nouveau, puis accepter et commencer.
Les résultats de tous les groupes restent ensemble. N'utilisez **New sitting…** que pour un
nouvel examen (rattrapage, autre sujet), car il archive et vide la liste des étudiants.

Les réponses sont enregistrées à chaque clic, sur le serveur et dans le téléphone.
Si le réseau coupe, l'étudiant continue : ses réponses partent dès que le réseau revient,
et le serveur envoie la copie à la fin du temps avec tout ce qu'il a reçu.

## Copies papier

Pour un étudiant sans téléphone : imprimez le sujet et la feuille de réponses.
Après l'examen, onglet **Paper copies** : tapez son matricule, son nom, son groupe et ses réponses,
puis **Mark and save this paper copy**. Elle est corrigée avec le même barème que les copies en ligne.

## Corrections écrites (partie 2)

Quand une affirmation est fausse, l'étudiant écrit le mot juste. Le serveur accepte les mots prévus
(sans tenir compte des accents ni des majuscules). Une réponse qui contient à la fois un mot juste
et un mot faux est mise de côté (« to check ») : le mot ne rapporte rien tant que vous n'avez pas décidé.
Onglet **Written corrections** : **Accept**, **Refuse**, ou **Automatic** pour annuler votre décision.

## Résultats et publication

- Onglet **Results and copies** : notes par partie, note /20 arrondie au quart de point,
  **Copy** pour voir la copie d'un étudiant (et changer les points d'une question à la main),
  **Print the copies**, **Question analysis** (taux de réussite par question), **⬇ Results CSV**.
- **Publish the corrections** seulement **quand tous les groupes ont passé l'examen** : c'est le même sujet.
  Les étudiants ouvrent `hci.html` et cliquent **See my corrected copy** (sur le même téléphone,
  ou avec leur matricule). Le même bouton cache de nouveau les corrections.

## Barème appliqué

- Partie 1 : critère juste 0,5 (0,25 si seul le critère principal est juste) ; correction juste 0,5.
- Partie 2 : affirmation vraie cochée Vrai = 1. Affirmation fausse : Faux 0,5 + bonne partie 0,25
  + mot juste 0,25 (compté seulement si la partie est juste).
- Partie 3 : pour chaque question, 1 × (bonnes cases cochées ÷ nombre de bonnes réponses
  − mauvaises cases cochées ÷ nombre de mauvaises réponses), jamais moins de 0.
- **Mark every copy again** (onglet Exam content) recalcule toutes les notes si vous corrigez le sujet ;
  vos décisions à la main sont gardées.

## Limites

- Le plein écran et les avertissements arrêtent les tentatives ordinaires. Ils n'empêchent pas un
  deuxième téléphone ni un voisin : la surveillance reste nécessaire. Dites aux étudiants avant
  l'examen que sortir du plein écran, changer d'application ou recharger la page compte comme un avertissement.
- Un seul sujet (A) : si les groupes passent à des heures différentes, les premiers peuvent parler
  aux suivants. L'ordre des questions des parties 2 et 3 et l'ordre des propositions changent d'un
  étudiant à l'autre, mais les questions sont les mêmes.
- Après publication, une personne qui connaît un matricule peut voir la copie de cet étudiant.
  Cachez les corrections quand les étudiants les ont consultées.
- Il faut Internet pendant l'examen. Le serveur a été testé sur une copie locale d'Apps Script,
  pas encore sur les serveurs de Google : faites l'essai du point 7 avant le jour de l'examen.
