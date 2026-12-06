"""Generate the docs diagrams (dark-theme SVG) into site/docs/diagrams/.

Run: python scripts/docs-diagrams.py
Each sequence diagram is a list of actors and steps; instruction names match
the on-chain programs (programs/*/src/lib.rs) and the keeper (keeper/src).
"""
from html import escape
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "site" / "docs" / "diagrams"

BG = "#0b0b0d"
PANEL = "#141416"
LINE = "#2a2a2f"
TEXT = "#e6e6e8"
TEXT2 = "#a9a9ae"
TEXT3 = "#6f6f75"
BRAND = "#4d7cfe"
YES = "#34d399"
NO = "#fb7185"
WARN = "#fbbf24"
SANS = "Inter, 'Segoe UI', system-ui, -apple-system, sans-serif"
MONO = "'Geist Mono', ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace"

TONES = {"brand": BRAND, "yes": YES, "no": NO, "warn": WARN, "muted": TEXT3}


def svg_open(w, h, title):
    return [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{escape(title)}">',
        f"<title>{escape(title)}</title>",
        "<defs>",
        *[
            f'<marker id="a-{k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M0,0 L10,5 L0,10 z" fill="{c}"/></marker>'
            for k, c in TONES.items()
        ],
        f'<pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.9" fill="#ffffff" opacity="0.05"/></pattern>',
        "</defs>",
        f'<rect width="{w}" height="{h}" rx="16" fill="{BG}"/>',
        f'<rect width="{w}" height="{h}" rx="16" fill="url(#dots)"/>',
        f'<rect x="0.5" y="0.5" width="{w-1}" height="{h-1}" rx="15.5" fill="none" stroke="{LINE}"/>',
    ]


def text(x, y, s, size=13, fill=TEXT, anchor="middle", weight=400, mono=False, opacity=1):
    fam = MONO if mono else SANS
    return (
        f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-family="{fam}" font-size="{size}" '
        f'font-weight="{weight}" fill="{fill}" opacity="{opacity}">{escape(s)}</text>'
    )


