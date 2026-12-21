# LE MARTEAU

Journal numérique d’information (RDC, Afrique, Monde), publié sur https://lemarteaurdc.com via Netlify.

- `index.html` : la page du journal.
- `editions/AAAA-MM-JJ.json` : une édition par jour ; `editions/index.json` liste les dates.
- `opinions/index.json` : les éditoriaux.
- `photos/` : photos des reporters validées par la rédaction.

## Publication et référencement

Le déploiement génère les pages HTML, les archives consultables par date et le sitemap à partir des éditions publiées dans `editions/index.json` et des éditoriaux dans `opinions/index.json`. Une nouvelle édition apparaît au prochain déploiement qui la contient. Conservez la date de l’édition et l’identifiant de chaque article déjà publié pour préserver son adresse.

Renseignez `lang: "de"` pour un article en allemand. Pour une traduction équivalente, utilisez `translationOf` avec l’identifiant de l’article original. Identifiez les annonces promotionnelles avec `type: "promotion"`. Elles restent accessibles dans le journal et le sitemap principal. Le sitemap Google Actualités est réservé aux articles d’information publiés dans les dernières 48 heures.

La date de l’édition sert de date de publication lorsque l’article ne donne pas de date propre. Les champs facultatifs `datePublished` et `dateModified` acceptent une date ou un horodatage ISO avec fuseau horaire. L’heure de mise à jour de l’édition ne sert pas d’heure de publication pour les articles.

Contrôles de régression : `node --test scripts/seo.test.mjs`.
