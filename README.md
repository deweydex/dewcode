# dewcode

A notebook for learning to program that runs in a web browser. Write Python,
SQL, JavaScript or a small web page in cells, run them, and see what they give
under each one, with notes in between. There is nothing to install and no
account, and your work stays on your own computer.

**Use it:** https://deweydex.github.io/dewcode/

It is made for students in a first course and for their teachers. Python runs
in the browser itself, through [Pyodide](https://pyodide.org). Notebooks open
and save as Jupyter's `.ipynb` files, so work moves to Jupyter, Colab or
VS Code and back.

## Run It on Your Computer

dewcode is a folder of files with nothing to build, so any web server will do:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The first visit reloads itself once, as
dewcode sets itself up to work without the internet.

## Change It

[CONTRIBUTING.md](CONTRIBUTING.md) says how dewcode is built and how to test a
change. [CHOICES.md](CHOICES.md) says why a few large things are as they are.
To report a problem, [open an issue](https://github.com/deweydex/dewcode/issues/new).

Every push to `main` publishes the site (`.github/workflows/pages.yml`). In a
copy of your own, set Pages to publish from **GitHub Actions** first.

## Licence

dewcode's code is under the [Mozilla Public License 2.0](LICENSE). The Tour,
the examples and the Reference (`notebooks/`, `examples/`, `reference/`) are
under [CC BY-NC-SA 4.0](LICENSES/CC-BY-NC-SA-4.0.txt), and the code in their
cells under [MIT-0](LICENSES/MIT-0.txt), so it can be copied anywhere without
conditions. Part of `sw.js` is adapted from coi-serviceworker, under
[its MIT licence](LICENSES/MIT-coi-serviceworker.txt). The turtle in
`python/stdlib` is Python's, under the notice at its top and
[Python's licence](LICENSES/PSF-2.0.txt). The libraries and fonts
dewcode carries keep their own licences, in [vendor/NOTICES.md](vendor/NOTICES.md)
and beside each font in [style/fonts/](style/fonts/).
