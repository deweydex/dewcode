# dewcode

A notebook for Python that runs in a web browser. Write code in cells, run
them, and see tables, plots and errors under each one, with notes in between.
Nothing to install, no account, and your work stays on your own computer.

dewcode is made for students meeting programming and data for the first time,
and for their teachers. Python runs in the browser through
[Pyodide](https://pyodide.org), with numpy, pandas and matplotlib ready, and
SQL, JavaScript and Web cells beside it. Notebooks open and save as Jupyter
`.ipynb` files, so work moves to Jupyter, Colab or VS Code and back. In Chrome
and Edge your work can be kept in a folder on your computer too.

- **Use it:** https://deweydex.github.io/dewcode/ (dewcode.ie soon)
- **How it is designed, and what is still to come:** [DESIGN.md](DESIGN.md)
- **Changing it, or reporting a problem:** [CONTRIBUTING.md](CONTRIBUTING.md)

## Running It on Your Computer

The site is static files, so any web server will do:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The first visit reloads itself once: dewcode's
service worker (`sw.js`) adds the headers that let Python pause for `input()`
and be stopped mid-cell, and keeps dewcode so it opens without the internet.
dewcode can be installed as an app from Chrome, Edge or Safari.

## Publishing

Every push to `main` publishes the site to GitHub Pages through
`.github/workflows/pages.yml`, which sends only the files the site serves. In
the repository's settings, Pages must publish from **GitHub Actions**.

## Licence

dewcode's code is under the [Mozilla Public License 2.0](LICENSE). The Tour,
the examples and the Reference (`notebooks/`, `starters/`,
`reference/`) are under
[CC BY-NC-SA 4.0](LICENSES/CC-BY-NC-SA-4.0.txt), and the code in their cells
under [MIT-0](LICENSES/MIT-0.txt), so it can be copied anywhere without
conditions. Part of `sw.js` is adapted from coi-serviceworker, under
[its MIT licence](LICENSES/MIT-coi-serviceworker.txt). The bundled libraries
keep their own licences: see
[vendor/NOTICES.md](vendor/NOTICES.md) and
[style/fonts/LICENSE-atkinson-hyperlegible.txt](style/fonts/LICENSE-atkinson-hyperlegible.txt),
[style/fonts/LICENSE-literata.txt](style/fonts/LICENSE-literata.txt),
[style/fonts/LICENSE-lexend.txt](style/fonts/LICENSE-lexend.txt)
and [style/fonts/LICENSE-opendyslexic.txt](style/fonts/LICENSE-opendyslexic.txt).
