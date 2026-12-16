# Consultation des copies – CC IHM

Prof. Izountar Yousra

L'étudiant tape son **matricule** et voit **uniquement** sa copie corrigée :
la copie papier (et le second scan s'il existe) et sa feuille du test en ligne du 14/11.

| Fichier | Rôle |
| --- | --- |
| `consultation.html` | la page des étudiants |
| `consultation-config.js` | l'adresse du serveur (`window.CONSULT_API`) |

Lien étudiants : `https://yousra1991.github.io/Course_materials_yousra_izountar/Consultation/consultation.html`

## Ce qui est où

- **GitHub** : seulement la page et le code. Aucun nom, matricule, note ni copie.
- **Google Drive** : les copies, dans un dossier **privé** créé par le script
  (« Copies CC IHM (consultation - ne pas partager) »). Ne le partagez jamais.
- **Apps Script** (exécuté en votre nom) : le seul lien entre la page et le dossier.
  Il ne renvoie que les fichiers dont le nom commence par le matricule tapé.

## Noms des fichiers dans le dossier

| Fichier | Titre affiché à l'étudiant |
| --- | --- |
| `<matricule>_<NOM>_<Prenom>_papier_E2.jpg` | Paper test, version E2 |
| `<matricule>_<NOM>_<Prenom>_papier_E2_scan2.jpg` | Paper test, version E2 (second scan) |
| `<matricule>_<NOM>_en-ligne_B.html` | Online test of 14/11, subject B |

- Le nom affiché = les morceaux entre le matricule et `papier` / `en-ligne`.
- Les autres fichiers (`index_notes.csv`, `SANS-MATRICULE_…`, tout ce qui n'est ni `.jpg` ni `.html`)
  ne sont **jamais** renvoyés.
- Matricule : espaces retirés, majuscules, 6 à 14 lettres ou chiffres.
  Si l'étudiant tape un matricule long (plus de 8 chiffres), on cherche aussi ses 8 derniers chiffres.
  Si le fichier porte un matricule long et que l'étudiant tape seulement les 8 derniers chiffres, ça marche aussi.

## Résultats du TP Java Swing (examen du 14/12)

La même page montre aussi à l'étudiant sa **note du TP sur 10** et sa correction.

- Pour chaque partie (P1 à P5), il voit les éléments du barème trouvés ✔ ou manquants ✘, puis son propre code.
- Le code des 5 parties est réuni : ce qui est écrit dans n'importe quelle partie compte pour toutes les parties.
- Il ne voit ni le programme modèle, ni les remarques de l'enseignante.

| Fichier dans le dossier privé | Rôle |
| --- | --- |
| `tp-swing_corriges.json` | une page corrigée par étudiant, trouvée par le matricule de la liste ou le matricule tapé à l'examen |

- Le fichier `.json` n'est **jamais** renvoyé en entier : le script n'en extrait que la page de l'étudiant.
- La page s'affiche sous le titre « TP Swing exam of 14/12 ». L'étudiant peut faire une réclamation sur cette copie
  comme sur les autres.
- **Cacher seulement le TP** : `const TP_OPEN = false;` dans `Code.gs`, puis nouvelle version du déploiement.
- **Corriger une note** : remplacez le fichier `tp-swing_corriges.json` par la nouvelle version (même nom). Rien à redéployer.

## CC2 IHM (copie scannée + correction)

La même page montre aussi la **copie du CC2** : le scan original de l'étudiant à gauche, la correction à droite.
Sur téléphone, le scan est au-dessus de la correction.

| Fichier dans le dossier privé | Titre affiché à l'étudiant |
| --- | --- |
| `<matricule>_<NOM>_<Prenom>_cc2.html` | CC2 HCI – your answer sheet and its correction |

- Ces fichiers s'ouvrent **seulement avec le matricule complet** (pas avec les 8 derniers chiffres),
  pour qu'un étudiant d'une autre section ne puisse jamais tomber sur une copie qui n'est pas la sienne.
- L'étudiant peut faire une réclamation sur cette copie comme sur les autres.
- **Cacher seulement le CC2** : `const CC2_OPEN = false;` dans `Code.gs`, puis nouvelle version du déploiement.
- **Corriger une note** : remplacez le fichier de l'étudiant (même nom). Rien à redéployer.

## Mise en place (une seule fois)

1. Ouvrez <https://script.google.com> → **Nouveau projet**. Nommez-le « Consultation CC IHM ».
2. Collez le code du serveur dans `Code.gs` et enregistrez (Ctrl+S). Ce code n'est pas sur GitHub :
   il reste seulement dans votre projet Apps Script (gardez-en une copie dans votre Drive).
3. En haut, choisissez la fonction **`setup`** → **Exécuter**. Acceptez l'autorisation
   (Paramètres avancés → Accéder au projet → Autoriser).
   Le journal affiche l'adresse du dossier privé.
4. Ouvrez ce dossier et **déposez-y vos fichiers** (copies `.jpg` et feuilles `.html`).
5. Dans `Code.gs`, tapez un matricule dans `const TEST_ID = '…';`, enregistrez,
   exécutez **`testFolder`** : le journal affiche le nombre de fichiers, le nom trouvé et la liste des copies.
   Remettez ensuite `TEST_ID = ''`.
6. **Déployer → Nouveau déploiement** → type **Application Web** :
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
   
   Copiez le lien qui finit par `/exec`.
7. Collez-le dans `consultation-config.js` : `window.CONSULT_API = 'https://script.google.com/macros/s/…/exec';`
   puis commit + push (ou envoyez-moi le lien, je le fais).

## Ensuite

- **Fermer la consultation** : `const OPEN = false;` en haut de `Code.gs`, puis
  Déployer → Gérer les déploiements → crayon → Version : **Nouvelle version** → Déployer.
  Les étudiants voient « The consultation is closed. ».
- **Ajouter ou remplacer une copie** : déposez simplement le fichier dans le dossier. Rien à redéployer.
- **Après toute modification de `Code.gs`** : nouvelle version du déploiement (sinon rien ne change).
- **Qui a consulté** : Apps Script → **Exécutions** : chaque consultation affiche
  `Consultation <matricule> -> <nom>, <n> file(s)`.

## Réclamations

Sous ses copies, l'étudiant voit « A problem with the correction? » : il choisit la copie
(ou *Other*), le numéro de question s'il le connaît, et explique le problème (10 à 1000 caractères).

- Chaque réclamation ajoute une ligne à **`reclamation.csv`**, dans le même dossier privé
  (le fichier est créé à la première réclamation). Colonnes : `date, matricule, nom, copie, question, message`.
- Ouvrez-le avec Google Sheets (clic droit → Ouvrir avec → Google Sheets) pour le lire et le trier.
  Ne le modifiez pas pendant que la consultation est ouverte : le script écrit à la suite du fichier.
- Au plus **3 réclamations par étudiant** (`MAX_CLAIMS`), comptées par matricule (forme longue ou courte).
- Ce fichier n'est jamais renvoyé aux étudiants.
- **Fermer seulement les réclamations** : `const CLAIMS_OPEN = false;` puis nouvelle version du déploiement.
  Les étudiants voient toujours leur copie, mais plus le formulaire.

## Protection

- Seul le matricule exact (ou ses 8 derniers chiffres) donne accès à une copie.
- Contre les essais au hasard : 1,2 s d'attente à chaque matricule faux, et au-delà de 40 matricules
  faux en 10 minutes (tous étudiants confondus), la page répond « Too many tries » pendant 10 minutes.
- Limite : quelqu'un qui connaît le matricule d'un camarade peut voir sa copie.
  Le matricule n'est pas un mot de passe.
- La feuille HTML s'affiche dans un cadre isolé : aucun script ne peut s'y exécuter.