def sequence(name, title, actors, steps, width=1000):
    """actors: [(label, sublabel, tone)]; steps: dicts with
    {"from": i, "to": j, "label": str, "tone": str, "dashed": bool}
    {"note": str, "over": (i, j), "tone": str}
    {"group": str, "start": True/False, "tone": str} brackets a run of steps."""
    n = len(actors)
    pad = 110
    col = (width - 2 * pad) / (n - 1)
    xs = [pad + i * col for i in range(n)]
    top = 74
    head_h = 50
    y = top + head_h + 34
    body = []
    groups = []
    num = 0
    for st in steps:
        if "group" in st:
            if st.get("start"):
                groups.append([st["group"], y - 14, st.get("tone", "brand")])
                y += 14
            else:
                g = groups.pop()
                g.append(y - 8)
                body.insert(0, ("group", g))
                y += 10
            continue
        if "note" in st:
            i, j = st["over"]
            x0, x1 = min(xs[i], xs[j]) - 60, max(xs[i], xs[j]) + 60
            x0, x1 = max(x0, 20), min(x1, width - 20)
            body.append(("note", (x0, y - 6, x1 - x0, 30, st["note"], st.get("tone", "muted"))))
            y += 56
            continue
        num += 1
        body.append(("msg", (st, y, num)))
        y += 48 if st["from"] != st["to"] else 58
    h = int(y + 26)
    out = svg_open(width, h, title)
    out.append(text(28, 40, title, 18, TEXT, "start", 600))
    # lifelines
    for i, (label, sub, tone) in enumerate(actors):
        c = TONES[tone]
        out.append(f'<line x1="{xs[i]}" y1="{top+head_h}" x2="{xs[i]}" y2="{h-18}" stroke="{LINE}" stroke-dasharray="3 5"/>')
        w = 150
        out.append(f'<rect x="{xs[i]-w/2}" y="{top}" width="{w}" height="{head_h}" rx="10" fill="{PANEL}" stroke="{c}" stroke-opacity="0.55"/>')
        out.append(f'<rect x="{xs[i]-w/2+12}" y="{top+head_h/2-3}" width="6" height="6" rx="1.5" fill="{c}"/>')
        out.append(text(xs[i] + 6, top + 22, label, 13, TEXT, weight=600))
        out.append(text(xs[i] + 6, top + 38, sub, 10.5, TEXT3, mono=True))
    for kind, data in body:
        if kind == "group":
            label, y0, tone, y1 = data
            c = TONES[tone]
            out.append(f'<rect x="{pad-92}" y="{y0}" width="{width-2*pad+184}" height="{y1-y0}" rx="10" fill="{c}" fill-opacity="0.05" stroke="{c}" stroke-opacity="0.45" stroke-dasharray="5 4"/>')
            lw = len(label) * 6.6 + 18
            out.append(f'<rect x="{pad-92}" y="{y0-10}" width="{lw}" height="20" rx="6" fill="{BG}" stroke="{c}" stroke-opacity="0.6"/>')
            out.append(text(pad - 92 + lw / 2, y0 + 4, label, 10.5, c, mono=True, weight=500))
        elif kind == "note":
            x, yy, w, hh, s, tone = data
            c = TONES[tone]
            out.append(f'<rect x="{x}" y="{yy}" width="{w}" height="{hh}" rx="8" fill="{PANEL}" stroke="{c}" stroke-opacity="0.5"/>')
            out.append(text(x + w / 2, yy + 19, s, 11.5, TEXT2, mono=True))
        else:
            st, yy, k = data
            c = TONES[st.get("tone", "brand")]
            a, b = xs[st["from"]], xs[st["to"]]
            dash = ' stroke-dasharray="5 4"' if st.get("dashed") else ""
            if a == b:
                right = a < width / 2
                sx = 46 if right else -46
                out.append(f'<path d="M{a},{yy} h{sx} v20 h{-sx + (2 if right else -2)}" fill="none" stroke="{c}" stroke-width="1.6"{dash} marker-end="url(#a-{st.get("tone","brand")})"/>')
                out.append(text(a + (56 if right else -56), yy + 14, st["label"], 12, TEXT, "start" if right else "end", mono=True))
                cx = a - 16 if right else a + 16
            else:
                d = 1 if b > a else -1
                out.append(f'<line x1="{a + 4*d}" y1="{yy}" x2="{b - 4*d}" y2="{yy}" stroke="{c}" stroke-width="1.6"{dash} marker-end="url(#a-{st.get("tone","brand")})"/>')
                out.append(text((a + b) / 2, yy - 8, st["label"], 12, TEXT, mono=True))
                cx = a - 16 if d > 0 else a + 16
            out.append(f'<circle cx="{cx}" cy="{yy}" r="8" fill="{c}" fill-opacity="0.15" stroke="{c}" stroke-opacity="0.6"/>')
            out.append(text(cx, yy + 3.5, str(k), 9.5, c, mono=True, weight=600))
    out.append("</svg>")
    (OUT / f"{name}.svg").write_text("\n".join(out), encoding="utf-8")


def box(x, y, w, h, title, sub, tone="brand", items=()):
    c = TONES[tone]
    o = [
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{PANEL}" stroke="{c}" stroke-opacity="0.55"/>',
        f'<rect x="{x}" y="{y}" width="{w}" height="4" rx="2" fill="{c}" opacity="0.8"/>',
        text(x + 16, y + 28, title, 14, TEXT, "start", 600),
        text(x + 16, y + 46, sub, 10.5, TEXT3, "start", mono=True),
    ]
    for i, it in enumerate(items):
        o.append(text(x + 16, y + 72 + i * 18, "· " + it, 11.5, TEXT2, "start", mono=True))
    return o


def arrow(x1, y1, x2, y2, label="", tone="brand", dashed=False, lx=None, ly=None, anchor="middle"):
    c = TONES[tone]
    dash = ' stroke-dasharray="5 4"' if dashed else ""
    o = [f'<path d="M{x1},{y1} L{x2},{y2}" stroke="{c}" stroke-width="1.6" fill="none"{dash} marker-end="url(#a-{tone})"/>']
    if label:
        tx = lx if lx is not None else (x1 + x2) / 2
        ty = ly if ly is not None else (y1 + y2) / 2 - 8
        w = len(label) * 6.7 + 14
        bx = tx - w / 2 if anchor == "middle" else (tx - 7 if anchor == "start" else tx - w + 7)
        o.append(f'<rect x="{bx}" y="{ty-13}" width="{w}" height="19" rx="5" fill="{BG}" opacity="0.92"/>')
        o.append(text(tx, ty, label, 11, TEXT2, anchor, mono=True))
    return o


