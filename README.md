# QuillDesk

Un traitement de texte desktop léger et moderne, pensé pour le travail de bureau : rédaction, mise en forme, tableaux, images et exports professionnels. Construit avec **Electron**, sans service en ligne : vos documents restent sur votre machine.

![QuillDesk](build/icon.png)

## Télécharger

- **Windows** : récupère l'installateur ou la version portable dans les [Releases GitHub](https://github.com/mfroutchou/quill-desk/releases/latest).
- **Linux** : construis l'AppImage ou le paquet `.deb` avec `npm run dist:linux` (voir plus bas).

Les exécutables Windows ne sont pas signés avec un certificat EV : Windows peut afficher un avertissement SmartScreen. Clique sur **Informations complémentaires** puis **Exécuter quand même** pour lancer l'installation.

## Fonctionnalités

### Rédaction et mise en forme
- Éditeur riche : gras, italique, souligné, barré, exposant, indice
- Polices, tailles, couleurs de texte et surlignage
- Alignement gauche / centre / droite / justifié
- Listes à puces et numérotées, retraits, interligne
- Styles : Normal, Titre 1/2/3, Citation
- Annuler / rétablir, couper / copier / coller, effacer la mise en forme

### Insertion
- Tableaux (nombre de lignes/colonnes configurable, ligne d’en-tête)
- Images avec normalisation automatique en PNG
- Liens hypertextes, lignes de séparation, sauts de page, date, symboles

### Documents
- Onglets multiples avec sauvegarde automatique de la session dans le navigateur
- Ouverture de `.docx`, `.html`, `.txt` et `.md`
- Enregistrement en `.docx` (Word), `.html` autonome et `.txt`
- Export **PDF** et impression directe
- Recherche / remplacement avec compteur de résultats
- Compteur de mots, de caractères et estimation de pages
- Historique des documents récents
- Thèmes clair / sombre, mode concentration, zoom de 60 % à 160 %
- Barre d’outils en ruban (Accueil, Insertion, Mise en page, Affichage)

## Démarrage

```bash
# Cloner le dépôt
git clone https://github.com/mfroutchou/quill-desk.git
cd quill-desk

# Installer les dépendances
npm install

# Lancer l’application
npm start
```

Le mode développement ouvre les outils de développement détachés :

```bash
npm run dev
```

## Construire un exécutable

```bash
npm run dist          # tous les formats supportés par la machine
npm run dist:linux    # AppImage + .deb
npm run dist:win      # installateur NSIS + exe portable (sur Windows)
npm run dist:mac      # .dmg
```

Les artefacts sont générés dans `release/`.

La GitHub Action `.github/workflows/build-windows.yml` construit automatiquement les exécutables Windows sur un runner `windows-latest` à chaque tag `v*` et publie les `.exe` dans la Release correspondante.

## Raccourcis clavier

| Raccourci | Action |
| --- | --- |
| `Ctrl + N` | Nouveau document |
| `Ctrl + O` | Ouvrir un document |
| `Ctrl + S` | Enregistrer |
| `Ctrl + Maj + S` | Enregistrer sous… |
| `Ctrl + P` | Imprimer |
| `Ctrl + F` | Rechercher |
| `Ctrl + H` | Rechercher et remplacer |
| `F3` / `Maj + F3` | Résultat suivant / précédent |
| `Ctrl + B` / `I` / `U` | Gras / italique / souligné |
| `Ctrl + Z` / `Y` | Annuler / rétablir |
| `Échap` | Fermer la recherche ou un dialogue |

## Architecture

- `main/` — processus principal Electron : fenêtres, dialogues, lecture/écriture des fichiers, conversion DOCX (mammoth / docx) et PDF
- `src/` — interface du renderer : ruban, onglets, éditeur, recherche, sauvegarde locale
- `scripts/generate-icon.py` — génère l’icône PNG sans dépendance externe

Les échanges entre l’interface et le système passent par un `contextBridge` (`main/preload.js`) avec `contextIsolation` activé. Le HTML importé est nettoyé avant d’être inséré dans l’éditeur.

## Licence

MIT — voir [LICENSE](LICENSE).
