"""Rebuild static print fonts from the locked, locally installed Fontsource packages.

Optional maintainer step: install fonttools==4.69.1 and brotli==1.2.1,
then run this module after `npm --prefix frontend ci`. Normal app setup uses
the bundled TTF files and does not require font conversion tools.
"""

from pathlib import Path
from shutil import copyfile


def main():
    from fontTools.ttLib import TTFont
    from fontTools.varLib.instancer import instantiateVariableFont

    root = Path(__file__).resolve().parent.parent
    output = root / "app" / "assets" / "fonts"
    output.mkdir(parents=True, exist_ok=True)
    for family, weight, name in (
        ("figtree", 400, "Figtree-Regular"), ("figtree", 700, "Figtree-Bold"),
        ("fraunces", 650, "Fraunces-Semibold"),
    ):
        package = root / "frontend" / "node_modules" / "@fontsource-variable" / family
        axis_name = "full" if family == "fraunces" else "wght"
        font = TTFont(package / "files" / f"{family}-latin-{axis_name}-normal.woff2")
        axes = {axis.axisTag: axis.defaultValue for axis in font["fvar"].axes}
        axes["wght"] = weight
        if family == "fraunces":
            axes.update({"SOFT": 100, "WONK": 1})
        font = instantiateVariableFont(font, axes, inplace=True)
        font.flavor = None
        font.save(output / f"{name}.ttf")
        copyfile(package / "LICENSE", output / f"{family}-LICENSE.txt")


if __name__ == "__main__":
    main()
