# IBH – Bridge Helper

Small userscripts that show hand-evaluation figures at the table. There is one script per site:

| Site | Script | Status |
|---|---|---|
| [play.intobridge.com](https://play.intobridge.com) | [`intobridge-helper.user.js`](intobridge-helper.user.js) | working (v0.5) |
| [Bridge Base Online](https://www.bridgebase.com) | [`bridgebase-helper.user.js`](bridgebase-helper.user.js) | **beta** (v0.7), see [BBO](#bbo-beta) below |

Both show, for your own hand and for dummy:

- **HCP** (4-3-2-1 high-card points)
- **Shape** in spade-heart-diamond-club order, each digit in its suit colour (e.g. `2542`)
- **Losers**, either **LTC** (standard Losing Trick Count) or **NLTC** (New Losing Trick Count), switchable with one click

Dummy appears as soon as it is face-up. The IntoBridge panel is described first; the BBO script follows the same idea and is covered in its own section.

```
 ┌────────────────────────┐ ┌────────────────────────┐ ┌──────┐
 │ Dummy 11 HCP · 6 L     │ │ You 12 HCP · 7 L       │ │ LTC  │
 │ 3316                   │ │ 2542                   │ │ NLTC │
 └────────────────────────┘ └────────────────────────┘ └──────┘
```

> **Unofficial.** IBH is an independent hobby project. It is not made by, affiliated with or endorsed by IntoBridge or Bridge Base Online.

## Install (about two minutes)

### 1. Get a userscript manager

Install **Tampermonkey** (free) for your browser:

| Browser | Where |
|---|---|
| Chrome | Chrome Web Store, search "Tampermonkey" |
| Microsoft Edge | Edge Add-ons store, search "Tampermonkey" |
| Firefox | addons.mozilla.org, search "Tampermonkey" |
| Safari / other | see <https://www.tampermonkey.net> |

If scripts do not run after installing, open your browser's extensions page, click **Details** on Tampermonkey and switch on **Allow User Scripts** (newer Chrome/Edge) or **Developer mode** (older versions).

### 2. Install IBH

**One click:** open the link below. Tampermonkey shows an install page; click **Install**.

<https://raw.githubusercontent.com/dbx64/IBH/main/intobridge-helper.user.js>

Tampermonkey will then also pick up new versions automatically.

**Manual (copy and paste):** open [`intobridge-helper.user.js`](intobridge-helper.user.js), copy everything, click the Tampermonkey icon → **Create a new script**, select all (Ctrl+A), paste, and save (Ctrl+S).

### 3. Play

Open <https://play.intobridge.com> and sit at a table (a robot table is fine for trying it). When your hand is dealt, the panel appears at the top right.

## Using it

| Action | What it does |
|---|---|
| **Click LTC / NLTC** (button at the far right of the panel) | Switch how losers are counted, for your hand and dummy. Your choice is remembered. |
| **Drag** the panel sideways | Move it, for example off the site's menu. The position is remembered. |
| **Double-click** the panel | Put it back at the right edge. |
| **Alt + H** | Hide or show the panel. |

The panel shows **you** at the far right, with **dummy** to the left of you once dummy is face-up. The numbers stay fixed while cards are played, and the panel disappears when the deal is over or when you leave the table.

### The two loser counts

**LTC (standard Losing Trick Count)** looks at the top three cards of each suit. An ace is never a loser; a king is not a loser in a suit of two or more cards; a queen is not a loser in a suit of three or more cards. Every other card is a loser, to a maximum of three per suit. A void counts zero.

**NLTC (New Losing Trick Count)**, introduced by Johannes Koelman in *The Bridge World* (May 2003), counts half-losers. Looking at the top three cards of each suit:

- a missing **ace** counts **1.5** losers (suit of at least 1 card),
- a missing **king** counts **1.0** loser (suit of at least 2 cards),
- a missing **queen** counts **0.5** loser (suit of at least 3 cards),
- a void counts 0.

So `Axx` is 1.5, `Kxx` is 2 and `Qxx` is 2.5, where standard LTC calls all three 2. The script reproduces the published tables for both methods (see `test/`).

As usual, losing-trick counts are meant for hands with a known trump fit; use the numbers as a quick aid, not as a verdict.

## BBO (beta)

`bridgebase-helper.user.js` does the same for [Bridge Base Online](https://www.bridgebase.com) (the web version at `www.bridgebase.com/v3/`).

**Install:** open <https://raw.githubusercontent.com/dbx64/IBH/main/bridgebase-helper.user.js> with Tampermonkey installed, or paste the file into a new script as described above.

**Where the boxes go.** The boxes sit inside the grey name bars, sized to the bar height:

- **Your hand** (one line: HCP, losers, shape, then the LTC / NLTC switch): in your own bar, at the right end, clear of your name and the rating badge. There is no "You" label, the box is in your own bar.
- **Dummy when you are declarer** (dummy straight across): in the dummy's grey bar at the top, at the right end.
- **Dummy when you defend** (dummy to your left or right): a small one-line stripe just under that player's bar, lined up with the bar's outer edge.

You can drag each box; the position is remembered per spot. Double-click puts a box back, Alt+H hides them. Click LTC / NLTC to switch the loser count.

**Resizing and side panels.** When the table changes size (History or People pane, split screen, window resize) the cards glide to new places for about a second. During that time IBH keeps what it already knows instead of re-reading the cards, and "deal over" only counts when it holds for a moment.

**After the deal.** The numbers stay on screen when the last card is played and are replaced when your 13 cards of the next board arrive.

**Joining a deal in progress.** If you open a table after cards have been played, the boxes can only count the cards that are left, and are marked with a `*` (for example `8·3L*` for you, `Dummy*` for dummy). A hand seen from the deal onward has no star.

**How it works.** BBO keeps all cards of the table in one flat list of page elements, each with rank and suit as text. IBH works out whose hand a card belongs to from its position on screen: your seat is always at the bottom, the cards nearest to it are yours, and any other face-up cards that are not part of the current trick are dummy. Cards in the middle of the table are ignored.

**Beta limits.** Tested on live BBO tables for your own hand and on simulated tables for dummy and for switching layouts. Dummy on a live table, and every layout BBO offers on phones and tablets, have not been checked yet. Please [open an issue](https://github.com/dbx64/IBH/issues) with a screenshot if something is off. In the browser console, `IBH_debug()` prints what the script currently sees, which helps with bug reports.

## Fair play and privacy

- IBH only does arithmetic on cards **that are already visible to you** (your hand, and dummy once it is face-up). It does not read hidden hands, play for you or change anything in the game.
- It makes **no network requests** and sends nothing anywhere. It stores small settings (panel position and LTC/NLTC choice) in your browser's local storage.
- Please check the rules of the site and of the event before using add-ons, especially in rated or tournament play. Use is at your own responsibility.

## Troubleshooting

- **Nothing appears.** Check that Tampermonkey is enabled, that IBH is switched on in its dashboard, and (Chrome/Edge) that "Allow User Scripts" is on. Reload the IntoBridge tab.
- **Panel covers something.** Drag it sideways, or press Alt+H.
- **Numbers look wrong or it stopped working after a site update.** IBH reads the page's card elements, so a redesign on IntoBridge's side can break it. Please [open an issue](https://github.com/dbx64/IBH/issues) and say what you see.
- **Two copies of the script.** If you tried an earlier test version, delete the old entry in the Tampermonkey dashboard.

## How it works (for the curious)

IntoBridge draws the table as ordinary web-page elements and labels every card with an id such as `SA` or `HQ`. IBH watches your seat (`bottom-seat`) and the other visible hands (`top-seat`, or the side hands), reads those ids, and calculates HCP, shape and losers. A new deal is recognised when your seat shows a different set of 13 cards; the deal is treated as finished when all hands are revealed or you have played your last card.

## Development

```
npm install
npm test
```

`test/simulate-bbo.js` checks the BBO script on simulated tables (card positions are supplied by hand, since jsdom has no layout): own hand, dummy across / left / right with the exact box positions, dummy with a trick on the table, cards still moving, joining mid-deal, switching layout, a side panel opening while the cards glide, the extra bars of the History pane, a card in the middle of the table, a dummy that must not be re-read, numbers staying after the deal and giving way to the next one.

`test/simulate.js` runs the IntoBridge script in a simulated page (jsdom) through a whole deal: lobby, bidding, dummy down, cards played, end-of-deal reveal and a new deal; it also checks every holding in the published LTC and NLTC tables, the LTC/NLTC button and dragging.

## Changelog

**BBO script**

- **0.7**: one-line box without the "You" label; numbers stay until the next board is dealt; dummy detection reworked (cards lying in the middle of the table never count, dummy is only read once its face-up cards stay the same for a moment, and once all 13 are read they stay fixed).
- **0.6.1**: ignores the name bars of the little deal diagram in the History pane (they were taken for your seat, which moved the panel next to the chat and hid it).
- **0.6**: boxes sit inside the grey name bars and are sized to the bar height; dummy goes in its own bar (across) or in a stripe under the left / right bar; the table is re-read regularly and after a resize; cards that are still gliding after a layout change (for example a side panel opening) no longer end the deal.
- **0.5**: keeps its numbers and returns when you switch layouts; remembers a dragged position per layout.
- **0.4**: larger boxes in the full-screen layout.
- **0.3**: fixes a false "deal over" that hid the panel; marks partial hands with `*`.
- **0.2**: scales with the table; placed from the Claim button or, when that is hidden, from the menu button.
- **0.1**: first version (HCP, shape, LTC/NLTC for your hand and dummy).

**IntoBridge script**

- **0.5**: LTC / NLTC switch button.
- **0.4**: only you + one dummy; clears after the deal and in the lobby; draggable.
- **0.3**: reads dummy when it sits to the left or right.
- **0.2**: larger panel, shape in S-H-D-C order, "Dummy" label.
- **0.1**: first version (HCP, shape, losers for your own hand).

## License

[MIT](LICENSE)
