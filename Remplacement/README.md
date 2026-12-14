# Inscription à l'examen de remplacement

Ce dossier contient trois fichiers :

- `remplacement.html` : le formulaire que les étudiants remplissent.
- `remplacement-config.js` : le lien vers le serveur.
- `backend/Code.gs` : le script qui enregistre les réponses dans la Google Sheet.

Les champs du formulaire sont : Nom et prénom, Matricule, Section, Groupe, et une case à cocher pour confirmer les informations.

## Mise en place

1. Créez une Google Sheet, par exemple « Examen de remplacement – Inscriptions ».
2. Dans la Sheet, ouvrez Extensions → Apps Script, puis collez le contenu de `backend/Code.gs`.
3. Exécutez la fonction `setupSheets` une fois et acceptez l'autorisation.
   Elle crée les onglets `Settings`, `Inscriptions` et `Log`.
4. Cliquez sur Déployer → Nouveau déploiement → Application Web.
   Choisissez « Exécuter en tant que : Moi » et « Accès : Tout le monde », puis copiez le lien qui se termine par `/exec`.
5. Collez ce lien dans `remplacement-config.js` :
   `window.REMPLACEMENT_API = 'https://script.google.com/macros/s/.../exec';`
6. Mettez le dossier sur GitHub Pages, par exemple dans `Remplacement/` du dépôt `Course_materials_yousra_izountar`.
   Ensuite, partagez avec les étudiants le lien vers `remplacement.html`.

Si vous modifiez `Code.gs` plus tard, allez dans Gérer les déploiements, cliquez sur le crayon, choisissez Version : **Nouvelle version**, puis Déployer.
Sans cette étape, la modification ne sera pas prise en compte.

## Utilisation

- **Ouvrir ou fermer les inscriptions** : utilisez le menu « Examen de remplacement » de la Sheet,
  ou mettez `OUI` / `NON` dans `Settings` → `Ouvert`.
- **Date limite** (facultatif) : saisissez une date et une heure dans `Settings` → `Date limite`.
  Le formulaire l'affiche et se ferme automatiquement à cette heure-là.
- **Titre** : vous pouvez le modifier dans `Settings` → `Titre`.
- Un étudiant ne peut avoir qu'une seule ligne, car son matricule sert d'identifiant.
  S'il envoie le formulaire une deuxième fois, sa ligne est mise à jour au lieu d'être ajoutée en double.
  Chaque envoi reste noté dans l'onglet `Log`.
- Sur son appareil, l'étudiant voit sa confirmation même après avoir rechargé la page.
  Il peut aussi corriger ses informations avec le bouton « Corriger mes informations ».
