"""Rep phases from the bar height signal: TOP -> PULL -> BOTTOM -> RETURN -> TOP."""
TOP, PULL, BOTTOM, RETURN = "top", "pull", "bottom", "return"
PHASES = [PULL, BOTTOM, RETURN, TOP]


class RepCounter:
    """h: bar height vs shoulders (cm, + = above). v: its speed (m/s, + = going up)."""

    def __init__(self, min_rom_cm=15.0, v_move=0.06, v_still=0.03, top_frac=0.25):
        self.min_rom, self.v_move, self.v_still, self.top_frac = min_rom_cm, v_move, v_still, top_frac
        self.phase, self.top_h, self.bottom_h = TOP, None, None
        self.t_pull = self.t_bottom = self.t_return = None
        self.reps = 0

    def update(self, h, v, t):
        """Returns a list of events: pull_start, bottom, return_start, rep_done, abort."""
        ev = []
        if self.phase == TOP:
            self.top_h = h if self.top_h is None else max(self.top_h, h)
            if v < -self.v_move and h < self.top_h - 3:
                self.phase, self.t_pull, self.bottom_h = PULL, t, h
                ev.append("pull_start")
        elif self.phase == PULL:
            self.bottom_h = min(self.bottom_h, h)
            if v > -self.v_still:
                if self.top_h - self.bottom_h >= self.min_rom:
                    self.phase, self.t_bottom = BOTTOM, t
                    ev.append("bottom")
                elif v > self.v_move:                      # partial pull, not a rep
                    self.phase, self.top_h = TOP, h
                    ev.append("abort")
        elif self.phase == BOTTOM:
            self.bottom_h = min(self.bottom_h, h)
            if v > self.v_move and h > self.bottom_h + 2:
                self.phase, self.t_return = RETURN, t
                ev.append("return_start")
            elif v < -self.v_move and h < self.bottom_h - 1:  # still going down
                self.phase = PULL
        elif self.phase == RETURN:
            done_h = self.top_h - self.top_frac * (self.top_h - self.bottom_h)
            if h >= done_h and (v < self.v_still):
                self.reps += 1
                ev.append("rep_done")
                self.phase, self.top_h = TOP, h
                if v < -self.v_move:                       # next pull already started
                    self.phase, self.t_pull, self.bottom_h = PULL, t, h
                    ev.append("pull_start")
        return ev

    def timings(self, t_end):
        """Pull, hold and return times (s) of the rep just finished at t_end."""
        return (self.t_bottom - self.t_pull, self.t_return - self.t_bottom, t_end - self.t_return)
