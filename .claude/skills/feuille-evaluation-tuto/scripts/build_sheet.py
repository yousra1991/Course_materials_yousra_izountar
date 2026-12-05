#!/usr/bin/env python3
"""Build an evaluation workbook: one Tuto page + one Lab page per group.

Usage
-----
  python3 build_sheet.py --module "HCI" --out HCI_evaluation.xlsx \
      --groups G1 G2 G3 G4 G5 [--students students.csv] [--blank-rows 40]

--students: the university .xlsx export as is (header row with Matricule, Nom,
Prénom, Groupe = "Groupe 1"...), or a CSV (UTF-8, ; or , separated):
  groupe,matricule,nom,prenom
  G1,212131234567,BENALI,Amina
  ...
Students whose "groupe" is not in --groups are reported and skipped.
Without --students, every page gets --blank-rows empty lines to fill later.

All marks are live formulas, so the file works the same in Excel,
LibreOffice and Google Sheets (File > Import or Drive upload with conversion).
"""
import argparse
import csv
import sys
from collections import OrderedDict

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation

# ---- grading rules (change here if the barème changes) --------------------
N_SESSIONS = 10          # tuto weeks
PRESENCE_MAX = 1.5
PENALTY_PER_ABS = 0.25
MAX_ABS = 3              # more than this -> présence = 0
PARTICIPATION_MAX = 2
VIDEO_MAX = 1.5
TEST_MAX = 15
N_REPORTS = 6
REPORTS_MAX = 5
FIGMA_MAX = 5
EXAM_TP_MAX = 10
# ---------------------------------------------------------------------------

FIRST = 5  # first student row
HEAD = FIRST - 1

thin = Side(style="thin", color="999999")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
H_FILL = PatternFill("solid", fgColor="1F4E78")
H_FONT = Font(bold=True, color="FFFFFF")
CALC_FILL = PatternFill("solid", fgColor="EAF1FB")
FINAL_FILL = PatternFill("solid", fgColor="FFF2CC")
RED = PatternFill("solid", fgColor="F8CBAD")
GREEN = PatternFill("solid", fgColor="C6EFCE")


def norm_group(g):
    g = str(g or "").upper().replace("GROUPE", "G").replace("GROUP", "G").replace(" ", "")
    if g.isdigit():
        g = "G" + g
    return g


def iter_rows(path):
    """Yield dicts with lower-case keys from a CSV or from a university .xlsx export
    (title lines first, header row containing Matricule/Nom/Prénom/Groupe)."""
    if path.lower().endswith((".xlsx", ".xlsm")):
        from openpyxl import load_workbook
        ws = load_workbook(path, data_only=True, read_only=True).worksheets[0]
        keys = None
        for row in ws.iter_rows(values_only=True):
            cells = [str(c).strip() if c is not None else "" for c in row]
            low = [c.lower() for c in cells]
            if keys is None:
                if "nom" in low and any(k.startswith("groupe") for k in low):
                    keys = [k.replace("é", "e") for k in low]
                continue
            if any(cells):
                yield dict(zip(keys, cells))
        return
    with open(path, encoding="utf-8-sig", newline="") as f:
        sample = f.read(4096)
        f.seek(0)
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
        for row in csv.DictReader(f, dialect=dialect):
            yield {k.strip().lower().replace("é", "e"): (v or "").strip() for k, v in row.items() if k}


def read_students(path, groups):
    by_group = OrderedDict((g, []) for g in groups)
    skipped = []
    for row in iter_rows(path):
        if not row.get("nom"):
            continue
        g = norm_group(row.get("groupe") or row.get("group"))
        if g in by_group:
            by_group[g].append(row)        # keep the official list order
        else:
            skipped.append(row)
    return by_group, skipped


def header(ws, title, subtitle, cols, widths):
    last = L(len(cols))
    ws.merge_cells(f"A1:{last}1")
    ws["A1"] = title
    ws["A1"].font = Font(bold=True, size=14, color="1F4E78")
    ws.merge_cells(f"A2:{last}2")
    ws["A2"] = subtitle
    ws["A2"].font = Font(italic=True, size=9, color="555555")
    ws["A2"].alignment = Alignment(wrap_text=True)
    ws.row_dimensions[2].height = 30
    for i, (name, w) in enumerate(zip(cols, widths), start=1):
        c = ws.cell(row=HEAD, column=i, value=name)
        c.fill, c.font, c.alignment, c.border = H_FILL, H_FONT, CENTER, BORDER
        ws.column_dimensions[L(i)].width = w
    ws.row_dimensions[HEAD].height = 32
    ws.freeze_panes = ws.cell(row=FIRST, column=5)
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_title_rows = f"{HEAD}:{HEAD}"


