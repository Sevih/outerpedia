# Polices du site

`Paybooc-Bold.woff2` est la police d'origine. Elle n'est plus servie : c'est la source des quatre fichiers que
`src/app/root-document.tsx` déclare, chacun avec sa plage `unicode-range`.

| Fichier                      | Contenu                                       | Chargement        |
| ---------------------------- | --------------------------------------------- | ----------------- |
| `Paybooc-Bold.latin.woff2`   | latin, accents, ponctuation, flèches, étoiles | préchargé partout |
| `Paybooc-Bold.kana.woff2`    | kana, ponctuation CJK, pleine chasse          | à la demande      |
| `Paybooc-Bold.hangul.woff2`  | coréen                                        | à la demande      |
| `Paybooc-Bold.symbols.woff2` | le reste (grec, cyrillique, formes)           | à la demande      |

Pour les refaire (Python, `fonttools` et `brotli`) :

```bash
python3 src/fonts/split-paybooc.py src/fonts/Paybooc-Bold.woff2 src/fonts
```

Le script affiche les plages. `fonts.test.ts` vérifie que chaque caractère d'origine reste servi.