def architecture():
    W, H = 1000, 600
    o = svg_open(W, H, "System overview")
    o.append(text(28, 40, "System overview", 18, TEXT, "start", 600))
    o += box(40, 80, 230, 120, "User", "browser · devnet", "muted", ["Privy: email / Google / X", "or Phantom, OKX, …"])
    o += box(385, 80, 230, 120, "Web app", "app-rugo.djyo.tech", "brand", ["markets · borrow · lend", "credit · agent trail"])
    o += box(730, 80, 230, 120, "Agent API", "api-rugo.djyo.tech", "warn", ["/agent-feed.json", "/evidence/<market>.json"])
    # chain
    o.append(f'<rect x="40" y="270" width="720" height="290" rx="14" fill="{BRAND}" fill-opacity="0.04" stroke="{BRAND}" stroke-opacity="0.35" stroke-dasharray="6 5"/>')
    o.append(text(58, 294, "SOLANA DEVNET", 11, BRAND, "start", 600, mono=True))
    o += box(60, 310, 210, 150, "rugo", "lending pool", "brand", ["deposit / withdraw", "borrow / repay", "push_price", "liquidate"])
    o += box(290, 310, 210, 150, "pm-AMM", "prediction market", "yes", ["YES / NO tokens", "swap", "resolve_market"])
    o += box(520, 310, 220, 150, "prediction-credit", "restricted credit", "no", ["open_position", "borrow_credit · trade", "settle · withdraw"])
    o.append(f'<rect x="60" y="478" width="680" height="64" rx="12" fill="{PANEL}" stroke="{LINE}"/>')
    o.append(text(78, 504, "restricted-usdc", 13, TEXT, "start", 600))
    o.append(text(78, 524, "wraps mUSDC so borrowed credit can only buy YES/NO inside one market", 11, TEXT3, "start", mono=True))
    o += box(800, 310, 160, 150, "Market agent", "keeper process", "warn", ["scout · price", "guard · liquidate", "resolve"])
    o += box(800, 478, 160, 64, "CoinGecko", "spot · 30d vol", "muted")
    # arrows
    o += arrow(270, 140, 381, 140, "sign tx", "muted")
    o += arrow(500, 200, 500, 306, "transactions", "brand", lx=500, ly=250)
    o += arrow(726, 140, 619, 140, "feed", "warn", dashed=True)
    o += arrow(880, 306, 880, 204, "writes feed", "warn", lx=880, ly=258)
    o += arrow(880, 476, 880, 464, "", "muted")
    o += arrow(796, 385, 744, 385, "", "warn")
    o.append(text(770, 410, "push", 10, TEXT3, mono=True))
    o.append("</svg>")
    (OUT / "architecture.svg").write_text("\n".join(o), encoding="utf-8")