def identity(ws, r, n, st):
    ws.cell(row=r, column=1, value=n)
    ws.cell(row=r, column=2, value=st.get("matricule", "") if st else None)
    ws.cell(row=r, column=3, value=st.get("nom", "").upper() if st else None)
    ws.cell(row=r, column=4, value=st.get("prenom", "") if st else None)


def number_dv(ws, col, maxv, last):
    dv = DataValidation(type="decimal", operator="between", formula1="0",
                        formula2=str(maxv), allow_blank=True, showErrorMessage=True,
                        errorTitle="Note invalide", error=f"Entrer une note entre 0 et {maxv}")
    ws.add_data_validation(dv)
    dv.add(f"{col}{FIRST}:{col}{last}")


def style_rows(ws, ncols, last, calc_cols, final_col):
    for r in range(FIRST, last + 1):
        for c in range(1, ncols + 1):
            cell = ws.cell(row=r, column=c)
            cell.border = BORDER
            if c >= 5:
                cell.alignment = CENTER
            if c in calc_cols:
                cell.fill = CALC_FILL
            if c == final_col:
                cell.fill = FINAL_FILL
                cell.font = Font(bold=True)


def tuto_sheet(wb, module, g, students, blank):
    ws = wb.create_sheet(f"{g} Tuto")
    s_cols = [f"S{i}" for i in range(1, N_SESSIONS + 1)]
    cols = ["N°", "Matricule", "Nom", "Prénom", *s_cols, "Nb absences",
            f"Présence /{PRESENCE_MAX}", f"Participation /{PARTICIPATION_MAX}",
            f"Vidéo /{VIDEO_MAX}", f"Test /{TEST_MAX}", "Note CC /20"]
    widths = [5, 16, 20, 18] + [5] * N_SESSIONS + [10, 10, 12, 9, 9, 11]
    header(ws, f"{module} — Groupe {g} — Tuto — Évaluation continue",
           f"Présence : P = présent, A = absent. Présence /{PRESENCE_MAX} = {PRESENCE_MAX} − "
           f"{PENALTY_PER_ABS} × nb absences ; plus de {MAX_ABS} absences → 0. "
           f"Note CC = présence + participation + vidéo + test (/20).", cols, widths)
    sa, sb = L(5), L(4 + N_SESSIONS)                       # session range
    c_abs, c_pre, c_par, c_vid, c_tst, c_fin = (L(4 + N_SESSIONS + i) for i in range(1, 7))
    rows = students or [None] * blank
    last = FIRST + max(len(rows), 1) - 1
    for i, st in enumerate(rows):
        r = FIRST + i
        identity(ws, r, i + 1, st)
        ws[f"{c_abs}{r}"] = f'=IF($C{r}="","",COUNTIF({sa}{r}:{sb}{r},"A"))'
        ws[f"{c_pre}{r}"] = (f'=IF($C{r}="","",IF({c_abs}{r}>{MAX_ABS},0,'
                             f'MAX(0,{PRESENCE_MAX}-{PENALTY_PER_ABS}*{c_abs}{r})))')
        ws[f"{c_fin}{r}"] = (f'=IF($C{r}="","",ROUND({c_pre}{r}+N({c_par}{r})+N({c_vid}{r})'
                             f'+N({c_tst}{r}),2))')
    dv = DataValidation(type="list", formula1='"P,A"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"{sa}{FIRST}:{sb}{last}")
    for col, mx in ((c_par, PARTICIPATION_MAX), (c_vid, VIDEO_MAX), (c_tst, TEST_MAX)):
        number_dv(ws, col, mx, last)
    rng = f"{sa}{FIRST}:{sb}{last}"
    ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"A"'], fill=RED))
    ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"P"'], fill=GREEN))
    ws.conditional_formatting.add(f"{c_abs}{FIRST}:{c_abs}{last}",
                                  FormulaRule(formula=[f'AND({c_abs}{FIRST}<>"",{c_abs}{FIRST}>{MAX_ABS})'],
                                              fill=RED, font=Font(bold=True, color="9C0006")))
    ncols = len(cols)
    style_rows(ws, ncols, last, {ncols - 5, ncols - 4}, ncols)
    return ws


def lab_sheet(wb, module, g, students, blank):
    ws = wb.create_sheet(f"{g} Lab")
    r_cols = [f"Rapport {i}" for i in range(1, N_REPORTS + 1)]
    cols = ["N°", "Matricule", "Nom", "Prénom", *r_cols, "Nb rendus",
            f"Note rapports /{REPORTS_MAX}", f"Projet Figma /{FIGMA_MAX}",
            f"Examen TP /{EXAM_TP_MAX}", "Note TP /20"]
    widths = [5, 16, 20, 18] + [9] * N_REPORTS + [9, 11, 11, 11, 11]
    header(ws, f"{module} — Groupe {g} — Lab (TP) — Évaluation",
           f"Rapports : Rendu / Non rendu. Note rapports /{REPORTS_MAX} = nb rendus ÷ {N_REPORTS} × "
           f"{REPORTS_MAX}. Note TP = rapports + projet Figma + examen TP (/20).", cols, widths)
    ra, rb = L(5), L(4 + N_REPORTS)
    c_nb, c_rep, c_fig, c_exa, c_fin = (L(4 + N_REPORTS + i) for i in range(1, 6))
    rows = students or [None] * blank
    last = FIRST + max(len(rows), 1) - 1
    for i, st in enumerate(rows):
        r = FIRST + i
        identity(ws, r, i + 1, st)
        ws[f"{c_nb}{r}"] = f'=IF($C{r}="","",COUNTIF({ra}{r}:{rb}{r},"Rendu"))'
        ws[f"{c_rep}{r}"] = f'=IF($C{r}="","",ROUND({c_nb}{r}/{N_REPORTS}*{REPORTS_MAX},2))'
        ws[f"{c_fin}{r}"] = (f'=IF($C{r}="","",ROUND({c_rep}{r}+N({c_fig}{r})+N({c_exa}{r}),2))')
    dv = DataValidation(type="list", formula1='"Rendu,Non rendu"', allow_blank=True)
    ws.add_data_validation(dv)
    dv.add(f"{ra}{FIRST}:{rb}{last}")
    for col, mx in ((c_fig, FIGMA_MAX), (c_exa, EXAM_TP_MAX)):
        number_dv(ws, col, mx, last)
    rng = f"{ra}{FIRST}:{rb}{last}"
    ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Non rendu"'], fill=RED))
    ws.conditional_formatting.add(rng, CellIsRule(operator="equal", formula=['"Rendu"'], fill=GREEN))
    ncols = len(cols)
    style_rows(ws, ncols, last, {ncols - 4, ncols - 3}, ncols)
    return ws


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--module", required=True, help='e.g. "HCI" or "SI"')
    ap.add_argument("--out", required=True)
    ap.add_argument("--groups", nargs="+", default=["G1", "G2", "G3", "G4", "G5"])
    ap.add_argument("--students", help="university .xlsx export or CSV groupe,matricule,nom,prenom")
    ap.add_argument("--blank-rows", type=int, default=40)
    a = ap.parse_args()
    groups = [g.upper() for g in a.groups]
    if a.students:
        by_group, skipped = read_students(a.students, groups)
    else:
        by_group, skipped = OrderedDict((g, []) for g in groups), []
    wb = Workbook()
    wb.remove(wb.active)
    for g in groups:                       # order: G1 Tuto, G1 Lab, G2 Tuto, ...
        tuto_sheet(wb, a.module, g, by_group[g], a.blank_rows)
        lab_sheet(wb, a.module, g, by_group[g], a.blank_rows)
    wb.save(a.out)
    for g in groups:
        print(f"{g}: {len(by_group[g])} étudiants")
    if skipped:
        print(f"ATTENTION: {len(skipped)} lignes ignorées (groupe inconnu):", file=sys.stderr)
        for s in skipped[:20]:
            print("   ", s, file=sys.stderr)
    print(f"OK -> {a.out} ({len(wb.sheetnames)} pages: {', '.join(wb.sheetnames)})")


if __name__ == "__main__":
    main()
