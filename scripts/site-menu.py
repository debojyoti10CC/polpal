"""Generate the header mega-menus for the landing page and the docs page.

Run: python scripts/site-menu.py
Each menu item has its own illustration; the card on the right swaps to the
hovered or focused item (site/assets/menu.js). Markup is written between the
<!-- menu:start --> and <!-- menu:end --> markers in each page.
"""
import re
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"
APP = "https://app-rugo.djyo.tech"
API = "https://api-rugo.djyo.tech"
INK = "#0b1640"
FONT = "Poppins,system-ui,sans-serif"
MONO = "'Geist Mono',ui-monospace,monospace"

CHEV = ('<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" '
        'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')


def svg(body):
    return f'<svg viewBox="0 0 220 200" aria-hidden="true">{body}</svg>'


def head(id_):
    return (f'<defs><marker id="{id_}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" '
            f'orient="auto"><path d="M0 0 10 5 0 10z" fill="{INK}"/></marker></defs>')


ART = {
    # Swap YES <-> USDC
    "borrow": svg(
        head("mh-b")
        + f'<path d="M128 34c34 8 54 30 58 62" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" marker-end="url(#mh-b)"/>'
        f'<path d="M92 168c-36-6-58-28-62-60" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round" marker-end="url(#mh-b)"/>'
        f'<circle cx="78" cy="70" r="50" fill="#fff"/>'
        f'<text x="78" y="81" text-anchor="middle" font-family="{FONT}" font-size="30" font-weight="700" fill="{INK}">YES</text>'
        f'<circle cx="146" cy="132" r="50" fill="#9db6ff"/>'
        f'<text x="146" y="142" text-anchor="middle" font-family="{FONT}" font-size="26" font-weight="700" fill="{INK}">USDC</text>'
    ),
    # Pool filling up, yield arrow
    "lend": svg(
        head("mh-l")
        + "".join(
            f'<rect x="{40 + i*36}" y="{150 - h}" width="26" height="{h}" rx="7" fill="{"#fff" if i < 3 else INK}"/>'
            for i, h in enumerate([40, 62, 86, 112])
        )
        + f'<path d="M40 64 C90 60 130 40 176 22" fill="none" stroke="{INK}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 12" marker-end="url(#mh-l)"/>'
        f'<rect x="34" y="160" width="152" height="8" rx="4" fill="#fff" opacity=".7"/>'
    ),
    # Agent pipeline
    "agent": svg(
        "".join(
            f'<rect x="{30 + (i % 2) * 50}" y="{24 + i*40}" width="{110}" height="28" rx="14" fill="{"#fff" if i != 2 else INK}"/>'
            f'<text x="{85 + (i % 2) * 50}" y="{43 + i*40}" text-anchor="middle" font-family="{MONO}" font-size="12" font-weight="600" fill="{INK if i != 2 else "#fff"}">{t}</text>'
            for i, t in enumerate(["scout", "price", "guard", "resolve"])
        )
        + f'<path d="M85 52v12M135 92v12M85 132v12" stroke="{INK}" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 7"/>'
    ),
    # Activity: bars on a spine, one highlighted
    "activity": svg(
        f'<rect x="78" y="22" width="70" height="22" rx="11" fill="{INK}"/>'
        f'<rect x="58" y="58" width="122" height="20" rx="10" fill="#fff"/>'
        f'<rect x="40" y="92" width="150" height="20" rx="10" fill="#ff9fb3"/>'
        f'<rect x="84" y="126" width="74" height="20" rx="10" fill="#fff"/>'
        f'<rect x="30" y="160" width="164" height="20" rx="10" fill="#fff"/>'
        f'<path d="M113 46V186" stroke="{INK}" stroke-width="4" stroke-dasharray="6 6"/>'
    ),
    # Document
    "docs": svg(
        f'<rect x="58" y="22" width="104" height="140" rx="12" fill="#fff"/>'
        f'<path d="M134 22h16a12 12 0 0 1 12 12v16z" fill="#c9d6ff"/>'
        + "".join(f'<rect x="74" y="{50 + i*18}" width="{[72, 56, 64, 40, 60][i]}" height="7" rx="3.5" fill="{INK if i == 0 else "#b8c3dd"}"/>' for i in range(5))
        + f'<circle cx="160" cy="156" r="26" fill="{INK}"/><path d="M149 156l8 8 14-16" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
    ),
    # Boxes and arrows
    "diagrams": svg(
        head("mh-d")
        + f'<rect x="20" y="30" width="70" height="44" rx="10" fill="#fff"/>'
        f'<rect x="130" y="30" width="70" height="44" rx="10" fill="{INK}"/>'
        f'<rect x="75" y="128" width="70" height="44" rx="10" fill="#fff"/>'
        f'<path d="M92 52h30" stroke="{INK}" stroke-width="5" stroke-linecap="round" marker-end="url(#mh-d)"/>'
        f'<path d="M165 78c0 34-14 50-14 50" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round" marker-end="url(#mh-d)"/>'
        f'<path d="M71 150c-30 0-40-30-40-60" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 9" marker-end="url(#mh-d)"/>'
    ),
    # Formula card
    "whitepaper": svg(
        f'<rect x="28" y="40" width="164" height="120" rx="16" fill="#fff"/>'
        f'<text x="110" y="96" text-anchor="middle" font-family="{FONT}" font-size="40" font-weight="700" fill="{INK}">Φ(d)</text>'
        f'<text x="110" y="128" text-anchor="middle" font-family="{MONO}" font-size="12" fill="#5b6688">ln(S/K) − σ²T/2</text>'
        f'<rect x="64" y="136" width="92" height="3" rx="1.5" fill="#5b6688"/>'
        f'<text x="110" y="153" text-anchor="middle" font-family="{MONO}" font-size="12" fill="#5b6688">σ√T</text>'
    ),
    # JSON braces
    "feed": svg(
        f'<text x="34" y="132" font-family="{MONO}" font-size="96" font-weight="700" fill="{INK}">{{</text>'
        f'<text x="150" y="132" font-family="{MONO}" font-size="96" font-weight="700" fill="{INK}">}}</text>'
        + "".join(f'<rect x="{82 + (i % 2) * 8}" y="{64 + i*20}" width="{[56, 40, 50, 30][i]}" height="9" rx="4.5" fill="#fff"/>' for i in range(4))
    ),
    # Address chips
    "contracts": svg(
        "".join(
            f'<rect x="{10 + (i % 2) * 20}" y="{14 + i*46}" width="180" height="36" rx="18" fill="{"#fff" if i != 1 else INK}"/>'
            f'<text x="{100 + (i % 2) * 20}" y="{38 + i*46}" text-anchor="middle" font-family="{MONO}" font-size="16" font-weight="600" fill="{INK if i != 1 else "#fff"}">{a}</text>'
            for i, a in enumerate(["5ek6…uJcj", "Cqoq…biAB", "EnF4…HhBB", "GV1F…wN16y"])
        )
    ),
}

