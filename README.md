# dewcode

A notebook for learning to program, in a web browser. Write Python, SQL,
JavaScript or a small web page in cells, run them, and see what they give, with
notes in between. There is nothing to install and no account, and your work
stays on your own computer.

**Use it:** https://dewcode.ie

It is made for students in a first course and for their teachers. Notebooks are
Jupyter's `.ipynb` files, so work moves to Jupyter, Colab or VS Code and back.

## Run It Yourself

dewcode is a folder of files with nothing to build, so any web server will do:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. To change dewcode, read
[CONTRIBUTING.md](CONTRIBUTING.md). To report a problem,
[open an issue](https://github.com/deweydex/dewcode/issues/new).

## Licence

| What | Licence |
|---|---|
| dewcode's code | [Mozilla Public License 2.0](LICENSE) |
| The Tour, the examples and the Reference | [CC BY-NC-SA 4.0](LICENSES/CC-BY-NC-SA-4.0.txt) |
| The code in their cells | [MIT-0](LICENSES/MIT-0.txt): copy it anywhere, without conditions |
| Python's turtle, in `python/stdlib/` | [Python's licence](LICENSES/PSF-2.0.txt) and the notice at its top |
| Part of `sw.js`, from coi-serviceworker | [MIT](LICENSES/MIT-coi-serviceworker.txt) |
| The libraries and fonts it carries | Their own, in [vendor/NOTICES.md](vendor/NOTICES.md) and [style/fonts/](style/fonts/) |
