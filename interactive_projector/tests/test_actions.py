from hand_board.actions import Actions
from hand_board.state_machine import Event


class FakeMouse:
    def __init__(self):
        self.position, self.log = (0, 0), []

    def click(self, button, n):
        self.log.append(("click", button, n, self.position))

    def press(self, button):
        self.log.append(("press", button, self.position))

    def release(self, button):
        self.log.append(("release", button, self.position))

    def scroll(self, dx, dy):
        self.log.append(("scroll", dy))


class FakeKeyboard:
    def __init__(self):
        self.log = []

    def tap(self, key):
        self.log.append(str(key))


def make(**kw):
    m, k = FakeMouse(), FakeKeyboard()
    return Actions(mouse=m, keyboard=k, **kw), m, k


def test_off_by_default_sends_nothing():
    a, m, k = make()
    assert a.enabled is False
    a.apply([Event("move", (10, 10)), Event("click", (10, 10)), Event("swipe_right")])
    assert m.log == [] and k.log == [] and m.position == (0, 0)


def test_events_when_enabled():
    a, m, k = make()
    a.set_enabled(True)
    a.apply([Event("move", (10.4, 20.6)), Event("click", (30, 40)), Event("scroll", amount=-2),
             Event("swipe_right"), Event("swipe_left")])
    assert m.log[0] == ("click", m.log[0][1], 1, (30, 40))
    assert ("scroll", -2) in m.log
    assert [s.split(".")[-1] for s in k.log] == ["right", "left"]


def test_drag_sequence():
    a, m, _ = make(enabled=True)
    a.apply([Event("drag_start", (1, 1)), Event("drag", (5, 5)), Event("drag_end", (9, 9))])
    assert [e[0] for e in m.log] == ["press", "release"]
    assert m.log[0][-1] == (1, 1) and m.log[1][-1] == (9, 9)


def test_disabling_mid_drag_releases_button():
    a, m, _ = make(enabled=True)
    a.apply([Event("drag_start", (1, 1))])
    a.set_enabled(False)
    assert m.log[-1][0] == "release"


def test_toggle_event_and_demo_lock():
    a, _, _ = make()
    a.apply([Event("toggle_control")])
    assert a.enabled
    a.apply([Event("toggle_control")])
    assert not a.enabled
    demo, m, _ = make(available=False)
    demo.apply([Event("toggle_control"), Event("click", (5, 5))])
    assert not demo.enabled and m.log == []


def test_remapped_table():
    a, _, k = make(table={"swipe_right": "key:page_down", "click": "none"}, enabled=True)
    a.apply([Event("swipe_right"), Event("click", (1, 1))])
    assert [s.split(".")[-1] for s in k.log] == ["page_down"]
    assert a.sent == [("key:page_down", "swipe_right")]
