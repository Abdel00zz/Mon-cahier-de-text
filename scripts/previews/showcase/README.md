# Aperçus de l’application

Cette page de développement affiche les vrais composants `ClassCard`, `MainTable`
et `ScheduleTab`, avec des données de démonstration bilingues. Aucune donnée de
compte n’est utilisée. Elle ne fait pas partie des entrées du build de production.

1. Lancer `npm run dev` et ouvrir `/scripts/previews/showcase/index.html`.
2. Capturer chaque combinaison `?lang=fr|ar&screen=classes|editor|schedule`.
   Utiliser un viewport de 1280 × 880 pour le PC, 560 × 850 et `&portrait` pour le
   mobile. Attendre le chargement des polices et la visibilité des `.katex`.
3. Enregistrer les PNG dans `tmp/showcase-captures`, sous les noms
   `{landscape|portrait}-{fr|ar}-{classes|editor|schedule}.png`.
4. Exécuter `python scripts/assets/build-showcase-gifs.py --capture-scale 1` (Pillow).
   Les exports du navigateur intégré de cette session ont une surface visible à
   80 % : ils utilisent `--capture-scale 0.8` pour retirer la marge d’export.

Le générateur retire le fond neutre contigu sans effacer les surfaces blanches de
l’interface. Les GIF transparents conservent chaque scène 2,8 secondes et
utilisent une palette commune. Le cadrage ordinateur est resserré à 1024 × 672 ;
les portraits restent à 448 × 680. Les WebP transparents servent d’affiches
statiques pour la pause et la réduction des animations.
Vérifier les quatre GIF avant de remplacer les archives de `assets/showcase`.
Ces exports historiques sont conservés hors de `public/` : l'accueil utilise
aujourd'hui un aperçu HTML/SVG et ne télécharge aucun GIF.

Pour vérifier les justificatifs indépendants, utiliser `&absences` avec `screen=editor` ou `screen=print`.
Pour vérifier la reprise à la dernière ligne datée et sa réouverture, utiliser `&resume` avec `screen=editor`, et `&stress` pour activer la virtualisation.
Pour vérifier les remarques des activités sur une séance fusionnée et une ligne isolée, utiliser `&activities`, et `screen=activities` pour le choix des évaluations.
Le scénario `screen=checks` ouvre le vrai circuit du suivi des cahiers : ouvrir « Suivi des cahiers », choisir les états, enregistrer puis rouvrir.
