"""agent-browser from Python: a named session, sign-in with tokens, taps and card queries.

Home Assistant puts the card deep in shadow roots. `DEEP_JS` finds it, so checks
can read the card's own DOM. Taps go through agent-browser's real pointer input,
and typing through its real keystrokes.
"""

from __future__ import annotations

import base64
import json
from pathlib import Path
import subprocess
import time
from typing import Any

SESSION = "petkit-feeder-sim"

# Finds an element in the page and in every shadow root under it.
DEEP_JS = """
const deep = (sel, root = document) => {
  const hit = root.querySelector(sel);
  if (hit) return hit;
  for (const el of root.querySelectorAll('*')) {
    if (el.shadowRoot) { const inner = deep(sel, el.shadowRoot); if (inner) return inner; }
  }
  return null;
};
const deepAll = (sel, root = document, out = []) => {
  out.push(...root.querySelectorAll(sel));
  for (const el of root.querySelectorAll('*')) if (el.shadowRoot) deepAll(sel, el.shadowRoot, out);
  return out;
};
const card = () => deep('petkit-feeder-card');
// The visible text of the card, with its parts in their own shadow roots.
const cardText = () => {
  const c = card();
  if (!c) return '';
  const parts = [];
  const walk = (root) => {
    for (const node of root.querySelectorAll('*')) {
      if (node.shadowRoot) walk(node.shadowRoot);
      for (const child of node.childNodes) if (child.nodeType === 3) parts.push(child.textContent);
    }
  };
  walk(c.shadowRoot);
  return parts.join(' ').replace(/\\s+/g, ' ');
};
// The elements of the card that match, are shown, and have `text` in their text or label.
const cardAll = (sel, text) => deepAll(sel, card().shadowRoot).filter((e) =>
  e.getClientRects().length && (text === null ||
    (e.textContent || '').includes(text) || (e.getAttribute('aria-label') || '') === text));
"""


class BrowserError(Exception):
    """agent-browser failed."""


class Browser:
    """One agent-browser session."""

    def __init__(self, session: str = SESSION, headed: bool = False) -> None:
        self.session = session
        self.headed = headed

    def run(self, *args: str, check: bool = True) -> str:
        command = [
            "agent-browser",
            "--session",
            self.session,
            *(["--headed"] if self.headed else []),
            *args,
        ]
        result = subprocess.run(command, capture_output=True, text=True, timeout=90)
        if check and result.returncode != 0:
            raise BrowserError(
                f"{' '.join(args)}: {result.stderr.strip() or result.stdout.strip()}"
            )
        return result.stdout.strip()

    def eval(self, script: str) -> Any:
        """Run `script` (with the deep query helpers) and return its JSON value."""
        body = f"(async () => {{ {DEEP_JS}\n{script} }})().then(v => JSON.stringify(v ?? null))"
        out = self.run("eval", "-b", base64.b64encode(body.encode()).decode())
        value = json.loads(out)
        return json.loads(value) if isinstance(value, str) else value

    def open(self, url: str) -> None:
        self.run("open", url)

    def viewport(self, width: int, height: int, scale: int = 2) -> None:
        self.run("set", "viewport", str(width), str(height), str(scale))

    def sign_in(self, url: str, tokens: dict[str, Any]) -> None:
        """Put the tokens where the frontend keeps them, as after a login."""
        self.open(f"{url}/auth/authorize")
        self.eval(
            f"localStorage.setItem('hassTokens', {json.dumps(json.dumps(tokens))}); return true;"
        )

    def theme(self, dark: bool) -> None:
        value = json.dumps(json.dumps({"theme": "default", "dark": dark}))
        self.eval(f"localStorage.setItem('selectedTheme', {value}); return true;")

    def screenshot(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.run("screenshot", str(path))

    def wait_for(self, script: str, timeout: float = 30, what: str = "") -> Any:
        """Poll `script` until it returns a truthy value."""
        deadline = time.monotonic() + timeout
        last: Any = None
        while time.monotonic() < deadline:
            try:
                last = self.eval(script)
            except BrowserError as err:
                last = str(err)
            else:
                if last:
                    return last
            time.sleep(0.4)
        raise TimeoutError(f"Timed out waiting for {what or script}: last value {last!r}")

    def point(self, selector: str, text: str | None = None, nth: int = 0) -> tuple[int, int]:
        """The centre of a card element, scrolled into view."""
        box = self.wait_for(
            f"""
            const el = cardAll({json.dumps(selector)}, {json.dumps(text)})[{nth}];
            if (!el || el.disabled) return null;
            el.scrollIntoView({{block: 'center'}});
            const r = el.getBoundingClientRect();
            return {{x: r.x + r.width / 2, y: r.y + r.height / 2}};
            """,
            what=f"{selector} {text or ''}".strip(),
        )
        return round(box["x"]), round(box["y"])

    def click_card(self, selector: str, text: str | None = None, nth: int = 0) -> None:
        """Tap an element of the card, with a real pointer, at its centre.

        `text` matches the element's text or its whole aria-label.
        """
        x, y = self.point(selector, text, nth)
        self.run("mouse", "move", str(x), str(y))
        self.run("mouse", "down")
        self.run("mouse", "up")

    def double_tap(self, selector: str, text: str | None = None, gap: float = 0.08) -> None:
        """Two taps on the same spot, `gap` seconds apart."""
        x, y = self.point(selector, text)
        self.run("mouse", "move", str(x), str(y))
        for n in range(2):
            self.run("mouse", "down")
            self.run("mouse", "up")
            if n == 0:
                time.sleep(gap)

    def type_text(self, text: str) -> None:
        """Type into the focused field with real keystrokes."""
        self.run("press", "Control+a")
        self.run("keyboard", "type", text)

    def card_text(self) -> str:
        return self.eval("return cardText();")

    def close(self) -> None:
        self.run("close", check=False)