def pricing():
    W, H = 1000, 330
    o = svg_open(W, H, "Collateral pricing")
    o.append(text(28, 40, "Collateral pricing", 18, TEXT, "start", 600))
    o += box(40, 80, 210, 70, "Pool spot", "pm-AMM YES price", "yes")
    o += box(40, 165, 210, 70, "EMA", "smoothed pool price", "yes")
    o += box(40, 250, 210, 70, "Fair value", "Φ((ln S/K − σ²T/2)/σ√T)", "warn")
    o += box(330, 130, 260, 140, "Collateral price", "conservative", "brand", ["YES = min(spot, EMA, fair)", "NO  = 1 − max(spot, EMA, fair)", "× max LTV (ramps to 0)"])
    o += box(680, 80, 280, 90, "Divergence guard", "|spot − fair| > max_divergence_bps", "no", ["pause new borrows + withdrawals"])
    o += box(680, 200, 280, 90, "Borrow limit", "health = value × liq. threshold ÷ debt", "yes", ["< 1.0 can be liquidated"])
    o += arrow(250, 115, 326, 170, "", "yes")
    o += arrow(250, 200, 326, 200, "", "yes")
    o += arrow(250, 285, 326, 232, "", "warn")
    o += arrow(590, 170, 676, 125, "check", "no", lx=630, ly=138)
    o += arrow(590, 230, 676, 245, "limit", "yes", lx=632, ly=250)
    o.append("</svg>")
    (OUT / "pricing.svg").write_text("\n".join(o), encoding="utf-8")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    architecture()
    pricing()

    sequence(
        "borrow",
        "Borrow and repay",
        [("User", "wallet", "muted"), ("pm-AMM", "market", "yes"), ("rugo", "lending pool", "brand"), ("Agent", "keeper", "warn")],
        [
            {"from": 0, "to": 1, "label": "swap mUSDC → YES", "tone": "yes"},
            {"from": 1, "to": 0, "label": "YES tokens", "tone": "yes", "dashed": True},
            {"from": 0, "to": 2, "label": "deposit_collateral(YES)", "tone": "brand"},
            {"from": 3, "to": 2, "label": "push_price(pool, EMA, fair)", "tone": "warn"},
            {"group": "borrow checks", "start": True, "tone": "brand"},
            {"from": 0, "to": 2, "label": "borrow(amount)", "tone": "brand"},
            {"from": 2, "to": 2, "label": "price fresh · no divergence · ≤ max LTV", "tone": "brand"},
            {"group": "", "start": False},
            {"from": 2, "to": 0, "label": "mUSDC", "tone": "brand", "dashed": True},
            {"note": "interest accrues per second from pool utilization", "over": (0, 2)},
            {"from": 0, "to": 2, "label": "repay(all)", "tone": "brand"},
            {"from": 0, "to": 2, "label": "withdraw_collateral", "tone": "brand"},
            {"from": 2, "to": 0, "label": "YES tokens back", "tone": "yes", "dashed": True},
        ],
    )

    sequence(
        "liquidation",
        "Liquidation (one atomic transaction)",
        [("Agent", "keeper", "warn"), ("rugo", "lending pool", "brand"), ("pm-AMM", "market", "yes"), ("Pool", "lenders", "muted")],
        [
            {"from": 0, "to": 0, "label": "health < 1.0, or loan inside close buffer", "tone": "warn"},
            {"group": "single transaction", "start": True, "tone": "no"},
            {"from": 0, "to": 1, "label": "liquidate(repay, seize)", "tone": "no"},
            {"from": 1, "to": 3, "label": "debt repaid", "tone": "brand", "dashed": True},
            {"from": 1, "to": 0, "label": "collateral + bonus", "tone": "yes", "dashed": True},
            {"from": 0, "to": 2, "label": "swap seized tokens → mUSDC", "tone": "yes"},
            {"from": 2, "to": 0, "label": "mUSDC", "tone": "yes", "dashed": True},
            {"group": "", "start": False},
            {"note": "the agent never holds outcome-token inventory after a liquidation", "over": (0, 2), "tone": "warn"},
        ],
    )

    sequence(
        "resolution",
        "Resolution with public evidence",
        [("Agent", "keeper", "warn"), ("CoinGecko", "market_chart/range", "muted"), ("pm-AMM", "market", "yes"), ("rugo", "lending pool", "brand")],
        [
            {"from": 0, "to": 0, "label": "market passed end_ts", "tone": "warn"},
            {"from": 0, "to": 1, "label": "prices around expiry", "tone": "muted"},
            {"from": 1, "to": 0, "label": "first point ≥ end_ts", "tone": "muted", "dashed": True},
            {"from": 0, "to": 0, "label": "YES if price > strike · evidence JSON · sha256", "tone": "warn"},
            {"group": "single transaction", "start": True, "tone": "yes"},
            {"from": 0, "to": 2, "label": "Memo(sha256) + resolve_market(side)", "tone": "yes"},
            {"group": "", "start": False},
            {"from": 0, "to": 3, "label": "write_off_bad_debt (losing collateral)", "tone": "no"},
            {"note": "evidence served at /evidence/<market>.json — re-hash it, compare to the memo", "over": (0, 3), "tone": "warn"},
        ],
    )

    sequence(
        "credit",
        "Restricted credit lifecycle",
        [("User", "wallet", "muted"), ("prediction-credit", "position PDA", "no"), ("rugo", "lending pool", "brand"), ("pm-AMM", "market", "yes")],
        [
            {"from": 0, "to": 1, "label": "open_position(market, side)", "tone": "no"},
            {"from": 0, "to": 1, "label": "deposit_collateral(YES)", "tone": "no"},
            {"from": 1, "to": 2, "label": "borrow_credit → restricted USDC", "tone": "brand"},
            {"from": 0, "to": 1, "label": "trade(buy YES/NO, min out)", "tone": "no"},
            {"from": 1, "to": 3, "label": "swap inside escrow", "tone": "yes"},
            {"note": "credit can only buy outcome tokens in this one market; sells repay debt first", "over": (1, 3), "tone": "no"},
            {"from": 0, "to": 1, "label": "repay_wallet / repay_credit", "tone": "no"},
            {"from": 0, "to": 1, "label": "withdraw (debt = 0)", "tone": "no"},
            {"from": 1, "to": 0, "label": "collateral + escrow + profit", "tone": "yes", "dashed": True},
            {"note": "after resolution: anyone can settle → settle_resolved_loan pays debt from payouts", "over": (0, 3), "tone": "muted"},
        ],
    )
    print("wrote", sorted(p.name for p in OUT.glob("*.svg")))


if __name__ == "__main__":
    main()
