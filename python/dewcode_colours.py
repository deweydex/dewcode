"""The colours that code can name to a turtle: tkinter's names, as CSS has them.

A web page knows 148 names, and tkinter all of those and 500 more: red1 to red4,
each darker than the last, gray0 to gray100, and four of its own. Capitals and
spaces make no difference to tkinter.
"""

import re

_BOTH = frozenset("""
aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid
mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream
mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown
royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow
springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
""".split())

_TKINTERS = {"lightgoldenrod": "#eedd82", "lightslateblue": "#8470ff", "navyblue": "#000080", "violetred": "#d02090"}

# A name, and its colour with 1, 2, 3 and 4 after it.
_SHADES = {name: shades for name, *shades in (row.split() for row in """
antiquewhite ffefdb eedfcc cdc0b0 8b8378, aquamarine 7fffd4 76eec6 66cdaa 458b74, azure f0ffff e0eeee c1cdcd 838b8b
bisque ffe4c4 eed5b7 cdb79e 8b7d6b, blue 0000ff 0000ee 0000cd 00008b, brown ff4040 ee3b3b cd3333 8b2323
burlywood ffd39b eec591 cdaa7d 8b7355, cadetblue 98f5ff 8ee5ee 7ac5cd 53868b, chartreuse 7fff00 76ee00 66cd00 458b00
chocolate ff7f24 ee7621 cd661d 8b4513, coral ff7256 ee6a50 cd5b45 8b3e2f, cornsilk fff8dc eee8cd cdc8b1 8b8878
cyan 00ffff 00eeee 00cdcd 008b8b, darkgoldenrod ffb90f eead0e cd950c 8b6508, darkolivegreen caff70 bcee68 a2cd5a 6e8b3d
darkorange ff7f00 ee7600 cd6600 8b4500, darkorchid bf3eff b23aee 9a32cd 68228b, darkseagreen c1ffc1 b4eeb4 9bcd9b 698b69
darkslategray 97ffff 8deeee 79cdcd 528b8b, deeppink ff1493 ee1289 cd1076 8b0a50, deepskyblue 00bfff 00b2ee 009acd 00688b
dodgerblue 1e90ff 1c86ee 1874cd 104e8b, firebrick ff3030 ee2c2c cd2626 8b1a1a, gold ffd700 eec900 cdad00 8b7500
goldenrod ffc125 eeb422 cd9b1d 8b6914, green 00ff00 00ee00 00cd00 008b00, honeydew f0fff0 e0eee0 c1cdc1 838b83
hotpink ff6eb4 ee6aa7 cd6090 8b3a62, indianred ff6a6a ee6363 cd5555 8b3a3a, ivory fffff0 eeeee0 cdcdc1 8b8b83
khaki fff68f eee685 cdc673 8b864e, lavenderblush fff0f5 eee0e5 cdc1c5 8b8386, lemonchiffon fffacd eee9bf cdc9a5 8b8970
lightblue bfefff b2dfee 9ac0cd 68838b, lightcyan e0ffff d1eeee b4cdcd 7a8b8b, lightgoldenrod ffec8b eedc82 cdbe70 8b814c
lightpink ffaeb9 eea2ad cd8c95 8b5f65, lightsalmon ffa07a ee9572 cd8162 8b5742, lightskyblue b0e2ff a4d3ee 8db6cd 607b8b
lightsteelblue cae1ff bcd2ee a2b5cd 6e7b8b, lightyellow ffffe0 eeeed1 cdcdb4 8b8b7a, magenta ff00ff ee00ee cd00cd 8b008b
maroon ff34b3 ee30a7 cd2990 8b1c62, mediumorchid e066ff d15fee b452cd 7a378b, mediumpurple ab82ff 9f79ee 8968cd 5d478b
mistyrose ffe4e1 eed5d2 cdb7b5 8b7d7b, navajowhite ffdead eecfa1 cdb38b 8b795e, olivedrab c0ff3e b3ee3a 9acd32 698b22
orange ffa500 ee9a00 cd8500 8b5a00, orangered ff4500 ee4000 cd3700 8b2500, orchid ff83fa ee7ae9 cd69c9 8b4789
palegreen 9aff9a 90ee90 7ccd7c 548b54, paleturquoise bbffff aeeeee 96cdcd 668b8b, palevioletred ff82ab ee799f cd6889 8b475d
peachpuff ffdab9 eecbad cdaf95 8b7765, pink ffb5c5 eea9b8 cd919e 8b636c, plum ffbbff eeaeee cd96cd 8b668b
purple 9b30ff 912cee 7d26cd 551a8b, red ff0000 ee0000 cd0000 8b0000, rosybrown ffc1c1 eeb4b4 cd9b9b 8b6969
royalblue 4876ff 436eee 3a5fcd 27408b, salmon ff8c69 ee8262 cd7054 8b4c39, seagreen 54ff9f 4eee94 43cd80 2e8b57
seashell fff5ee eee5de cdc5bf 8b8682, sienna ff8247 ee7942 cd6839 8b4726, skyblue 87ceff 7ec0ee 6ca6cd 4a708b
slateblue 836fff 7a67ee 6959cd 473c8b, slategray c6e2ff b9d3ee 9fb6cd 6c7b8b, snow fffafa eee9e9 cdc9c9 8b8989
springgreen 00ff7f 00ee76 00cd66 008b45, steelblue 63b8ff 5cacee 4f94cd 36648b, tan ffa54f ee9a49 cd853f 8b5a2b
thistle ffe1ff eed2ee cdb5cd 8b7b8b, tomato ff6347 ee5c42 cd4f39 8b3626, turquoise 00f5ff 00e5ee 00c5cd 00868b
violetred ff3e96 ee3a8c cd3278 8b2252, wheat ffe7ba eed8ae cdba96 8b7e66, yellow ffff00 eeee00 cdcd00 8b8b00
""".replace("\n", ",").split(",") if row)}


def css(colour) -> str | None:
    """A colour for the page: a name CSS has, or "#" and its red, green and
    blue. None where tkinter wouldn't know it either."""
    name = str(colour).replace(" ", "").lower()
    if name in _BOTH:
        return name
    if name in _TKINTERS:
        return _TKINTERS[name]
    if re.fullmatch(r"#([0-9a-f]{3}){1,4}", name):
        long = len(name) // 3   # 1 to 4 figures for each of the three, and the first two say enough
        return "#" + "".join((name[i:i + long] * 2)[:2] if long == 1 else name[i:i + 2] for i in range(1, len(name), long))
    word, number = re.fullmatch(r"(.*?)(\d*)", name).groups()
    if word in ("gray", "grey") and number in map(str, range(101)):
        return "#" + f"{int(int(number) * 2.55 + 0.5):02x}" * 3
    if word in _SHADES and number in ("1", "2", "3", "4"):
        return "#" + _SHADES[word][int(number) - 1]
    return None
