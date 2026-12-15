"""Events -> real mouse and keyboard (pynput). Control is OFF by default.

While control is off nothing is sent to the OS. Key M (or holding an OPEN hand 1.5 s)
toggles it. Tests pass fake mouse/keyboard objects and never inject real input.
"""
ACTION_NAMES = ("move", "left_click", "right_click", "mouse_down", "mouse_up", "scroll",
                "toggle_control", "none")


class Actions:
    def __init__(self, table=None, enabled=False, available=True, mouse=None, keyboard=None):
        from .config import load_config
        self.table = dict(table if table is not None else load_config()["actions"])
        self.available = available          # False in --demo: control can never turn on
        self.enabled = False
        self._mouse, self._keyboard = mouse, keyboard
        self._button_down = False
        self.sent = []                      # log of what was sent (for display and tests)
        if enabled:
            self.set_enabled(True)

    # -- backend -------------------------------------------------------------
    def _backend(self):
        if self._mouse is None or self._keyboard is None:
            try:
                from pynput import keyboard, mouse
                self._mouse = self._mouse or mouse.Controller()
                self._keyboard = self._keyboard or keyboard.Controller()
            except Exception as exc:        # pynput missing or no display
                print(f"[actions] mouse control unavailable: {exc}")
                return False
        return True

    @staticmethod
    def _button():
        try:
            from pynput.mouse import Button
            return Button.left, Button.right
        except Exception:
            return "left", "right"

    @staticmethod
    def _key(name):
        try:
            from pynput.keyboard import Key
            return getattr(Key, name, name)
        except Exception:
            return name

    # -- control on/off --------------------------------------------------------
    def set_enabled(self, on):
        on = bool(on) and self.available
        if on and not self._backend():
            on = False
        if not on and self.enabled and self._button_down:
            self._mouse.release(self._button()[0])   # never leave the button pressed
            self._button_down = False
        self.enabled = on
        return on

    def toggle(self):
        return self.set_enabled(not self.enabled)

    # -- events ----------------------------------------------------------------
    def apply(self, events):
        for ev in events:
            action = self.table.get(ev.kind, "none")
            if action == "toggle_control":
                state = self.toggle()
                note = "" if self.available else " (disabled in demo)"
                print(f"[actions] control {'ON' if state else 'off'}{note}")
                continue
            if self.enabled and action != "none":
                self._send(action, ev)

    def _send(self, action, ev):
        m = self._mouse
        left, right = self._button()
        if ev.pos is not None and action in ("move", "left_click", "right_click", "mouse_down", "mouse_up"):
            m.position = (int(round(ev.pos[0])), int(round(ev.pos[1])))
        if action == "left_click":
            m.click(left, 1)
        elif action == "right_click":
            m.click(right, 1)
        elif action == "mouse_down":
            m.press(left)
            self._button_down = True
        elif action == "mouse_up":
            if self._button_down:
                m.release(left)
            self._button_down = False
        elif action == "scroll":
            m.scroll(0, ev.amount)
        elif action.startswith("key:"):
            self._keyboard.tap(self._key(action[4:]))
        self.sent.append((action, ev.kind))
