---
name: feuille-evaluation-tuto
description: Build (or rebuild) Prof. Izountar's continuous-evaluation workbooks, one per class (L3 ISIL, L3 SI, ...), with one "Tuto" page and one "Lab" page per group (5 groups = 10 pages). Tuto page has 10 weeks of attendance (P/A), number of absences, présence /1.5 (−0.25 per absence, 0 beyond 3 absences), participation /2, vidéo /1.5, test /15 and the final CC mark /20. Lab page has 6 reports (Rendu / Non rendu), report mark /5, Figma project /5, TP exam /10 and the TP mark /20. Use it whenever the user sends student lists (the university .xlsx export or a CSV) and asks for an evaluation sheet, "feuille d'évaluation", "fiche de notes", "sheet tuto/lab", attendance + marks sheet, or wants to change the barème, even when written tersely or in French.
---

# Feuille d'évaluation Tuto + Lab

One workbook per class. Pages: `G1 Tuto`, `G1 Lab`, `G2 Tuto`, `G2 Lab`, … `G5 Lab`.
Every mark is a live formula, so the teacher only types P/A, Rendu/Non rendu and the raw marks.

## Barème (constants at the top of `scripts/build_sheet.py`)

**Tuto page**: N°, Matricule, Nom, Prénom, S1…S10, then:
| Column | Rule |
|---|---|
| Nb absences | `COUNTIF(S1:S10,"A")` |
| Présence /1.5 | `1.5 − 0.25 × absences`; **more than 3 absences → 0** |
| Participation /2, Vidéo /1.5, Test /15 | typed by the teacher (validated 0..max) |
| Note CC /20 | présence + participation + vidéo + test, rounded to 0.01 |

**Lab page**: N°, Matricule, Nom, Prénom, Rapport 1…6, then:
| Column | Rule |
|---|---|
| Nb rendus | `COUNTIF(R1:R6,"Rendu")` |
| Note rapports /5 | `rendus ÷ 6 × 5` |
| Projet Figma /5, Examen TP /10 | typed |
| Note TP /20 | rapports + Figma + examen TP |

If the user changes the barème (another penalty, 12 weeks, 8 reports, ...), edit the constants
block, not the formulas. Keep the totals equal to 20 and tell the user if they no longer are.

## Steps

1. **Get the lists.** Accept the university export as is (`.xlsx` with title lines, header row
   `N° | Numero Inscription | Année Bac | Matricule | Nom | Prénom | Section | Groupe`,
   groupe = "Groupe 1"…), or a CSV `groupe,matricule,nom,prenom` (see `templates/`).
   Without lists, build an empty template (`--blank-rows 40`) and say names can be pasted later.
2. **Build** (one call per class):
   ```bash
   python3 .claude/skills/feuille-evaluation-tuto/scripts/build_sheet.py \
     --module "L3 ISIL S5" --students <list.xlsx> \
     --out Evaluation/feuilles_evaluation/Evaluation_L3_ISIL_S5.xlsx
   ```
   `--groups G1 G2 G3 G4 G5` is the default; pass other names if the class has a different set.
3. **Check** the script output: student count per group, and any "lignes ignorées" (unknown group)
   to report to the user. Optionally recalculate with LibreOffice
   (`soffice --headless --convert-to xlsx --outdir chk <file>`) and scan for `#` errors.
4. **Deliver**: send the `.xlsx` files to the user. For Google Sheets, upload to Drive with
   conversion (Google Drive connector `create_file`, or File > Import in Sheets): formulas,
   dropdowns and colours carry over.

## Privacy

Student lists hold names and matricules. The course repo is **public**: never commit the
lists or the generated workbooks (`Evaluation/feuilles_evaluation/` is in `.gitignore`).
Only the skill (script, template with fake rows) is versioned.

## Later updates (prompts the user can reuse: `prompts.md`)

- Mark attendance of week N from a list of absentees → write `A` for them, `P` for the others,
  in column S<N> of the right group's Tuto page.
- Mark report N from a Classroom "Turned in" list → `Rendu` / `Non rendu` in column Rapport N.
- Fill test / Figma / exam marks from a pasted list (match on matricule first, then on name).
- Always report students that could not be matched instead of guessing.
