from hand_board.state_machine import DRAGGING, HOVER, IDLE, Event, Interaction


def run(seq, inter=None, dt=1 / 30):
    """seq: list of (gesture, (x, y)) or None. Returns (labels, interaction)."""
    inter = inter or Interaction(screen_w=1920)
    t, labels = 0.0, []
    for item in seq:
        t += dt
        g, pos = item if item is not None else (None, None)
        labels += [e.label for e in inter.update(g, pos, t)]
    return labels, inter


def still(g, n, pos=(500.0, 500.0)):
    return [(g, pos)] * n


def moving(g, n, start, step):
    return [(g, (start[0] + step[0] * i, start[1] + step[1] * i)) for i in range(n)]


# --- ported from the step-1 prototype tests --------------------------------------
def test_short_pinch_is_one_click():
    labels, _ = run(still("POINT", 4) + still("PINCH", 4) + still("POINT", 4))
    assert labels.count("CLICK") == 1


def test_pinch_and_move_is_drag():
    labels, _ = run(still("POINT", 4) + moving("PINCH", 10, (500, 500), (10, 0)) + still("POINT", 4, (600, 500)))
    assert [e for e in labels if e.startswith("drag_")] == ["drag_start", "drag_end"]
    assert "CLICK" not in labels


# --- new -------------------------------------------------------------------------
def test_click_uses_press_position():
    inter = Interaction()
    t, events = 0.0, []
    for g, pos in still("POINT", 4) + still("PINCH", 4, (510, 505)) + still("POINT", 4, (512, 506)):
        t += 1 / 30
        events += inter.update(g, pos, t)
    click = [e for e in events if e.kind == "click"][0]
    assert click.pos == (510, 505)


def test_long_pinch_without_moving_is_not_a_click():
    labels, _ = run(still("POINT", 4) + still("PINCH", 25) + still("POINT", 4))   # ~800 ms
    assert "CLICK" not in labels and "drag_start" not in labels


def test_too_short_pinch_is_not_a_click():
    labels, _ = run(still("POINT", 6) + still("PINCH", 3) + still("POINT", 6), dt=1 / 60)   # 50 ms
    assert "CLICK" not in labels


def test_single_noisy_frame_does_not_click():
    labels, _ = run(still("POINT", 5) + still("PINCH", 1) + still("POINT", 5) + still("PINCH", 2) + still("POINT", 5))
    assert labels == ["move"] * len([x for x in labels if x == "move"])


def test_double_click():
    seq = still("POINT", 4)
    for _ in range(2):
        seq += still("PINCH", 5) + still("POINT", 3)
    labels, _ = run(seq + still("POINT", 3))
    assert [l for l in labels if "CLICK" in l] == ["CLICK", "DOUBLE_CLICK"]


def test_two_slow_clicks_are_not_a_double_click():
    seq = still("POINT", 4) + still("PINCH", 5) + still("POINT", 20) + still("PINCH", 5) + still("POINT", 4)
    labels, _ = run(seq)
    assert [l for l in labels if "CLICK" in l] == ["CLICK", "CLICK"]


def test_scroll_40px_per_notch():
    labels, _ = run(still("TWO", 4, (500, 500)) + moving("TWO", 21, (500, 500), (0, -10)))  # up 200 px
    assert sum(int(l.split()[1]) for l in labels if l.startswith("scroll")) == 5
    labels, _ = run(still("TWO", 4, (500, 500)) + moving("TWO", 13, (500, 500), (0, 10)))   # down 120 px
    assert sum(int(l.split()[1]) for l in labels if l.startswith("scroll")) == -3


def test_swipe_right_and_left_with_cooldown():
    fast_right = moving("OPEN", 10, (200, 500), (150, 0))       # 4500 px/s = 2.3 widths/s
    labels, _ = run(still("OPEN", 4, (200, 500)) + fast_right)
    assert labels.count("SWIPE_RIGHT") == 1                     # cooldown: only one
    labels, _ = run(still("OPEN", 4, (1700, 500)) + moving("OPEN", 10, (1700, 500), (-150, 0)))
    assert labels.count("SWIPE_LEFT") == 1


def test_slow_open_move_is_not_a_swipe():
    labels, _ = run(still("OPEN", 4, (200, 500)) + moving("OPEN", 30, (200, 500), (20, 0)))
    assert not any(l.startswith("SWIPE") for l in labels)


def test_gesture_change_jump_is_not_a_swipe_or_scroll():
    seq = still("TWO", 6, (1500, 300)) + still("OPEN", 6, (200, 800))
    labels, _ = run(seq)
    assert not any(l.startswith(("SWIPE", "scroll")) for l in labels)


def test_open_hold_toggles_control_once():
    labels, _ = run(still("OPEN", 75))                         # 2.5 s
    assert labels.count("TOGGLE_CONTROL") == 1
    labels, _ = run(moving("OPEN", 75, (500, 500), (3, 0)))   # drifting hand: no toggle
    assert "TOGGLE_CONTROL" not in labels


def test_fist_freezes_cursor():
    labels, inter = run(still("POINT", 4) + moving("FIST", 10, (500, 500), (20, 0)))
    # POINT is stable from frame 3: frames 3-4, then 2 lag frames before FIST is stable;
    # the 8 FIST frames after that never move the cursor.
    assert labels.count("move") == 4
    assert inter.gesture == "FIST"


def test_hand_lost_ends_drag_and_goes_idle():
    labels, inter = run(still("POINT", 4) + moving("PINCH", 10, (500, 500), (10, 0)) + [None])
    assert labels[-1] == "drag_end"
    assert inter.state == IDLE and inter.gesture is None


def test_states():
    _, inter = run(still("POINT", 4))
    assert inter.state == HOVER
    _, inter = run(still("POINT", 4) + moving("PINCH", 10, (500, 500), (10, 0)))
    assert inter.state == DRAGGING


def test_event_labels():
    assert Event("scroll", amount=-2).label == "scroll -2"
    assert Event("click", count=2).label == "DOUBLE_CLICK"