LABEL = {
    "borrow": "Keep the bet · borrow the cash",
    "lend": "Earn from borrowers",
    "agent": "CoinGecko-driven agent",
    "activity": "Live on devnet",
    "docs": "Two-minute demo",
    "diagrams": "Every flow, drawn",
    "whitepaper": "The math",
    "feed": "Verify it yourself",
    "contracts": "Solana devnet",
}


def item(art, title, desc, href, app=None, ext=False):
    attr = f' data-app="{app}"' if app is not None else ""
    tgt = ' target="_blank" rel="noopener"' if ext else ""
    return (f'          <a class="mm-item" data-art="{art}"{attr} href="{href}"{tgt}>'
            f'<span class="mm-t">{title}</span><span class="mm-d">{desc}</span><i aria-hidden="true">↗</i></a>')


def card(arts, href, app=None):
    attr = f' data-app="{app}"' if app is not None else ""
    inner = "".join(
        f'<span class="mm-art" data-art="{a}">{ART[a]}<span class="mm-card-label">{LABEL[a]}</span></span>' for a in arts
    )
    return f'        <a class="mm-card" data-active="{arts[0]}"{attr} href="{href}" tabindex="-1" aria-hidden="true">{inner}</a>'


def menu(id_, name, groups, card_html):
    rows = []
    for gi, (eyebrow, items) in enumerate(groups):
        if gi:
            rows.append('          <hr class="mm-sep" />')
        rows.append(f'          <p class="mm-eyebrow">{eyebrow}</p>')
        rows += items
    body = "\n".join(rows)
    return f'''<div class="mm" data-mm>
      <button class="mm-trigger" type="button" aria-expanded="false" aria-controls="{id_}">{name} {CHEV}</button>
      <div class="mm-panel" id="{id_}">
        <div class="mm-list">
{body}
        </div>
{card_html}
      </div>
    </div>'''


def menus(prefix):
    product = menu("mm-product", "Product", [
        ("Use it", [
            item("borrow", "Borrow", "Buy YES or NO, then borrow USDC against it.", APP + "/#/markets", "/#/markets"),
            item("lend", "Lend", "Supply USDC to the pool. Earn what borrowers pay.", APP + "/#/lend", "/#/lend"),
        ]),
        ("Watch it", [
            item("agent", "Agent", "Every market opened, priced and resolved, with evidence.", APP + "/#/agent", "/#/agent"),
            item("activity", "Activity", "Live borrows, repayments and liquidations.", APP + "/#/activity", "/#/activity"),
        ]),
    ], card(["borrow", "lend", "agent", "activity"], APP + "/#/markets", "/#/markets"))
    resources = menu("mm-res", "Resources", [
        ("Learn", [
            item("docs", "Docs", "How Rugo works, with a two-minute devnet demo.", prefix + "docs/"),
            item("diagrams", "Diagrams", "Architecture and every on-chain flow, step by step.", prefix + "docs/#overview"),
            item("whitepaper", "Whitepaper", "Pricing, liquidation and resolution math.", prefix + "whitepaper.pdf"),
        ]),
        ("Verify", [
            item("feed", "Agent feed", "The raw JSON the app reads, with evidence links.", API + "/agent-feed.json", ext=True),
            item("contracts", "Contracts", "Program addresses on Solana devnet.", prefix + "docs/#contracts"),
        ]),
    ], card(["docs", "diagrams", "whitepaper", "feed", "contracts"], prefix + "docs/"))
    return product, resources


def write(path, prefix, indent):
    s = path.read_text(encoding="utf-8")
    p, r = menus(prefix)
    block = f"<!-- menu:start -->\n{indent}{p}\n{indent}{r}\n{indent}<!-- menu:end -->"
    new, n = re.subn(r"<!-- menu:start -->.*?<!-- menu:end -->", lambda _: block, s, flags=re.S)
    assert n == 1, f"markers missing in {path}"
    path.write_text(new, encoding="utf-8", newline="")


if __name__ == "__main__":
    write(SITE / "index.html", "", "      ")
    write(SITE / "docs" / "index.html", "/", "          ")
    print("menus written")
